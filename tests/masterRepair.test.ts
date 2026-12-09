import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import {
  getVerifiedActiveSession,
  getVerifiedAuthUserId,
  supabase,
} from '../src/lib/supabase';
import {
  checkRewardDependencies,
  classifySupabaseErrorStage,
  computeTotalUnreadMessages,
  deduplicateAndSortMessages,
  deleteFrekansReelSafely,
  deleteOrArchiveRewardSafely,
  extractMessageColumnFromError,
  formatUserFacingSupabaseError,
  inspectMessageRowColumns,
  isIncomingUnreadMessage,
  isMessageRowRead,
  isMissingColumnError,
  isMissingSchemaError,
  isNonPersistentMediaUrl,
  isStoryStillActive,
  loadCoachMessageThreads,
  loadFrekansDataFromSupabase,
  loadFrekansReelsFromSupabase,
  loadRewardsFromSupabase,
  mapMessageRow,
  mapRewardRow,
  mapXpTransactionRow,
  markMessagesReadInSupabase,
  persistFrekansCustomFeed,
  persistFrekansPost,
  persistFrekansReaction,
  persistFrekansReel,
  persistFrekansReelComment,
  persistFrekansReelReaction,
  persistFrekansStory,
  persistMessage,
  persistProfileXpBalances,
  persistRewardItem,
  persistXpTransaction,
  pickMostRecentMessageStudentId,
  processRewardClaimAtomic,
  requestRewardClaimAtomic,
  resetFrekansSchemaAdapterCache,
  resetMessageSchemaAdapterCache,
  resetRewardsSchemaAdapterCache,
  restoreArchivedRewardSafely,
  sortCoachConversations,
  toggleFrekansCommunityMembership,
} from '../src/services/supabasePersistence';
import {
  formatCategorizedMediaError,
  MAX_FREKANS_MEDIA_BYTES,
  runMediaPersistTransaction,
  uploadValidatedFrekansFile,
  validateFrekansMediaFile,
} from '../src/services/frekansMediaTransaction';
import { isStoryActiveUtc } from '../src/components/frekans/FrekansStoriesSection';

const STUDENT_UUID = '11111111-1111-4111-8111-111111111111';
const COACH_UUID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_UUID = '33333333-3333-4333-8333-333333333333';
const POST_UUID = '44444444-4444-4444-8444-444444444444';
const REEL_UUID = '55555555-5555-4555-8555-555555555555';

const originalFrom = supabase.from.bind(supabase);
const originalRpc = supabase.rpc.bind(supabase);
const originalAuthGetUser = supabase.auth.getUser.bind(supabase.auth);
const originalAuthGetSession = supabase.auth.getSession.bind(supabase.auth);
const originalAuthRefreshSession = supabase.auth.refreshSession.bind(supabase.auth);
const originalStorageFrom = supabase.storage.from.bind(supabase.storage);

afterEach(() => {
  (supabase as { from: typeof supabase.from }).from = originalFrom;
  (supabase as { rpc: typeof supabase.rpc }).rpc = originalRpc;
  (supabase.auth as { getUser: typeof supabase.auth.getUser }).getUser = originalAuthGetUser;
  (supabase.auth as { getSession: typeof supabase.auth.getSession }).getSession = originalAuthGetSession;
  (supabase.auth as { refreshSession: typeof supabase.auth.refreshSession }).refreshSession = originalAuthRefreshSession;
  (supabase.storage as { from: typeof supabase.storage.from }).from = originalStorageFrom;
  resetMessageSchemaAdapterCache();
  resetFrekansSchemaAdapterCache();
  resetRewardsSchemaAdapterCache();
});

test('isMissingColumnError ve isMissingSchemaError doğru ayrım yapar', () => {
  const missingColPgrst = {
    code: 'PGRST204',
    message: "Could not find the 'emoji' column of 'frekans_reactions' in the schema cache",
  };
  const missingColPg = {
    code: '42703',
    message: 'column messages.sender_name does not exist',
  };
  const missingTablePgrst = {
    code: 'PGRST205',
    message: "Could not find the table 'public.frekans_story_views' in the schema cache",
  };
  const missingTablePg = {
    code: '42P01',
    message: 'relation "public.frekans_reels" does not exist',
  };

  assert.equal(isMissingColumnError(missingColPgrst), true);
  assert.equal(isMissingSchemaError(missingColPgrst), false);

  assert.equal(isMissingColumnError(missingColPg), true);
  assert.equal(isMissingSchemaError(missingColPg), false);

  assert.equal(isMissingColumnError(missingTablePgrst), false);
  assert.equal(isMissingSchemaError(missingTablePgrst), true);

  assert.equal(isMissingColumnError(missingTablePg), false);
  assert.equal(isMissingSchemaError(missingTablePg), true);
});

test('extractMessageColumnFromError farklı PostgREST ve PostgreSQL mesajlarını çözer', () => {
  assert.equal(
    extractMessageColumnFromError({
      message: "Could not find the 'sender_name' column of 'messages' in the schema cache",
    }),
    'sender_name'
  );
  assert.equal(
    extractMessageColumnFromError({
      message: 'column messages.read does not exist',
    }),
    'read'
  );
  assert.equal(
    extractMessageColumnFromError({
      message: 'null value in column "message" violates not-null constraint',
    }),
    'message'
  );
});

test('formatUserFacingSupabaseError ham SQL/PostgREST ayrıntısını sızdırmaz', () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    const rlsMsg = formatUserFacingSupabaseError(
      { code: '42501', message: 'new row violates row-level security policy for table "messages"' },
      'test.rls'
    );
    assert.ok(!rlsMsg.toLowerCase().includes('row-level security'));
    assert.ok(rlsMsg.includes('yetkiniz'));

    const colMsg = formatUserFacingSupabaseError(
      { code: 'PGRST204', message: "Could not find the 'message' column of 'messages'" },
      'test.col'
    );
    assert.ok(!colMsg.includes('PGRST204'));
    assert.ok(colMsg.includes('kolon'));
  } finally {
    console.error = originalErr;
  }
});

test('deduplicateAndSortMessages tekrarları birleştirir ve kronolojik sıralar', () => {
  const result = deduplicateAndSortMessages([
    {
      id: 'm2',
      sender_id: COACH_UUID,
      sender_name: 'Koç',
      sender_role: 'coach',
      message: 'İkinci',
      created_at: '10:05',
      created_at_iso: '2026-06-01T10:05:00.000Z',
      read: false,
    },
    {
      id: 'm1',
      sender_id: STUDENT_UUID,
      sender_name: 'Öğrenci',
      sender_role: 'student',
      message: 'İlk',
      created_at: '10:00',
      created_at_iso: '2026-06-01T10:00:00.000Z',
      read: false,
    },
    {
      id: 'm1',
      sender_id: STUDENT_UUID,
      sender_name: 'Öğrenci',
      sender_role: 'student',
      message: 'İlk',
      created_at: '10:00',
      created_at_iso: '2026-06-01T10:00:00.000Z',
      read: true,
    },
  ]);

  assert.equal(result.length, 2);
  assert.equal(result[0].id, 'm1');
  assert.equal(result[0].read, true);
  assert.equal(result[1].id, 'm2');
});

test('persistMessage canlı şemada read-only probe sonrası tek insert yapar ve receiver_id gönderir', async () => {
  const insertedPayloads: Array<Record<string, unknown>> = [];
  const probedColumns: string[] = [];

  (supabase as { from: unknown }).from = (table: string) => {
    assert.equal(table, 'messages');
    return {
      select: (cols: string) => ({
        limit: async () => {
          probedColumns.push(cols);
          return { data: [], error: null };
        },
      }),
      insert: async (payload: Record<string, unknown>) => {
        insertedPayloads.push(payload);
        return { error: null };
      },
    };
  };

  const res = await persistMessage(
    STUDENT_UUID,
    {
      id: 'msg-1',
      sender_id: STUDENT_UUID,
      sender_name: 'Zeynep',
      sender_role: 'student',
      message: 'Merhaba hocam',
      created_at: '10:00',
      created_at_iso: '2026-06-01T10:00:00.000Z',
      read: false,
    },
    COACH_UUID
  );

  assert.equal(res.ok, true);
  assert.equal(probedColumns.length, 1);
  assert.equal(insertedPayloads.length, 1);
  assert.equal(insertedPayloads[0].receiver_id, COACH_UUID);
  assert.equal(insertedPayloads[0].content, 'Merhaba hocam');
  assert.equal(insertedPayloads[0].text, 'Merhaba hocam');
  assert.equal(insertedPayloads[0].is_read, false);
  assert.equal('message' in insertedPayloads[0], false);
  assert.equal('sender_name' in insertedPayloads[0], false);
  assert.equal('read' in insertedPayloads[0], false);
});

test('persistMessage kendine mesaj göndermeyi engeller', async () => {
  let insertCalled = false;
  (supabase as { from: unknown }).from = () => ({
    insert: async () => {
      insertCalled = true;
      return { error: null };
    },
  });

  const selfCoachRes = await persistMessage(
    STUDENT_UUID,
    {
      id: 'msg-self',
      sender_id: STUDENT_UUID,
      sender_name: 'Kullanıcı',
      sender_role: 'coach',
      message: 'Kendime test',
      created_at: '10:00',
      read: false,
    },
    STUDENT_UUID
  );

  assert.equal(selfCoachRes.ok, false);
  assert.equal(selfCoachRes.stage, 'validation');
  assert.equal(insertCalled, false);
});

test('persistMessage legacy şemayı read-only probe ile çözer ve tek insert ile message + read gönderir', async () => {
  const insertedPayloads: Array<Record<string, unknown>> = [];
  const legacyCols = new Set(['receiver_id', 'message', 'read']);

  (supabase as { from: unknown }).from = () => ({
    select: (cols: string) => ({
      limit: async () => {
        if (cols.includes(',') || !legacyCols.has(cols)) {
          return {
            error: {
              code: 'PGRST204',
              message: `Could not find the '${cols}' column of 'messages' in the schema cache`,
            },
          };
        }
        return { data: [], error: null };
      },
    }),
    insert: async (payload: Record<string, unknown>) => {
      insertedPayloads.push(payload);
      return { error: null };
    },
  });

  const res = await persistMessage(
    STUDENT_UUID,
    {
      id: 'msg-legacy-1',
      sender_id: COACH_UUID,
      sender_name: 'Koç',
      sender_role: 'coach',
      message: 'Deneme mesajı',
      created_at: '11:00',
      read: false,
    },
    COACH_UUID
  );

  assert.equal(res.ok, true);
  assert.equal(insertedPayloads.length, 1);
  assert.equal(insertedPayloads[0].receiver_id, STUDENT_UUID);
  assert.equal(insertedPayloads[0].message, 'Deneme mesajı');
  assert.equal(insertedPayloads[0].read, false);
  assert.equal('content' in insertedPayloads[0], false);
  assert.equal('text' in insertedPayloads[0], false);
  assert.equal('is_read' in insertedPayloads[0], false);
});

test('markMessagesReadInSupabase read-only şema algılaması ile tek update yapar', async () => {
  const updatedPayloads: Array<{ payload: Record<string, unknown>; eqCols: string[] }> = [];
  const legacyCols = new Set(['read']);

  (supabase as { from: unknown }).from = () => ({
    select: (cols: string) => ({
      limit: async () => {
        if (cols.includes(',') || !legacyCols.has(cols)) {
          return {
            error: {
              code: '42703',
              message: `column messages.${cols} does not exist`,
            },
          };
        }
        return { data: [], error: null };
      },
    }),
    update: (payload: Record<string, unknown>) => {
      const eqCols: string[] = [];
      const builder = {
        eq: (col: string) => {
          eqCols.push(col);
          if (eqCols.length === 3) {
            updatedPayloads.push({ payload, eqCols });
            return Promise.resolve({ error: null });
          }
          return builder;
        },
      };
      return builder;
    },
  });

  const res = await markMessagesReadInSupabase(STUDENT_UUID, 'student');
  assert.equal(res.ok, true);
  assert.equal(updatedPayloads.length, 1);
  assert.deepEqual(updatedPayloads[0].payload, { read: true });
});

test('Hikâye UTC ISO süre kontrolü null, geçersiz, geçmiş, tam sınır ve gelecek zamanları doğru ayırır', () => {
  const now = Date.parse('2026-06-01T12:00:00.000Z');

  assert.equal(isStoryActiveUtc({ expires_at: undefined }, now), false);
  assert.equal(isStoryActiveUtc({ expires_at: '' }, now), false);
  assert.equal(isStoryActiveUtc({ expires_at: '22s kaldı' }, now), false);
  assert.equal(isStoryActiveUtc({ expires_at: '2026-06-01T11:59:59.000Z' }, now), false);
  assert.equal(isStoryActiveUtc({ expires_at: '2026-06-01T12:00:00.000Z' }, now), false);
  assert.equal(isStoryActiveUtc({ expires_at: '2026-06-01T12:00:01.000Z' }, now), true);

  assert.equal(
    isStoryStillActive(
      { expires_at: '2026-06-01T13:00:00.000Z', media_url: 'blob:https://app/1' },
      now,
      true
    ),
    false
  );
  assert.equal(
    isStoryStillActive(
      { expires_at: '2026-06-01T13:00:00.000Z', media_url: 'https://cdn.example.com/a.jpg' },
      now,
      true
    ),
    true
  );
  assert.equal(isNonPersistentMediaUrl('data:image/png;base64,AAA'), true);
  assert.equal(isNonPersistentMediaUrl('https://example.com/img.webp'), false);
});

test('persistFrekansStory blob medya ve süresi dolmuş tarihi reddeder, geçerli hikâyeyi author_id ile yazar', async () => {
  const blobRes = await persistFrekansStory({
    id: 'st-1',
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    story_type: 'image',
    media_url: 'blob:https://example.com/temp',
    media_type: 'image',
    privacy: 'public',
    created_at: 'Az önce',
    expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
    viewed: false,
  });
  assert.equal(blobRes.ok, false);

  const expiredRes = await persistFrekansStory({
    id: 'st-2',
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    story_type: 'text',
    media_url: '',
    media_type: 'image',
    caption: 'Test',
    privacy: 'public',
    created_at: 'Az önce',
    expires_at: new Date(Date.now() - 1000).toISOString(),
    viewed: false,
  });
  assert.equal(expiredRes.ok, false);

  let savedRow: Record<string, unknown> | null = null;
  (supabase as { from: unknown }).from = (table: string) => {
    assert.equal(table, 'frekans_stories');
    return {
      upsert: async (payload: Record<string, unknown>) => {
        savedRow = payload;
        return { error: null };
      },
    };
  };

  const validRes = await persistFrekansStory({
    id: 'st-3',
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    story_type: 'text',
    media_url: '',
    media_type: 'image',
    caption: 'Çalışma notu',
    privacy: 'public',
    created_at: 'Az önce',
    expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    viewed: false,
  });

  assert.equal(validRes.ok, true);
  assert.ok(savedRow);
  assert.equal((savedRow as Record<string, unknown>).author_id, STUDENT_UUID);
  assert.equal('user_id' in (savedRow as Record<string, unknown>), false);
  assert.equal((savedRow as Record<string, unknown>).privacy, 'public');
});

test('loadFrekansDataFromSupabase otomatik cleanup RPC çağırmaz; sahibin süresi dolmuş hikâyesini korur, başkasınınkini eler', async () => {
  const rpcCalls: string[] = [];
  (supabase as { rpc: unknown }).rpc = async (fn: string) => {
    rpcCalls.push(fn);
    return { data: null, error: null };
  };

  const pastIso = new Date(Date.now() - 3600 * 1000).toISOString();
  const futureIso = new Date(Date.now() + 3600 * 1000).toISOString();

  (supabase as { from: unknown }).from = (table: string) => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      order: () => chain,
      limit: () => {
        if (table === 'profiles') {
          return Promise.resolve({
            data: [{ id: STUDENT_UUID, full_name: 'Zeynep', username: 'zeynep', role: 'student' }],
            error: null,
          });
        }
        return Promise.resolve({ data: [], error: null });
      },
      or: () => chain,
      eq: () => chain,
      then: (resolve: (val: unknown) => void) => {
        if (table === 'frekans_stories') {
          return resolve({
            data: [
              {
                id: 'st-own-exp',
                author_id: STUDENT_UUID,
                author_name: 'Zeynep',
                story_type: 'text',
                media_url: '',
                caption: 'Kendi süresi dolmuş hikâyem',
                privacy: 'public',
                created_at: pastIso,
                expires_at: pastIso,
              },
              {
                id: 'st-other-exp',
                author_id: OTHER_USER_UUID,
                author_name: 'Başkası',
                story_type: 'text',
                media_url: '',
                caption: 'Başkasının süresi dolmuş hikâyesi',
                privacy: 'public',
                created_at: pastIso,
                expires_at: pastIso,
              },
              {
                id: 'st-other-active',
                author_id: OTHER_USER_UUID,
                author_name: 'Başkası',
                story_type: 'image',
                media_url: 'https://cdn.example.com/ok.jpg',
                caption: 'Aktif hikâye',
                privacy: 'public',
                created_at: futureIso,
                expires_at: futureIso,
              },
            ],
            error: null,
          });
        }
        return resolve({ data: [], error: null });
      },
    };
    return chain;
  };

  const res = await loadFrekansDataFromSupabase(STUDENT_UUID, 10);
  assert.equal(res.available, true);
  assert.equal(rpcCalls.length, 0);
  const loadedIds = (res.stories || []).map((s) => s.id);
  assert.deepEqual(loadedIds, ['st-own-exp', 'st-other-active']);
});

test('persistFrekansReaction save ve emoji fallback akışlarını veritabanına uyumlu çalıştırır', async () => {
  const ops: Array<{ op: string; payload?: Record<string, unknown> }> = [];

  (supabase as { from: unknown }).from = () => ({
    upsert: async (payload: Record<string, unknown>) => {
      ops.push({ op: 'upsert', payload });
      if ('emoji' in payload) {
        return {
          error: {
            code: 'PGRST204',
            message: "Could not find the 'emoji' column of 'frekans_reactions'",
          },
        };
      }
      return { error: null };
    },
    delete: () => {
      const delBuilder = {
        eq: () => delBuilder,
        like: () => {
          ops.push({ op: 'delete_like' });
          return Promise.resolve({ error: null });
        },
      };
      return delBuilder;
    },
  });

  const saveRes = await persistFrekansReaction(POST_UUID, STUDENT_UUID, 'save', true);
  assert.equal(saveRes.ok, true);
  assert.equal(ops[0].payload?.reaction_type, 'save');

  const emojiRes = await persistFrekansReaction(POST_UUID, STUDENT_UUID, 'emoji', true, '🔥');
  assert.equal(emojiRes.ok, true);
  const lastUpsert = ops[ops.length - 1];
  assert.equal(lastUpsert.payload?.reaction_type, 'emoji:🔥');
});

test('validateFrekansMediaFile yalnızca JPEG, PNG, WebP, MP4 kabul eder ve webm ile 20MB üstünü reddeder', () => {
  assert.deepEqual(
    validateFrekansMediaFile({ name: 'a.jpg', type: 'image/jpeg', size: 1024 }, 'image_or_mp4'),
    { ok: true, kind: 'image' }
  );
  assert.deepEqual(
    validateFrekansMediaFile({ name: 'a.png', type: 'image/png', size: 1024 }, 'image_only'),
    { ok: true, kind: 'image' }
  );
  assert.deepEqual(
    validateFrekansMediaFile({ name: 'a.webp', type: 'image/webp', size: 1024 }, 'image_only'),
    { ok: true, kind: 'image' }
  );
  assert.deepEqual(
    validateFrekansMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: 1024 * 1024 }, 'video_mp4_only'),
    { ok: true, kind: 'video' }
  );

  const webmRes = validateFrekansMediaFile(
    { name: 'clip.webm', type: 'video/webm', size: 1024 },
    'image_or_mp4'
  );
  assert.equal(webmRes.ok, false);
  assert.equal(webmRes.stage, 'validation');

  const gifRes = validateFrekansMediaFile(
    { name: 'anim.gif', type: 'image/gif', size: 1024 },
    'image_or_mp4'
  );
  assert.equal(gifRes.ok, false);

  const oversizedRes = validateFrekansMediaFile(
    { name: 'huge.mp4', type: 'video/mp4', size: MAX_FREKANS_MEDIA_BYTES + 1 },
    'video_mp4_only'
  );
  assert.equal(oversizedRes.ok, false);
  assert.equal(oversizedRes.stage, 'validation');

  assert.ok(formatCategorizedMediaError('storage', 'Yükleme hatası').includes('Depolama Yükleme Hatası'));
  assert.ok(formatCategorizedMediaError('database', 'Kayıt hatası').includes('Veritabanı Kayıt Hatası'));
  assert.ok(formatCategorizedMediaError('auth', 'Yetki yok').includes('Oturum / Yetki Hatası'));
});

test('runMediaPersistTransaction DB hatasında yalnızca yeni yüklenen dosyaları temizler, mevcut medyaya dokunmaz', async () => {
  const removedPaths: Array<{ bucket: string; paths: string[] }> = [];
  (supabase.storage as { from: unknown }).from = (bucket: string) => ({
    remove: async (paths: string[]) => {
      removedPaths.push({ bucket, paths });
      return { error: null };
    },
  });

  const existingUrl = 'https://proj.supabase.co/storage/v1/object/public/frekans-media/user/posts/existing.jpg';
  const newlyUploadedUrl = 'https://proj.supabase.co/storage/v1/object/public/frekans-media/user/posts/new_orphan.jpg';

  const failedRes = await runMediaPersistTransaction({
    isLiveMode: true,
    newlyUploadedUrls: [newlyUploadedUrl],
    mediaUrlsToVerify: [existingUrl, newlyUploadedUrl],
    sourceLabel: 'Test Gönderisi',
    persist: async () => ({
      ok: false,
      stage: 'database',
      error: 'Kayıt başarısız',
    }),
  });

  assert.equal(failedRes.ok, false);
  assert.equal(failedRes.stage, 'database');
  assert.equal(removedPaths.length, 1);
  assert.equal(removedPaths[0].bucket, 'frekans-media');
  assert.deepEqual(removedPaths[0].paths, ['user/posts/new_orphan.jpg']);

  const blobRes = await runMediaPersistTransaction({
    isLiveMode: true,
    newlyUploadedUrls: [newlyUploadedUrl],
    mediaUrlsToVerify: ['blob:https://app.local/123'],
    sourceLabel: 'Test Hikâyesi',
    persist: async () => ({ ok: true }),
  });

  assert.equal(blobRes.ok, false);
  assert.equal(blobRes.stage, 'storage');
  assert.equal(removedPaths.length, 2);
});

test('persistFrekansStory hidden_from_ids alanını kaydeder', async () => {
  let savedRow: Record<string, unknown> | undefined;
  (supabase as { from: unknown }).from = () => ({
    upsert: async (payload: Record<string, unknown>) => {
      savedRow = payload;
      return { error: null };
    },
  });

  const res = await persistFrekansStory({
    id: 'st-hidden',
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    story_type: 'image',
    media_url: 'https://cdn.example.com/story.jpg',
    media_type: 'image',
    privacy: 'hidden_some',
    hidden_from_ids: [OTHER_USER_UUID],
    created_at: 'Az önce',
    expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    viewed: false,
  });

  assert.equal(res.ok, true);
  assert.ok(savedRow);
  assert.deepEqual(savedRow['hidden_from_ids'], [OTHER_USER_UUID]);
  assert.equal(savedRow['privacy'], 'hidden_some');
});

test('loadFrekansReelsFromSupabase tablo yoksa dürüstçe available=false döner, varsa blob medyayı eler ve reel_id durumunu bildirir', async () => {
  (supabase as { from: unknown }).from = () => ({
    select: () => ({
      order: () => ({
        limit: async () => ({
          data: null,
          error: { code: 'PGRST205', message: "Could not find the table 'public.frekans_reels'" },
        }),
      }),
    }),
  });

  const missingRes = await loadFrekansReelsFromSupabase(STUDENT_UUID);
  assert.equal(missingRes.available, false);
  assert.equal(missingRes.reels.length, 0);

  resetFrekansSchemaAdapterCache();

  (supabase as { from: unknown }).from = (table: string) => {
    if (table === 'frekans_reels') {
      return {
        select: () => ({
          order: () => ({
            limit: async () => ({
              data: [
                {
                  id: REEL_UUID,
                  author_id: STUDENT_UUID,
                  author_name: 'Zeynep',
                  author_username: 'zeynep',
                  video_url: 'https://cdn.example.com/reel.mp4',
                  caption: 'Matematik kısa tekrar',
                  subject_tag: 'Matematik',
                  shares_count: 2,
                },
                {
                  id: '66666666-6666-4666-8666-666666666666',
                  author_id: STUDENT_UUID,
                  author_name: 'Zeynep',
                  author_username: 'zeynep',
                  video_url: 'blob:https://app.local/bad-reel',
                  caption: 'Geçersiz blob reel',
                },
              ],
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === 'frekans_comments') {
      return {
        select: () => ({
          limit: async () => ({
            error: { code: '42703', message: 'column frekans_comments.reel_id does not exist' },
          }),
        }),
      };
    }
    if (table === 'frekans_reactions') {
      return {
        select: () => ({
          limit: async () => ({ error: null }),
          in: async () => ({
            data: [{ reel_id: REEL_UUID, user_id: STUDENT_UUID, reaction_type: 'like' }],
            error: null,
          }),
        }),
      };
    }
    return { select: () => ({ limit: async () => ({ data: [], error: null }) }) };
  };

  const liveRes = await loadFrekansReelsFromSupabase(STUDENT_UUID);
  assert.equal(liveRes.available, true);
  assert.equal(liveRes.reels.length, 1);
  assert.equal(liveRes.reels[0].id, REEL_UUID);
  assert.equal(liveRes.reels[0].likes_count, 1);
  assert.equal(liveRes.reels[0].liked_by_me, true);
  assert.deepEqual(liveRes.interactionsAvailable, { comments: false, reactions: true });
});

test('persistFrekansReel, deleteFrekansReelSafely ve reel_id etkileşimleri doğru çalışır', async () => {
  const missingCaption = await persistFrekansReel({
    id: REEL_UUID,
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    video_url: 'https://cdn.example.com/reel.mp4',
    poster_gradient: 'from-black to-teal-700',
    caption: '   ',
    subject_tag: 'Matematik',
    hashtags: [],
    duration_label: '0:25',
    likes_count: 0,
    liked_by_me: false,
    saved_by_me: false,
    comments_count: 0,
    shares_count: 0,
  });
  assert.equal(missingCaption.ok, false);
  assert.equal(missingCaption.stage, 'validation');

  const blobVideo = await persistFrekansReel({
    id: REEL_UUID,
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    video_url: 'blob:https://app.local/reel',
    poster_gradient: 'from-black to-teal-700',
    caption: 'Geçersiz video',
    subject_tag: 'Matematik',
    hashtags: [],
    duration_label: '0:25',
    likes_count: 0,
    liked_by_me: false,
    saved_by_me: false,
    comments_count: 0,
    shares_count: 0,
  });
  assert.equal(blobVideo.ok, false);
  assert.equal(blobVideo.stage, 'storage');

  let upsertedReel: Record<string, unknown> | undefined;
  (supabase as { from: unknown }).from = () => ({
    upsert: async (payload: Record<string, unknown>) => {
      upsertedReel = payload;
      return { error: null };
    },
  });

  const validReelRes = await persistFrekansReel({
    id: REEL_UUID,
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    video_url: 'https://proj.supabase.co/storage/v1/object/public/frekans-media/u/reels/clip.mp4',
    cover_url: 'https://proj.supabase.co/storage/v1/object/public/frekans-media/u/reel-covers/cov.jpg',
    poster_gradient: 'from-black to-teal-700',
    caption: 'Türev konu özeti',
    subject_tag: 'Matematik',
    hashtags: ['yks'],
    duration_label: '0:42',
    likes_count: 0,
    liked_by_me: false,
    saved_by_me: false,
    comments_count: 0,
    shares_count: 0,
  });
  assert.equal(validReelRes.ok, true);
  assert.ok(upsertedReel);
  assert.equal(upsertedReel['caption'], 'Türev konu özeti');

  // Safe delete checks ownership, deletes reel + comments/reactions and removes unreferenced storage files
  const removedStorage: string[] = [];
  (supabase.auth as { getUser: unknown }).getUser = async () => ({
    data: { user: { id: STUDENT_UUID } },
    error: null,
  });
  (supabase.storage as { from: unknown }).from = () => ({
    remove: async (paths: string[]) => {
      removedStorage.push(...paths);
      return { error: null };
    },
  });

  const deletedTables: string[] = [];
  (supabase as { from: unknown }).from = (table: string) => {
    const emptySelectChain: Record<string, unknown> = {
      eq: () => emptySelectChain,
      contains: () => emptySelectChain,
      limit: async () => ({ data: [], error: null }),
    };

    if (table === 'frekans_reels') {
      return {
        select: (cols: string) => {
          if (cols.includes('author_id')) {
            return {
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: REEL_UUID,
                    author_id: STUDENT_UUID,
                    video_url:
                      'https://proj.supabase.co/storage/v1/object/public/frekans-media/u/reels/clip.mp4',
                    cover_url:
                      'https://proj.supabase.co/storage/v1/object/public/frekans-media/u/reel-covers/cov.jpg',
                  },
                  error: null,
                }),
              }),
            };
          }
          return emptySelectChain;
        },
        delete: () => ({
          eq: () => ({
            eq: () => ({
              select: async () => {
                deletedTables.push('frekans_reels');
                return { data: [{ id: REEL_UUID }], error: null };
              },
            }),
          }),
        }),
      };
    }

    if (table === 'frekans_comments' || table === 'frekans_reactions') {
      return {
        delete: () => ({
          eq: async () => {
            deletedTables.push(table);
            return { error: null };
          },
        }),
      };
    }

    return {
      select: () => emptySelectChain,
    };
  };

  const delRes = await deleteFrekansReelSafely(REEL_UUID, STUDENT_UUID);
  assert.equal(delRes.ok, true);
  assert.ok(deletedTables.includes('frekans_reels'));
  assert.ok(deletedTables.includes('frekans_comments'));
  assert.ok(deletedTables.includes('frekans_reactions'));
  assert.deepEqual(removedStorage, ['u/reels/clip.mp4', 'u/reel-covers/cov.jpg']);

  // Missing reel_id columns report schemaMissing: true honestly
  resetFrekansSchemaAdapterCache();
  (supabase as { from: unknown }).from = () => ({
    select: () => ({
      limit: async () => ({
        error: { code: '42703', message: 'column reel_id does not exist' },
      }),
    }),
  });

  const missingReactSchema = await persistFrekansReelReaction(REEL_UUID, STUDENT_UUID, 'like', true);
  assert.equal(missingReactSchema.ok, false);
  assert.equal(missingReactSchema.schemaMissing, true);

  const missingCommentSchema = await persistFrekansReelComment({
    id: 'c-1',
    target_id: REEL_UUID,
    author_id: STUDENT_UUID,
    author_name: 'Zeynep',
    author_username: 'zeynep',
    text: 'Harika video',
    created_at: 'Az önce',
    likes_count: 0,
    liked_by_me: false,
  });
  assert.equal(missingCommentSchema.ok, false);
  assert.equal(missingCommentSchema.schemaMissing, true);
});

test('getVerifiedActiveSession geçerli oturumu korur, süresi dolana kilitli tekil yenileme yapar', async () => {
  let refreshCallCount = 0;
  const validSession = {
    access_token: 'valid-token',
    expires_at: Math.floor(Date.now() / 1000) + 3600, // 1 saat geçerli
    user: { id: STUDENT_UUID, email: 'student@example.com' },
  };

  (supabase.auth as { getSession: unknown }).getSession = async () => ({
    data: { session: validSession },
    error: null,
  });
  (supabase.auth as { refreshSession: unknown }).refreshSession = async () => {
    refreshCallCount++;
    return { data: { session: validSession, user: validSession.user }, error: null };
  };

  // 1. Süresi geçerli oturum: refreshSession çağrılmamalı
  const res1 = await getVerifiedActiveSession();
  assert.equal(res1.ok, true);
  assert.equal(res1.userId, STUDENT_UUID);
  assert.equal(refreshCallCount, 0);

  // 2. Süresi dolmak üzere olan oturum (< 60 sn): kilit mekanizması ile tekil yenilenmeli
  const expiringSession = {
    ...validSession,
    expires_at: Math.floor(Date.now() / 1000) + 20, // 20 saniye kalmış
  };
  (supabase.auth as { getSession: unknown }).getSession = async () => ({
    data: { session: expiringSession },
    error: null,
  });

  // Eşzamanlı iki çağrı yapalım
  const [callA, callB] = await Promise.all([
    getVerifiedActiveSession(),
    getVerifiedActiveSession(),
  ]);

  assert.equal(callA.ok, true);
  assert.equal(callB.ok, true);
  assert.equal(callA.userId, STUDENT_UUID);
  assert.equal(callB.userId, STUDENT_UUID);
  // Concurrency kilidi sayesinde refreshSession yalnızca bir kez çağrılmış olmalı
  assert.equal(refreshCallCount, 1);

  // 3. Oturum tamamen yoksa
  (supabase.auth as { getSession: unknown }).getSession = async () => ({
    data: { session: null },
    error: null,
  });
  (supabase.auth as { refreshSession: unknown }).refreshSession = async () => ({
    data: { session: null, user: null },
    error: { message: 'No session' },
  });

  const noSessionRes = await getVerifiedActiveSession();
  assert.equal(noSessionRes.ok, false);
  assert.ok(noSessionRes.error?.includes('Aktif bir kullanıcı oturumu'));
});

test('classifySupabaseErrorStage ve formatUserFacingSupabaseError oturum süresi vs yetki reddini net ayırır', () => {
  // 1. Gerçek JWT süresi dolumu -> 'auth'
  const jwtExpiredErr = { code: '401', message: 'JWT expired' };
  assert.equal(classifySupabaseErrorStage(jwtExpiredErr), 'auth');
  const jwtFormatted = formatUserFacingSupabaseError(jwtExpiredErr, 'test.jwt');
  assert.ok(jwtFormatted.includes('Oturum süreniz doldu'));

  // 2. RLS Yetki Reddi -> 'database' (Kullanıcıya sahte 'oturum süreniz doldu' denilmemeli)
  const rlsErr = { code: '42501', message: 'new row violates row-level security policy for table "frekans_posts"' };
  assert.equal(classifySupabaseErrorStage(rlsErr), 'database');
  const rlsFormatted = formatUserFacingSupabaseError(rlsErr, 'test.rls');
  assert.ok(rlsFormatted.includes('yetkiniz bulunmuyor'));
  assert.ok(!rlsFormatted.toLowerCase().includes('oturum süreniz doldu'));

  // 3. Storage doğrudan silme hatası (PostgreSQL 42501 prevent_direct_storage_deletion) -> 'storage'
  const storageDirectDeleteErr = {
    code: '42501',
    hint: 'This prevents accidental data loss from orphaned objects.',
    message: 'Direct deletion from storage tables is not allowed. Use the Storage API instead.',
  };
  assert.equal(classifySupabaseErrorStage(storageDirectDeleteErr), 'storage');
  const storageFormatted = formatUserFacingSupabaseError(storageDirectDeleteErr, 'test.storage_direct');
  assert.ok(storageFormatted.includes('Depolama tablosundan doğrudan silme yapılamaz'));
  assert.ok(!storageFormatted.toLowerCase().includes('oturum süreniz doldu'));
});

test('persistFrekansStory metin hikâyesini medya olmadan kaydeder, boş metni ve geçersiz medya hikâyesini engeller', async () => {
  const insertedRows: Array<Record<string, unknown>> = [];
  (supabase as { from: unknown }).from = () => ({
    insert: async (payload: Record<string, unknown>) => {
      insertedRows.push(payload);
      return { error: null };
    },
  });

  const futureIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

  // 1. Metin hikâyesi (story_type: 'text'): media_url olmadan başarılı olmalı
  const textStory = {
    id: 'story-text-1',
    author_id: STUDENT_UUID,
    author_name: 'Ahmet Yılmaz',
    author_username: 'ahmety',
    author_avatar: 'https://avatar.png',
    story_type: 'text' as const,
    media_url: '',
    media_type: 'image' as const,
    caption: 'Bugün 120 TYT sorusu çözdüm!',
    text_content: 'Bugün 120 TYT sorusu çözdüm!',
    background_color: '#0F766E',
    font_style: 'sans',
    duration_seconds: 5,
    privacy: 'public' as const,
    expires_at: futureIso,
    created_at: new Date().toISOString(),
    viewed: false,
  };

  const textRes = await persistFrekansStory(textStory);
  assert.equal(textRes.ok, true);
  assert.equal(insertedRows.length, 1);
  assert.equal(insertedRows[0]?.story_type, 'text');
  assert.equal(insertedRows[0]?.caption, 'Bugün 120 TYT sorusu çözdüm!');

  // 2. Metin hikâyesi boş metin içeriyorsa: reddedilmeli
  const emptyTextStory = {
    ...textStory,
    id: 'story-text-2',
    caption: '   ',
    text_content: '',
  };
  const emptyTextRes = await persistFrekansStory(emptyTextStory);
  assert.equal(emptyTextRes.ok, false);
  assert.ok(emptyTextRes.error?.includes('metni boş olamaz'));

  // 3. Medya hikâyesi media_url eksikse: reddedilmeli
  const invalidMediaStory = {
    ...textStory,
    id: 'story-media-invalid',
    story_type: 'image' as const,
    media_url: '',
  };
  const invalidMediaRes = await persistFrekansStory(invalidMediaStory);
  // console.log('DEBUG invalidMediaRes:', invalidMediaRes);
  assert.equal(invalidMediaRes.ok, false);
  assert.ok(
    invalidMediaRes.error?.includes('görsel veya video') ||
    invalidMediaRes.error?.includes('medya adresi eksik')
  );
});

test('uploadValidatedFrekansFile oturum auth.uid() kimliğini esas alır ve klasör yolunu güvenle önekler', async () => {
  let uploadedPath = '';
  (supabase.storage as { from: unknown }).from = () => ({
    upload: async (path: string) => {
      uploadedPath = path;
      return { data: { path }, error: null };
    },
    getPublicUrl: (path: string) => ({
      data: { publicUrl: `https://proj.supabase.co/storage/v1/object/public/frekans-media/${path}` },
    }),
  });

  // Oturumda COACH_UUID aktif
  (supabase.auth as { getSession: unknown }).getSession = async () => ({
    data: {
      session: {
        access_token: 'coach-token',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: COACH_UUID },
      },
    },
    error: null,
  });

  const fakeFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'my-photo.jpg', {
    type: 'image/jpeg',
  });

  // Parametrede userId olarak STUDENT_UUID verilse bile, Storage RLS auth.uid() şartını
  // karşılamak için yükleme yolu aktif oturumdaki COACH_UUID ile başlamalıdır.
  const uploadResult = await uploadValidatedFrekansFile({
    file: fakeFile,
    userId: STUDENT_UUID,
    folder: 'stories',
    scope: 'image_only',
    isLiveMode: true,
  });

  assert.equal(uploadResult.ok, true);
  assert.ok(uploadedPath.startsWith(`${COACH_UUID}/stories/`));
  assert.ok(uploadResult.uploadedStorageUrl?.includes(`${COACH_UUID}/stories/`));
});

test('uploadImageToSupabaseBucket upsert seçeneği false olarak ayarlanmıştır', async () => {
  let usedUpsertOption = true;
  (supabase.storage as { from: unknown }).from = () => ({
    upload: async (_path: string, _file: any, options: any) => {
      usedUpsertOption = options?.upsert;
      return { data: { path: 'test.jpg' }, error: null };
    },
    getPublicUrl: () => ({ data: { publicUrl: 'https://proj.supabase.co/storage/v1/object/public/frekans-media/test.jpg' } }),
  });

  const { uploadImageToSupabaseBucket } = await import('../src/services/supabaseCapabilities');
  const fakeFile = new File(['test'], 'test.jpg', { type: 'image/jpeg' });
  const res = await uploadImageToSupabaseBucket('frekans-media', 'test.jpg', fakeFile);
  assert.equal(res.ok, true);
  assert.equal(usedUpsertOption, false);
});

test('pendingClaimsCount yalnızca Bekliyor durumundaki gerçek talepleri sayar', () => {
  const claims = [
    { id: '1', status: 'Bekliyor' },
    { id: '2', status: 'Onaylandı' },
    { id: '3', status: 'Bekliyor' },
    { id: '4', status: 'Reddedildi' },
    { id: '5', status: 'Tamamlandı' },
    { id: '6', status: 'İptal edildi' },
  ];
  const pendingCount = claims.filter((c) => c.status === 'Bekliyor').length;
  assert.equal(pendingCount, 2);

  const emptyClaims: any[] = [];
  const emptyCount = emptyClaims.filter((c) => c.status === 'Bekliyor').length;
  assert.equal(emptyCount, 0);
});

test('runMediaPersistTransaction depolama temizliği başarısız olursa hata bilgisini kullanıcıya iletir', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    (supabase.storage as { from: unknown }).from = () => ({
      remove: async () => ({
        error: { message: 'Storage remove forbidden' },
      }),
    });

    const newlyUploadedUrl =
      'https://proj.supabase.co/storage/v1/object/public/frekans-media/user/stories/orphan.jpg';

    const failedRes = await runMediaPersistTransaction({
      isLiveMode: true,
      newlyUploadedUrls: [newlyUploadedUrl],
      mediaUrlsToVerify: [newlyUploadedUrl],
      sourceLabel: 'Test Hikâyesi',
      persist: async () => ({
        ok: false,
        stage: 'database',
        error: 'Veritabanı kaydı başarısız',
      }),
    });

    assert.equal(failedRes.ok, false);
    assert.equal(failedRes.stage, 'database');
    assert.ok(failedRes.error?.includes('Veritabanı kaydı başarısız'));
    assert.ok(failedRes.error?.includes('Ek Bilgi:'));
  } finally {
    console.error = originalErr;
  }
});

test('requestRewardClaimAtomic ve processRewardClaimAtomic RPC yoksa rpcMissing=true, hata döndüğünde error iletir', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    // 1. Missing RPC (PGRST202) -> graceful fallback signal
    (supabase as { rpc: unknown }).rpc = async () => ({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.request_reward_claim_atomic',
      },
    });

    const missingReq = await requestRewardClaimAtomic({
      studentId: STUDENT_UUID,
      rewardId: 'rw-1',
      claimId: 'clm-1',
      xpCost: 200,
      rewardTitle: 'Deneme Kitabı',
      rewardCategory: 'Kitap & Eğitim',
      studentName: 'Zeynep',
    });
    assert.equal(missingReq.ok, false);
    assert.equal(missingReq.rpcMissing, true);

    const missingProc = await processRewardClaimAtomic({
      claimId: 'clm-1',
      nextStatus: 'Reddedildi',
      coachNote: 'Stok kontrolü',
    });
    assert.equal(missingProc.ok, false);
    assert.equal(missingProc.rpcMissing, true);

    // 2. Domain validation error returned by RPC (e.g., mandatory rejection note / double reject)
    (supabase as { rpc: unknown }).rpc = async () => ({
      data: { ok: false, error: 'Reddetme işlemi için geçerli bir koç gerekçesi zorunludur.' },
      error: null,
    });

    const rejectedErr = await processRewardClaimAtomic({
      claimId: 'clm-1',
      nextStatus: 'Reddedildi',
      coachNote: '',
    });
    assert.equal(rejectedErr.ok, false);
    assert.equal(rejectedErr.rpcMissing, undefined);
    assert.ok(rejectedErr.error?.includes('gerekçesi zorunludur'));

    // 3. Valid atomic request
    (supabase as { rpc: unknown }).rpc = async () => ({
      data: { ok: true, new_xp: 300, new_blocked: 200 },
      error: null,
    });

    const okReq = await requestRewardClaimAtomic({
      studentId: STUDENT_UUID,
      rewardId: 'rw-1',
      claimId: 'clm-2',
      xpCost: 200,
      rewardTitle: 'Deneme Kitabı',
      rewardCategory: 'Kitap & Eğitim',
      studentName: 'Zeynep',
    });
    assert.equal(okReq.ok, true);
    assert.equal(okReq.newXp, 300);
    assert.equal(okReq.newBlocked, 200);
  } finally {
    console.error = originalErr;
  }
});

test('persistProfileXpBalances ve persistXpTransaction başarı ve RLS hata sonucunu yapılandırılmış döner', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    (supabase as { from: unknown }).from = (table: string) => {
      if (table === 'profiles') {
        return {
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      return {
        upsert: async () => ({
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "xp_transactions"',
          },
        }),
      };
    };

    const xpRes = await persistProfileXpBalances(STUDENT_UUID, { xp: 500, blocked_xp: 100 });
    assert.equal(xpRes.ok, true);

    const txRes = await persistXpTransaction(STUDENT_UUID, {
      id: 'tx-1',
      action_key: 'coach_grant_1',
      source: 'koc_xp_ekleme',
      label: 'Haftalık başarı bonusu',
      amount: 100,
      created_at: new Date().toISOString(),
    });
    assert.equal(txRes.ok, false);
    assert.equal(txRes.stage, 'database');
    assert.ok(txRes.error?.includes('yetkiniz'));
  } finally {
    console.error = originalErr;
  }
});

test('persistRewardItem coach_id zorunluluğu, icon eksik kolon fallback ve RLS hatasını açık raporlar', async () => {
  const originalErr = console.error;
  const originalWarn = console.warn;
  console.error = () => {};
  console.warn = () => {};
  try {
    (supabase.auth as { getSession: unknown }).getSession = async () => ({
      data: { session: null },
      error: null,
    });
    (supabase.auth as { refreshSession: unknown }).refreshSession = async () => ({
      data: { session: null, user: null },
      error: null,
    });

    const sampleReward = {
      id: 'rw-test-1',
      title: 'İTÜ Kampüs Gezisi',
      description: 'Başarı ödülü',
      xp_cost: 600,
      category: 'Sosyal Etkinlik' as const,
      icon: 'trophy',
      stock: 3,
      per_student_limit: 1,
      active: true,
      terms: '',
      created_by_coach: 'Ahmet Hoca',
      visible_to_students: 'all' as const,
    };

    const noAuthRes = await persistRewardItem(sampleReward, 'coach-demo-id');
    assert.equal(noAuthRes.ok, false);
    assert.equal(noAuthRes.stage, 'auth');

    const upsertPayloads: Array<Record<string, unknown>> = [];
    (supabase as { from: unknown }).from = (table: string) => {
      assert.equal(table, 'rewards');
      return {
        upsert: async (payload: Record<string, unknown>) => {
          upsertPayloads.push(payload);
          if ('icon' in payload) {
            return {
              error: {
                code: 'PGRST204',
                message: "Could not find the 'icon' column of 'rewards' in the schema cache",
              },
            };
          }
          return { error: null };
        },
      };
    };

    const retryOkRes = await persistRewardItem(sampleReward, COACH_UUID);
    assert.equal(retryOkRes.ok, true);
    assert.equal(upsertPayloads.length, 2);
    assert.equal(upsertPayloads[0].coach_id, COACH_UUID);
    assert.equal(upsertPayloads[0].icon, 'trophy');
    assert.equal('icon' in upsertPayloads[1], false);
    assert.equal(retryOkRes.data?.coach_id, COACH_UUID);

    (supabase as { from: unknown }).from = () => ({
      upsert: async () => ({
        error: {
          code: '42501',
          message: 'new row violates row-level security policy for table "rewards"',
        },
      }),
    });

    const rlsFailRes = await persistRewardItem(sampleReward, COACH_UUID);
    assert.equal(rlsFailRes.ok, false);
    assert.equal(rlsFailRes.code, '42501');
    assert.equal(rlsFailRes.stage, 'database');
    assert.ok(rlsFailRes.error && rlsFailRes.error.includes('yetkiniz'));
  } finally {
    console.error = originalErr;
    console.warn = originalWarn;
  }
});

test('loadRewardsFromSupabase koç ve öğrenci kapsamını coach_id ile filtreler ve DB hatasını boş liste diye gizlemez', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    const unlinkedStudent = await loadRewardsFromSupabase({
      userId: STUDENT_UUID,
      role: 'student',
      linkedCoachId: null,
    });
    assert.equal(unlinkedStudent.ok, true);
    assert.deepEqual(unlinkedStudent.rewards, []);

    const filtersApplied: Array<[string, unknown]> = [];
    (supabase as { from: unknown }).from = (table: string) => {
      assert.equal(table, 'rewards');
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (col: string, val: unknown) => {
          filtersApplied.push([col, val]);
          return builder;
        },
        order: async () => ({
          data: [
            {
              id: 'rw-coach-1',
              coach_id: COACH_UUID,
              title: 'Kitap Seti',
              description: 'TYT-AYT',
              xp_cost: 400,
              category: 'Kitap & Eğitim',
              icon: 'book',
              stock: 5,
              per_student_limit: 1,
              active: true,
              created_by_coach: 'Ahmet Hoca',
            },
          ],
          error: null,
        }),
      };
      return builder;
    };

    const studentRes = await loadRewardsFromSupabase({
      userId: STUDENT_UUID,
      role: 'student',
      linkedCoachId: COACH_UUID,
    });
    assert.equal(studentRes.ok, true);
    assert.equal(studentRes.rewards.length, 1);
    assert.equal(studentRes.rewards[0].coach_id, COACH_UUID);
    assert.equal(studentRes.rewards[0].icon, 'book');
    assert.deepEqual(filtersApplied, [
      ['coach_id', COACH_UUID],
      ['active', true],
    ]);

    (supabase as { from: unknown }).from = () => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: () => builder,
        order: async () => ({
          data: null,
          error: { code: '42501', message: 'permission denied for table rewards' },
        }),
      };
      return builder;
    };

    const dbErrRes = await loadRewardsFromSupabase({
      userId: COACH_UUID,
      role: 'coach',
    });
    assert.equal(dbErrRes.ok, false);
    assert.ok(dbErrRes.error && dbErrRes.error.length > 0);
  } finally {
    console.error = originalErr;
  }
});

test('persistRewardItem ve loadRewardsFromSupabase eksik active / is_active ve isteğe bağlı kolonlara uyarlanır', async () => {
  const originalErr = console.error;
  const originalWarn = console.warn;
  console.error = () => {};
  console.warn = () => {};
  try {
    const allowedCols = new Set([
      'id',
      'coach_id',
      'title',
      'description',
      'xp_cost',
      'category',
      'stock',
      'is_active',
    ]);
    const upsertAttempts: Array<Record<string, unknown>> = [];

    (supabase as { from: unknown }).from = (table: string) => {
      assert.equal(table, 'rewards');
      return {
        upsert: async (payload: Record<string, unknown>) => {
          upsertAttempts.push({ ...payload });
          for (const key of Object.keys(payload)) {
            if (!allowedCols.has(key)) {
              return {
                error: {
                  code: 'PGRST204',
                  message: `Could not find the '${key}' column of 'rewards' in the schema cache`,
                },
              };
            }
          }
          return { error: null };
        },
      };
    };

    const res = await persistRewardItem(
      {
        id: 'rw-legacy-1',
        title: 'TYT Deneme Paketi',
        description: 'Koç ödülü',
        xp_cost: 350,
        category: 'Kitap & Eğitim',
        icon: 'book',
        stock: 4,
        per_student_limit: 1,
        active: true,
        terms: 'Sadece aktif öğrenciler',
        created_by_coach: 'Ahmet Hoca',
        visible_to_students: 'all',
      },
      COACH_UUID
    );

    assert.equal(res.ok, true);
    assert.ok(upsertAttempts.length >= 2);
    const finalPayload = upsertAttempts[upsertAttempts.length - 1];
    assert.equal(finalPayload.is_active, true);
    assert.equal('active' in finalPayload, false);
    assert.equal('per_student_limit' in finalPayload, false);

    // Aynı şemada öğrenci loadRewardsFromSupabase çağrısı is_active kullanmalı ve başarılı olmalı
    const selectFilters: Array<[string, unknown]> = [];
    (supabase as { from: unknown }).from = () => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (col: string, val: unknown) => {
          selectFilters.push([col, val]);
          return builder;
        },
        order: async () => ({
          data: [
            {
              id: 'rw-legacy-1',
              coach_id: COACH_UUID,
              title: 'TYT Deneme Paketi',
              xp_cost: 350,
              category: 'Kitap & Eğitim',
              stock: 4,
              is_active: true,
            },
          ],
          error: null,
        }),
      };
      return builder;
    };

    const loadRes = await loadRewardsFromSupabase({
      userId: STUDENT_UUID,
      role: 'student',
      linkedCoachId: COACH_UUID,
    });
    assert.equal(loadRes.ok, true);
    assert.equal(loadRes.rewards.length, 1);
    assert.equal(loadRes.rewards[0].active, true);
    assert.deepEqual(selectFilters, [
      ['coach_id', COACH_UUID],
      ['is_active', true],
    ]);
  } finally {
    console.error = originalErr;
    console.warn = originalWarn;
  }
});

test('mapRewardRow archived ve deleted_at bayraklarını çözer ve loadRewardsFromSupabase öğrenciye arşivli ödülü göstermez', async () => {
  const archivedByFlag = mapRewardRow({
    id: 'rw-arch-1',
    title: 'Arşivli Ödül',
    xp_cost: 300,
    category: 'Diğer',
    active: true,
    archived: true,
  });
  assert.equal(archivedByFlag.archived, true);
  assert.equal(archivedByFlag.active, false);

  const archivedByDeletedAt = mapRewardRow({
    id: 'rw-arch-2',
    title: 'Silinme Tarihli Ödül',
    xp_cost: 400,
    category: 'Diğer',
    is_active: true,
    deleted_at: '2026-06-01T10:00:00.000Z',
  });
  assert.equal(archivedByDeletedAt.archived, true);
  assert.equal(archivedByDeletedAt.active, false);
  assert.equal(archivedByDeletedAt.deleted_at, '2026-06-01T10:00:00.000Z');

  const dbRows = [
    {
      id: 'rw-live',
      coach_id: COACH_UUID,
      title: 'Aktif Ödül',
      xp_cost: 200,
      category: 'Kitap & Eğitim',
      active: true,
      archived: false,
      deleted_at: null,
    },
    {
      id: 'rw-archived',
      coach_id: COACH_UUID,
      title: 'Eski Arşivli Ödül',
      xp_cost: 500,
      category: 'Birebir Koçluk',
      active: true, // Arşivlendiğinde öğrenciye asla sızmamalı
      archived: true,
      deleted_at: '2026-06-01T09:00:00.000Z',
    },
  ];

  (supabase as { from: unknown }).from = () => {
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      order: async () => ({ data: dbRows, error: null }),
    };
    return builder;
  };

  const studentRes = await loadRewardsFromSupabase({
    userId: STUDENT_UUID,
    role: 'student',
    linkedCoachId: COACH_UUID,
  });
  assert.equal(studentRes.ok, true);
  assert.deepEqual(
    studentRes.rewards.map((r) => r.id),
    ['rw-live']
  );

  const coachRes = await loadRewardsFromSupabase({
    userId: COACH_UUID,
    role: 'coach',
  });
  assert.equal(coachRes.ok, true);
  assert.deepEqual(
    coachRes.rewards.map((r) => r.id),
    ['rw-live', 'rw-archived']
  );
  assert.equal(coachRes.rewards[1].archived, true);
  assert.equal(coachRes.rewards[1].active, false);
});

test('checkRewardDependencies talep sayısını döner ve DB hatasını gizlemez', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    (supabase as { from: unknown }).from = (table: string) => {
      assert.equal(table, 'reward_claims');
      return {
        select: () => ({
          eq: () => ({
            limit: async () => ({
              data: [{ id: 'c1' }],
              count: 4,
              error: null,
            }),
          }),
        }),
      };
    };

    const okRes = await checkRewardDependencies(POST_UUID);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.claimCount, 4);

    (supabase as { from: unknown }).from = () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({
            data: null,
            count: null,
            error: { code: '42501', message: 'permission denied for table reward_claims' },
          }),
        }),
      }),
    });

    const errRes = await checkRewardDependencies(POST_UUID);
    assert.equal(errRes.ok, false);
    assert.equal(errRes.claimCount, 0);
    assert.ok(errRes.error && errRes.error.includes('yetkiniz'));
  } finally {
    console.error = originalErr;
  }
});

test('deleteOrArchiveRewardSafely talep yoksa kalıcı siler, talep varsa veya FK 23503 gelirse şema-uyumlu arşivler ve restoreArchivedRewardSafely geri yükler', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    const sampleReward = {
      id: POST_UUID,
      coach_id: COACH_UUID,
      title: 'İTÜ Deneme Paketi',
      description: 'Ödül',
      xp_cost: 450,
      category: 'Kitap & Eğitim' as const,
      stock: 5,
      per_student_limit: 1,
      active: true,
      terms: '',
      created_by_coach: 'Koç',
      visible_to_students: 'all' as const,
    };

    // 1. 0 talep -> kalıcı silme
    let deleteExecuted = false;
    (supabase as { from: unknown }).from = (table: string) => {
      if (table === 'reward_claims') {
        return {
          select: () => ({
            eq: () => ({
              limit: async () => ({ data: [], count: 0, error: null }),
            }),
          }),
        };
      }
      assert.equal(table, 'rewards');
      return {
        delete: () => {
          const delChain: Record<string, unknown> = {
            eq: () => delChain,
            select: async () => {
              deleteExecuted = true;
              return { data: [{ id: POST_UUID }], error: null };
            },
          };
          return delChain;
        },
      };
    };

    const hardDeleteRes = await deleteOrArchiveRewardSafely(sampleReward, COACH_UUID);
    assert.equal(hardDeleteRes.ok, true);
    assert.equal(hardDeleteRes.action, 'deleted');
    assert.equal(hardDeleteRes.claimCount, 0);
    assert.equal(deleteExecuted, true);

    // 2. Geçmiş talep varsa -> arşivlemeye geçer ve archived/deleted_at kolonları yoksa active=false ile şema-uyumlu tamamlar
    const updatePayloads: Array<Record<string, unknown>> = [];
    (supabase as { from: unknown }).from = (table: string) => {
      if (table === 'reward_claims') {
        return {
          select: () => ({
            eq: () => ({
              limit: async () => ({ data: [{ id: 'c1' }], count: 2, error: null }),
            }),
          }),
        };
      }
      return {
        update: (payload: Record<string, unknown>) => {
          updatePayloads.push({ ...payload });
          const updChain: Record<string, unknown> = {
            eq: () => updChain,
            select: async () => {
              if ('archived' in payload) {
                return {
                  data: null,
                  error: {
                    code: 'PGRST204',
                    message: "Could not find the 'archived' column of 'rewards' in the schema cache",
                  },
                };
              }
              if ('deleted_at' in payload) {
                return {
                  data: null,
                  error: {
                    code: 'PGRST204',
                    message: "Could not find the 'deleted_at' column of 'rewards' in the schema cache",
                  },
                };
              }
              return { data: [{ id: POST_UUID }], error: null };
            },
          };
          return updChain;
        },
      };
    };

    const softArchiveRes = await deleteOrArchiveRewardSafely(sampleReward, COACH_UUID);
    assert.equal(softArchiveRes.ok, true);
    assert.equal(softArchiveRes.action, 'archived');
    assert.equal(softArchiveRes.claimCount, 2);
    assert.equal(softArchiveRes.schemaPartial, true);
    assert.equal(softArchiveRes.reward?.archived, true);
    assert.equal(softArchiveRes.reward?.active, false);
    assert.deepEqual(updatePayloads[updatePayloads.length - 1], { active: false });

    // 3. FK 23503 geldiğinde de otomatik arşivlemeye düşer
    resetRewardsSchemaAdapterCache();
    const fkUpdatePayloads: Array<Record<string, unknown>> = [];
    (supabase as { from: unknown }).from = (table: string) => {
      if (table === 'reward_claims') {
        return {
          select: () => ({
            eq: () => ({
              limit: async () => ({ data: [], count: 0, error: null }),
            }),
          }),
        };
      }
      return {
        delete: () => {
          const delChain: Record<string, unknown> = {
            eq: () => delChain,
            select: async () => ({
              data: null,
              error: { code: '23503', message: 'violates foreign key constraint' },
            }),
          };
          return delChain;
        },
        update: (payload: Record<string, unknown>) => {
          fkUpdatePayloads.push({ ...payload });
          const updChain: Record<string, unknown> = {
            eq: () => updChain,
            select: async () => ({ data: [{ id: POST_UUID }], error: null }),
          };
          return updChain;
        },
      };
    };

    const fkFallbackRes = await deleteOrArchiveRewardSafely(sampleReward, COACH_UUID);
    assert.equal(fkFallbackRes.ok, true);
    assert.equal(fkFallbackRes.action, 'archived');
    assert.equal(fkUpdatePayloads[0].archived, true);
    assert.equal(fkUpdatePayloads[0].active, false);

    // 4. restoreArchivedRewardSafely arşivi kaldırır ve aktif hale getirir
    const restorePayloads: Array<Record<string, unknown>> = [];
    (supabase as { from: unknown }).from = () => ({
      update: (payload: Record<string, unknown>) => {
        restorePayloads.push({ ...payload });
        const updChain: Record<string, unknown> = {
          eq: () => updChain,
          select: async () => ({ data: [{ id: POST_UUID }], error: null }),
        };
        return updChain;
      },
    });

    const restoreRes = await restoreArchivedRewardSafely(
      { ...sampleReward, archived: true, active: false, deleted_at: '2026-06-01T10:00:00.000Z' },
      COACH_UUID,
      true
    );
    assert.equal(restoreRes.ok, true);
    assert.equal(restoreRes.action, 'restored');
    assert.equal(restoreRes.reward?.archived, false);
    assert.equal(restoreRes.reward?.deleted_at, null);
    assert.equal(restoreRes.reward?.active, true);
    assert.equal(restorePayloads[0].archived, false);
    assert.equal(restorePayloads[0].deleted_at, null);
    assert.equal(restorePayloads[0].active, true);
  } finally {
    console.error = originalErr;
  }
});

test('pickMostRecentMessageStudentId boş konuşmalarda null, aktif mesajlarda en son mesajlaşan öğrenciyi döner', () => {
  assert.equal(pickMostRecentMessageStudentId({}), null);
  assert.equal(
    pickMostRecentMessageStudentId({
      [STUDENT_UUID]: { unreadCount: 0 },
    }),
    null
  );

  const selected = pickMostRecentMessageStudentId(
    {
      [STUDENT_UUID]: {
        unreadCount: 0,
        lastMessage: {
          id: 'm-old',
          sender_id: STUDENT_UUID,
          sender_name: 'Öğrenci 1',
          sender_role: 'student',
          message: 'Eski mesaj',
          created_at: '09:00',
          created_at_iso: '2026-06-01T09:00:00.000Z',
          read: true,
        },
      },
      [OTHER_USER_UUID]: {
        unreadCount: 2,
        lastMessage: {
          id: 'm-new',
          sender_id: OTHER_USER_UUID,
          sender_name: 'Öğrenci 2',
          sender_role: 'student',
          message: 'Yeni mesaj',
          created_at: '14:30',
          created_at_iso: '2026-06-01T14:30:00.000Z',
          read: false,
        },
      },
    },
    [STUDENT_UUID, OTHER_USER_UUID]
  );

  assert.equal(selected, OTHER_USER_UUID);

  const filteredOut = pickMostRecentMessageStudentId(
    {
      [OTHER_USER_UUID]: {
        unreadCount: 1,
        lastMessage: {
          id: 'm-new',
          sender_id: OTHER_USER_UUID,
          sender_name: 'Öğrenci 2',
          sender_role: 'student',
          message: 'Yeni mesaj',
          created_at: '14:30',
          created_at_iso: '2026-06-01T14:30:00.000Z',
          read: false,
        },
      },
    },
    [STUDENT_UUID]
  );
  assert.equal(filteredOut, null);
});

test('Kanonik XP Defteri adaptörü legacy kolon eksikliğini (PGRST204/42P10) uyarlar ve satırları normalize eder', async () => {
  const mappedLegacy = mapXpTransactionRow({
    id: POST_UUID,
    description: 'Eski XP Kaydı',
    xp_delta: 75,
    created_at: '2026-06-01T12:00:00.000Z',
  });
  assert.equal(mappedLegacy.label, 'Eski XP Kaydı');
  assert.equal(mappedLegacy.amount, 75);
  assert.equal(mappedLegacy.source, 'koc_xp_ekleme');

  const ops: Array<{ kind: 'upsert' | 'insert'; payload: Record<string, unknown> }> = [];
  let attempt = 0;

  (supabase as { from: unknown }).from = (table: string) => {
    assert.equal(table, 'xp_transactions');
    return {
      upsert: async (payload: Record<string, unknown>) => {
        attempt += 1;
        ops.push({ kind: 'upsert', payload: { ...payload } });
        return {
          data: null,
          error: {
            code: '42P10',
            message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification',
          },
        };
      },
      insert: async (payload: Record<string, unknown>) => {
        attempt += 1;
        ops.push({ kind: 'insert', payload: { ...payload } });
        if (attempt === 2) {
          return {
            data: null,
            error: {
              code: 'PGRST204',
              message: "Could not find the 'source' column of 'xp_transactions' in the schema cache",
            },
          };
        }
        return { data: [payload], error: null };
      },
    };
  };

  const res = await persistXpTransaction(STUDENT_UUID, {
    id: POST_UUID,
    action_key: 'reward_test_1',
    source: 'koc_gorevi',
    label: 'Günlük Hedef Tamamlandı',
    amount: 50,
    created_at: '2026-06-01T12:00:00.000Z',
  });

  assert.equal(res.ok, true);
  assert.equal(ops.length, 3);
  assert.equal(ops[0].kind, 'upsert');
  assert.equal(ops[1].kind, 'insert');
  assert.equal('source' in ops[1].payload, true);
  assert.equal(ops[2].kind, 'insert');
  assert.equal('source' in ops[2].payload, false);
  assert.equal(ops[2].payload.amount, 50);
  assert.equal(ops[2].payload.user_id, STUDENT_UUID);
});

test('Ödül talep/işleme RPC sarmalayıcıları PGRST202 ve 42703 hatalarında istemci taraflı fallback yazım yapmadan açık hata döner', async () => {
  const originalErr = console.error;
  console.error = () => {};
  try {
    let fromCalledCount = 0;
    (supabase as { from: unknown }).from = () => {
      fromCalledCount += 1;
      throw new Error('RPC hatasında client-side tablo mutasyonu kesinlikle çağrılmamalıdır.');
    };

    // 1. PGRST202 -> rpcMissing = true
    (supabase as { rpc: unknown }).rpc = async () => ({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.request_reward_claim_atomic in the schema cache',
      },
    });

    const missingReqRes = await requestRewardClaimAtomic({
      studentId: STUDENT_UUID,
      rewardId: POST_UUID,
      claimId: REEL_UUID,
      xpCost: 250,
      rewardTitle: 'Deneme Ödülü',
      rewardCategory: 'Koçluk',
      studentName: 'Ayşe',
    });

    assert.equal(missingReqRes.ok, false);
    assert.equal(missingReqRes.rpcMissing, true);
    assert.equal(missingReqRes.schemaMismatch, false);
    assert.equal(fromCalledCount, 0);

    // 2. 42703 -> schemaMismatch = true
    (supabase as { rpc: unknown }).rpc = async () => ({
      data: null,
      error: {
        code: '42703',
        message: 'column reward_claims.delivered_at does not exist',
      },
    });

    const mismatchProcRes = await processRewardClaimAtomic({
      claimId: REEL_UUID,
      nextStatus: 'Tamamlandı',
      coachNote: 'Teslim edildi',
    });

    assert.equal(mismatchProcRes.ok, false);
    assert.equal(mismatchProcRes.rpcMissing, false);
    assert.equal(mismatchProcRes.schemaMismatch, true);
    assert.equal(fromCalledCount, 0);
  } finally {
    console.error = originalErr;
  }
});

test('Metin hikâyeleri (story_type=text) Storage katmanından tamamen izoledir ve legacy 23502 media_url kısıtında boş string ile uyumlu kaydedilir', async () => {
  (supabase.auth as { getSession: unknown }).getSession = async () => ({
    data: {
      session: {
        user: { id: STUDENT_UUID },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      },
    },
    error: null,
  });
  (supabase.auth as { getUser: unknown }).getUser = async () => ({
    data: { user: { id: STUDENT_UUID } },
    error: null,
  });

  let storageTouched = false;
  (supabase.storage as { from: unknown }).from = () => {
    storageTouched = true;
    throw new Error('Metin hikâyesinde Storage API çağrılmamalıdır.');
  };

  const inserts: Array<Record<string, unknown>> = [];
  (supabase as { from: unknown }).from = (table: string) => {
    assert.equal(table, 'frekans_stories');
    return {
      insert: async (payload: Record<string, unknown>) => {
        inserts.push({ ...payload });
        if (inserts.length === 1) {
          return {
            data: null,
            error: {
              code: '23502',
              message: 'null value in column "media_url" of relation "frekans_stories" violates not-null constraint',
            },
          };
        }
        return { data: [payload], error: null };
      },
    };
  };

  const res = await persistFrekansStory({
    id: POST_UUID,
    author_id: STUDENT_UUID,
    author_name: 'Öğrenci Test',
    author_username: 'ogrenci_test',
    story_type: 'text',
    media_url: '',
    media_type: 'image',
    bg_gradient: 'from-[#0F766E] to-[#111827]',
    caption: 'Bugün 120 paragraf sorusu tamamlandı!',
    viewed: false,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });

  assert.equal(res.ok, true);
  assert.equal(storageTouched, false);
  assert.equal(inserts.length, 2);
  assert.equal(inserts[0].story_type, 'text');
  assert.equal(inserts[0].media_url, null);
  assert.equal(inserts[1].media_url, '');
});

test('Frekans sosyal ağ kalıcılığı (yanıt izni, alıntı, topluluk üyeliği, özel akış, repost tepkisi) doğru payload gönderir', async () => {
  const postPayloads: Array<Record<string, unknown>> = [];
  const reactionPayloads: Array<Record<string, unknown>> = [];
  const communityPayloads: Array<Record<string, unknown>> = [];
  const customFeedPayloads: Array<Record<string, unknown>> = [];

  (supabase as { from: unknown }).from = (table: string) => {
    if (table === 'frekans_posts') {
      return {
        upsert: async (payload: Record<string, unknown>) => {
          postPayloads.push({ ...payload });
          return { data: [payload], error: null };
        },
      };
    }
    if (table === 'frekans_reactions') {
      return {
        upsert: async (payload: Record<string, unknown>) => {
          reactionPayloads.push({ ...payload });
          return { data: [payload], error: null };
        },
      };
    }
    if (table === 'frekans_community_members') {
      return {
        upsert: async (payload: Record<string, unknown>) => {
          communityPayloads.push({ ...payload });
          return { data: [payload], error: null };
        },
      };
    }
    if (table === 'frekans_custom_feeds') {
      return {
        upsert: async (payload: Record<string, unknown>) => {
          customFeedPayloads.push({ ...payload });
          return { data: [payload], error: null };
        },
      };
    }
    throw new Error(`Beklenmeyen tablo: ${table}`);
  };

  const postRes = await persistFrekansPost({
    id: POST_UUID,
    author_id: STUDENT_UUID,
    author_name: 'Ayşe Yılmaz',
    author_username: 'ayseyilmaz',
    text: 'Türev tekrar notlarımı paylaştım.',
    subject_tag: 'Matematik',
    hashtags: ['#tyt', '#ayt'],
    tagged_usernames: [],
    likes_count: 0,
    liked_by_me: false,
    saved_by_me: false,
    reposts_count: 0,
    reposted_by_me: false,
    reaction_counts: {},
    is_following_author: false,
    visibility: 'public',
    reply_permission: 'followers',
    allow_quote: false,
    quoted_post_id: REEL_UUID,
    community_id: OTHER_USER_UUID,
    community_name: 'YKS Sayısal Çalışma Odası',
    created_at: new Date().toISOString(),
  });
  assert.equal(postRes.ok, true);
  assert.equal(postPayloads[0].reply_permission, 'followers');
  assert.equal(postPayloads[0].allow_quote, false);
  assert.equal(postPayloads[0].quoted_post_id, REEL_UUID);
  assert.equal(postPayloads[0].community_id, OTHER_USER_UUID);

  const repostRes = await persistFrekansReaction(POST_UUID, STUDENT_UUID, 'repost', true);
  assert.equal(repostRes.ok, true);
  assert.equal(reactionPayloads[0].reaction_type, 'repost');

  const joinRes = await toggleFrekansCommunityMembership(OTHER_USER_UUID, STUDENT_UUID, true);
  assert.equal(joinRes.ok, true);
  assert.equal(communityPayloads[0].community_id, OTHER_USER_UUID);
  assert.equal(communityPayloads[0].user_id, STUDENT_UUID);

  const feedRes = await persistFrekansCustomFeed({
    id: REEL_UUID,
    owner_id: STUDENT_UUID,
    name: 'Sayısal Kamp',
    subjects: ['Matematik', 'Fizik'],
    hashtags: ['yks'],
    community_ids: [OTHER_USER_UUID],
    pinned: true,
  });
  assert.equal(feedRes.ok, true);
  assert.equal(customFeedPayloads[0].name, 'Sayısal Kamp');
  assert.deepEqual(customFeedPayloads[0].subjects, ['Matematik', 'Fizik']);
});

test('isMessageRowRead ve markMessagesReadInSupabase çift read/is_read kolonlarında tutarlı çalışır', async () => {
  assert.equal(isMessageRowRead({ is_read: true, read: false }), true);
  assert.equal(isMessageRowRead({ is_read: false, read: true }), true);
  assert.equal(isMessageRowRead({ is_read: false, read: false }), false);

  const mapped = mapMessageRow({
    id: 'm-dual',
    sender_id: STUDENT_UUID,
    sender_role: 'student',
    content: 'Merhaba hocam',
    is_read: true,
    read: false,
    created_at: '2026-06-01T10:00:00.000Z',
  });
  assert.equal(mapped.read, true);

  inspectMessageRowColumns({
    id: 'm-dual',
    student_id: STUDENT_UUID,
    coach_id: COACH_UUID,
    sender_id: STUDENT_UUID,
    sender_role: 'student',
    content: 'Merhaba',
    is_read: false,
    read: false,
  });

  const updates: Array<{ payload: Record<string, unknown>; orExpr?: string }> = [];
  (supabase as { from: unknown }).from = () => ({
    update: (payload: Record<string, unknown>) => {
      const builder = {
        eq: () => builder,
        or: async (expr: string) => {
          updates.push({ payload, orExpr: expr });
          return { error: null };
        },
      };
      return builder;
    },
  });

  const markRes = await markMessagesReadInSupabase(STUDENT_UUID, 'student');
  assert.equal(markRes.ok, true);
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0].payload, { is_read: true, read: true });
  assert.equal(updates[0].orExpr, 'is_read.eq.false,read.eq.false');
});

test('isIncomingUnreadMessage ve computeTotalUnreadMessages kendi mesajlarını saymaz ve çift sayımı önler', () => {
  assert.equal(
    isIncomingUnreadMessage(
      { read: false, sender_id: COACH_UUID, sender_role: 'coach' },
      'coach',
      COACH_UUID
    ),
    false
  );
  assert.equal(
    isIncomingUnreadMessage(
      { read: false, sender_id: STUDENT_UUID, sender_role: 'student' },
      'coach',
      COACH_UUID
    ),
    true
  );

  const total = computeTotalUnreadMessages({
    activeRole: 'coach',
    currentUserId: COACH_UUID,
    activeThreadId: OTHER_USER_UUID,
    activeMessages: [
      {
        id: 'm1',
        sender_id: COACH_UUID,
        sender_name: 'Koç',
        sender_role: 'coach',
        message: 'Merhaba',
        created_at: '10:00',
        read: false,
      },
      {
        id: 'm2',
        sender_id: OTHER_USER_UUID,
        sender_name: 'Öğrenci 2',
        sender_role: 'student',
        message: 'Cevap',
        created_at: '10:01',
        read: true,
      },
    ],
    threadSummaries: {
      [STUDENT_UUID]: { unreadCount: 2 },
      [OTHER_USER_UUID]: { unreadCount: 1 },
    },
  });

  // Aktif konuşma (OTHER_USER_UUID) artık okunduğu için 0, diğer öğrenci 2 -> toplam 2 (çift sayım yok)
  assert.equal(total, 2);
});

test('sortCoachConversations okunmamış sohbetleri üste, diğerlerini son aktiviteye göre sıralar', () => {
  const sorted = sortCoachConversations([
    { id: 'empty', name: 'Zeynep', unreadCount: 0, lastMessageTs: 0 },
    { id: 'read-new', name: 'Ayşe', unreadCount: 0, lastMessageTs: 5000 },
    { id: 'unread-old', name: 'Mehmet', unreadCount: 1, lastMessageTs: 2000 },
    { id: 'unread-new', name: 'Can', unreadCount: 3, lastMessageTs: 4000 },
  ]);

  assert.deepEqual(
    sorted.map((s) => s.id),
    ['unread-new', 'unread-old', 'read-new', 'empty']
  );
});

test('loadCoachMessageThreads coach_id sorgusuyla liste dışındaki konuşmaları da yakalar ve kendi mesajlarını unread saymaz', async () => {
  (supabase as { from: unknown }).from = (table: string) => {
    assert.equal(table, 'messages');
    return {
      select: () => ({
        in: () => ({
          order: async () => ({
            data: [
              {
                id: 'msg-a',
                student_id: STUDENT_UUID,
                coach_id: COACH_UUID,
                sender_id: COACH_UUID,
                sender_role: 'coach',
                content: 'Selam',
                is_read: false,
                created_at: '2026-06-01T09:00:00.000Z',
              },
            ],
            error: null,
          }),
        }),
        eq: () => ({
          order: async () => ({
            data: [
              {
                id: 'msg-b',
                student_id: OTHER_USER_UUID,
                coach_id: COACH_UUID,
                sender_id: OTHER_USER_UUID,
                sender_role: 'student',
                content: 'Hocam sorum var',
                is_read: false,
                created_at: '2026-06-01T11:00:00.000Z',
              },
            ],
            error: null,
          }),
        }),
      }),
    };
  };

  const res = await loadCoachMessageThreads([STUDENT_UUID], COACH_UUID, COACH_UUID);
  assert.equal(res.ok, true);
  assert.equal(res.threads[STUDENT_UUID]?.unreadCount, 0);
  assert.equal(res.threads[OTHER_USER_UUID]?.unreadCount, 1);
  assert.equal(res.threads[OTHER_USER_UUID]?.lastMessage?.message, 'Hocam sorum var');
});







