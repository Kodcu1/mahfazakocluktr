import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Home,
  Compass,
  Film,
  PlusSquare,
  Bell,
  User as UserIcon,
  Shield,
  Database,
  X,
  TrendingUp,
  BadgeCheck,
  UserPlus,
  UserCheck,
  Clock,
  Award,
  AlertTriangle,
  RefreshCw,
  Users,
  SlidersHorizontal,
  Plus,
  Trash2,
  Check,
  ArrowLeft,
} from 'lucide-react';
import {
  ExamResult,
  FrekansCollection,
  FrekansComment,
  FrekansCommunity,
  FrekansCustomFeed,
  FrekansExploreCategory,
  FrekansHighlight,
  FrekansMediaItem,
  FrekansNotification,
  FrekansPost,
  FrekansReel,
  FrekansReplyPermission,
  FrekansReport,
  FrekansStory,
  FrekansUser,
  StudentProfile,
  StudyLog,
  UserRole,
} from '../../types';
import { getStudySubjectsForProfile } from '../../config/exams';
import { UserAvatar } from '../UserAvatar';
import { FrekansLogo } from '../frekans/FrekansLogo';
import { FrekansStoriesSection } from '../frekans/FrekansStoriesSection';
import { FrekansPostCard } from '../frekans/FrekansPostCard';
import { FrekansPostDetailModal } from '../frekans/FrekansPostDetailModal';
import { FrekansComposerModal } from '../frekans/FrekansComposerModal';
import { FrekansReelsView } from '../frekans/FrekansReelsView';
import { FrekansExploreView } from '../frekans/FrekansExploreView';
import { FrekansNotificationsView } from '../frekans/FrekansNotificationsView';
import { FrekansProfileView } from '../frekans/FrekansProfileView';
import { FrekansPrivacyModals } from '../frekans/FrekansPrivacyModals';
import ASSET_STUDY_DESK from '../../assets/images/frekans_study_desk_1794741098685.jpg';
import ASSET_LIBRARY_NOTES from '../../assets/images/frekans_library_notes_1794741099451.jpg';
import ASSET_CAMPUS_COVER from '../../assets/images/frekans_campus_cover_1794741100771.jpg';
import ASSET_STUDENT_REEL from '../../assets/images/frekans_student_reel_1794741100235.jpg';
import {
  deleteFrekansComment,
  deleteFrekansCustomFeed,
  deleteFrekansPostSafely,
  deleteFrekansReelSafely,
  deleteFrekansStorySafely,
  ensureUuid,
  isUuid,
  loadFrekansCommentsForPost,
  loadFrekansCommunities,
  loadFrekansCustomFeeds,
  loadFrekansDataFromSupabase,
  loadFrekansNotificationsFromDb,
  loadMoreFrekansPosts,
  markAllNotificationsReadInDb,
  markNotificationReadInDb,
  OFFICIAL_FREKANS_COMMUNITIES,
  persistFrekansComment,
  persistFrekansCustomFeed,
  persistFrekansFollow,
  persistFrekansNotification,
  persistFrekansPost,
  persistFrekansReaction,
  persistFrekansReel,
  persistFrekansReelComment,
  persistFrekansReelReaction,
  persistFrekansReelShare,
  persistFrekansStory,
  PersistResult,
  toggleFrekansCommunityMembership,
  updateFrekansComment,
  updateFrekansCommentHidden,
  updateFrekansPost,
} from '../../services/supabasePersistence';
import {
  getPendingStorageCleanups,
  retryPendingStorageCleanups,
} from '../../services/supabaseCapabilities';
import { runMediaPersistTransaction } from '../../services/frekansMediaTransaction';

const DEMO_POST_IDS = new Set(['fp-1', 'fp-2', 'fp-self-1']);
const DEMO_STORY_IDS = new Set(['st-self-1', 'st-comm-1']);
const DEMO_HIGHLIGHT_IDS = new Set(['hl-1', 'hl-2']);
const DEMO_REEL_IDS = new Set(['rl-1', 'rl-2']);
const DEMO_COMMENT_IDS = new Set(['cm-1', 'cm-2', 'cm-3']);

interface FrekansCoViewProps {
  student: StudentProfile;
  activeRole?: UserRole;
  isDemoSession?: boolean;
  studyLogs?: StudyLog[];
  exams?: ExamResult[];
  schemaAvailable?: boolean;
  onUpdateStudent?: (updated: Partial<StudentProfile>) => void;
  onUpdateVisibility: (allowActivityShare: boolean) => void;
  onEmitNotification?: (notification: FrekansNotification) => void;
}

type FrekansNavSection = 'feed' | 'communities' | 'explore' | 'reels' | 'notifications' | 'profile';

export function FrekansCoView({
  student,
  activeRole = 'student',
  isDemoSession = false,
  studyLogs = [],
  exams = [],
  schemaAvailable = false,
  onUpdateStudent,
  onUpdateVisibility,
  onEmitNotification,
}: FrekansCoViewProps) {
  const subjects = useMemo(
    () => getStudySubjectsForProfile(student.exam_type, student.ayt_field),
    [student.exam_type, student.ayt_field]
  );

  // Navigation & Feed Filter State
  const [section, setSection] = useState<FrekansNavSection>('feed');
  const [activeFeedId, setActiveFeedId] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  const [communities, setCommunities] = useState<FrekansCommunity[]>(OFFICIAL_FREKANS_COMMUNITIES);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [customFeeds, setCustomFeeds] = useState<FrekansCustomFeed[]>([]);
  const [manageFeedsOpen, setManageFeedsOpen] = useState(false);
  const [newFeedName, setNewFeedName] = useState('');
  const [newFeedSubjects, setNewFeedSubjects] = useState<string[]>([]);
  const [newFeedHashtags, setNewFeedHashtags] = useState('');
  const [newFeedCommunities, setNewFeedCommunities] = useState<string[]>([]);
  const [profileHistory, setProfileHistory] = useState<string[]>([student.id]);
  const [exploreQuery, setExploreQuery] = useState('');
  const [feedPageSize, setFeedPageSize] = useState(6);
  const [hasMoreServerPosts, setHasMoreServerPosts] = useState(false);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [confirmDeletePost, setConfirmDeletePost] = useState<FrekansPost | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [pendingCleanupsCount, setPendingCleanupsCount] = useState<number>(() =>
    getPendingStorageCleanups().length
  );
  const [retryingCleanups, setRetryingCleanups] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [storiesError, setStoriesError] = useState<string | null>(null);
  const [reelsSchemaAvailable, setReelsSchemaAvailable] = useState(true);
  const [reelsError, setReelsError] = useState<string | null>(null);

  const isLiveMode = !isDemoSession && isUuid(student.id);
  const feedPageSizeRef = useRef(feedPageSize);
  feedPageSizeRef.current = feedPageSize;
  const followInFlightRef = useRef<Set<string>>(new Set());
  const emittedNotifIdsRef = useRef<Set<string>>(new Set());

  const buildSelfFrekansUser = useCallback(
    (s: StudentProfile): FrekansUser => ({
      id: s.id,
      full_name: s.full_name,
      username: s.username,
      bio: s.bio,
      avatar_url: s.avatar_url,
      cover_url: s.cover_url || (isDemoSession ? ASSET_CAMPUS_COVER : undefined),
      website: s.website || '',
      location: s.location || (isDemoSession ? 'İstanbul, Türkiye' : ''),
      joined_at: s.joined_at || '2026',
      exam_type: s.exam_type,
      verified: Boolean(s.verified),
      is_private: Boolean(s.is_private_profile),
      allow_tagging: s.allow_tagging ?? true,
      allow_comments: s.allow_comments_default ?? true,
      followers_ids: isDemoSession ? ['community-01', 'community-02'] : [],
      following_ids: isDemoSession ? ['community-01'] : [],
      pending_request_ids: isDemoSession ? ['community-03'] : [],
    }),
    [isDemoSession]
  );

  // Users Directory (live mode starts strictly clean with no mock followers or demo accounts)
  const [users, setUsers] = useState<FrekansUser[]>(() => {
    const selfUser: FrekansUser = {
      id: student.id,
      full_name: student.full_name,
      username: student.username,
      bio: student.bio,
      avatar_url: student.avatar_url,
      cover_url: student.cover_url || (isDemoSession ? ASSET_CAMPUS_COVER : undefined),
      website: student.website || '',
      location: student.location || (isDemoSession ? 'İstanbul, Türkiye' : ''),
      joined_at: student.joined_at || '2026',
      exam_type: student.exam_type,
      verified: Boolean(student.verified),
      is_private: Boolean(student.is_private_profile),
      allow_tagging: student.allow_tagging ?? true,
      allow_comments: student.allow_comments_default ?? true,
      followers_ids: isDemoSession ? ['community-01', 'community-02'] : [],
      following_ids: isDemoSession ? ['community-01'] : [],
      pending_request_ids: isDemoSession ? ['community-03'] : [],
    };
    if (!isDemoSession && isUuid(student.id)) {
      return [selfUser];
    }
    return [
      selfUser,
      {
        id: 'community-01',
        full_name: 'Deniz Arslan',
        username: 'denizarslan',
        bio: '2026 YKS Sayısal · Türev, fizik ve düzenli deneme günlüğü notlarımı paylaşıyorum.',
        cover_url: ASSET_CAMPUS_COVER,
        location: 'Ankara, Türkiye',
        website: 'mahfaza.co',
        joined_at: 'Ekim 2025',
        exam_type: 'YKS',
        verified: true,
        is_private: false,
        allow_tagging: true,
        allow_comments: true,
        followers_ids: [student.id, 'community-02'],
        following_ids: [student.id],
        pending_request_ids: [],
      },
      {
        id: 'community-02',
        full_name: 'Kaan Özdemir',
        username: 'kaanozdemir',
        bio: 'Görsel zihin haritaları ile Biyoloji & Kimya tekrarları.',
        location: 'İzmir, Türkiye',
        joined_at: 'Kasım 2025',
        exam_type: 'YKS',
        verified: false,
        is_private: false,
        allow_tagging: true,
        allow_comments: true,
        followers_ids: ['community-01'],
        following_ids: [student.id],
        pending_request_ids: [],
      },
      {
        id: 'community-03',
        full_name: 'Elif Demirtaş',
        username: 'elifdemirtas',
        bio: 'Eşit Ağırlık çalışma disiplini · Kitap özetleri ve paragraf kampı.',
        location: 'Bursa, Türkiye',
        joined_at: 'Şubat 2026',
        exam_type: 'YKS',
        verified: false,
        is_private: true,
        allow_tagging: true,
        allow_comments: true,
        followers_ids: ['community-01'],
        following_ids: [],
        pending_request_ids: [],
      },
    ];
  });

  // Live mode guard: when student.id hydrates to real UUID, purge any demo/empty records and reset profileHistory
  useEffect(() => {
    if (!isLiveMode) return;
    setProfileHistory((prev) => {
      const cleaned = prev.filter((id) => isUuid(id));
      return cleaned.length > 0 ? cleaned : [student.id];
    });
    setUsers((prev) => {
      const filtered = prev.filter((u) => isUuid(u.id));
      const hasSelf = filtered.some((u) => u.id === student.id);
      return hasSelf ? filtered : [buildSelfFrekansUser(student), ...filtered];
    });
    setPosts((prev) => prev.filter((p) => !DEMO_POST_IDS.has(p.id)));
    setStories((prev) => prev.filter((s) => !DEMO_STORY_IDS.has(s.id)));
    setHighlights((prev) => prev.filter((h) => !DEMO_HIGHLIGHT_IDS.has(h.id)));
    setReels((prev) => prev.filter((r) => !DEMO_REEL_IDS.has(r.id)));
    setComments((prev) => prev.filter((c) => !DEMO_COMMENT_IDS.has(c.id)));
  }, [isLiveMode, student, buildSelfFrekansUser]);

  // Keep current Mahfaza StudentProfile fields synced into current FrekansUser record
  useEffect(() => {
    setUsers((prev) => {
      const hasSelf = prev.some((u) => u.id === student.id);
      if (!hasSelf) {
        return [buildSelfFrekansUser(student), ...prev];
      }
      return prev.map((u) =>
        u.id === student.id
          ? {
              ...u,
              full_name: student.full_name,
              username: student.username,
              bio: student.bio,
              avatar_url: student.avatar_url,
              cover_url: student.cover_url !== undefined ? student.cover_url : u.cover_url,
              exam_type: student.exam_type,
            }
          : u
      );
    });
  }, [
    student,
    buildSelfFrekansUser,
  ]);

  const refreshFrekansData = useCallback(async () => {
    if (isDemoSession || !isUuid(student.id)) return;
    const [res, commRes, feedRes, notifRes] = await Promise.all([
      loadFrekansDataFromSupabase(student.id, Math.max(15, feedPageSizeRef.current)),
      loadFrekansCommunities(student.id),
      loadFrekansCustomFeeds(student.id),
      loadFrekansNotificationsFromDb(student.id),
    ]);

    if (commRes.communities.length > 0) {
      setCommunities(commRes.communities);
    }
    if (feedRes.ok) {
      setCustomFeeds(feedRes.feeds);
    }

    if (!res.available) {
      if (res.feedError) setFeedError(res.feedError);
      return;
    }

    setFeedError(res.feedError || null);
    setStoriesError(res.storiesError || null);
    setReelsSchemaAvailable(res.reelsAvailable ?? true);
    setReelsError(res.reelsError || null);

    if (res.users && res.users.length > 0) {
      const hasSelf = res.users.some((u) => u.id === student.id);
      const nextUsers = hasSelf
        ? res.users.map((u) =>
            u.id === student.id
              ? {
                  ...u,
                  full_name: student.full_name || u.full_name,
                  username: student.username || u.username,
                  bio: student.bio || u.bio,
                  avatar_url: student.avatar_url ?? u.avatar_url,
                  cover_url: student.cover_url !== undefined ? student.cover_url : u.cover_url,
                  exam_type: student.exam_type || u.exam_type,
                }
              : u
          )
        : [buildSelfFrekansUser(student), ...res.users];
      setUsers(nextUsers);
    }

    if (Array.isArray(res.posts)) {
      setPosts((prev) => {
        const savedSet = new Set(prev.filter((p) => p.saved_by_me).map((p) => p.id));
        return res.posts!.map((p) => ({
          ...p,
          saved_by_me: p.saved_by_me || savedSet.has(p.id),
        }));
      });
    }
    if (Array.isArray(res.reels)) {
      setReels(res.reels);
    }
    if (Array.isArray(res.comments)) {
      const loadedTargetIds = new Set([
        ...(res.posts || []).map((p) => p.id),
        ...(res.reels || []).map((r) => r.id),
      ]);
      setComments((prev) => {
        const preserved = prev.filter((c) => !loadedTargetIds.has(c.target_id));
        const prevMap = new Map(prev.map((c) => [c.id, c]));
        const merged = res.comments!.map((c) => {
          const existing = prevMap.get(c.id);
          return existing
            ? { ...c, likes_count: existing.likes_count, liked_by_me: existing.liked_by_me }
            : c;
        });
        return [...preserved, ...merged];
      });
    }
    setHasMoreServerPosts(Boolean(res.hasMorePosts));

    if (Array.isArray(res.stories)) {
      const nowMs = Date.now();
      setStories((prev) => {
        const viewedSet = new Set(prev.filter((s) => s.viewed).map((s) => s.id));
        return res.stories!
          .filter((s) => {
            if (s.author_id === student.id) return true;
            if (!s.expires_at) return false;
            const expMs = Date.parse(s.expires_at);
            return !Number.isNaN(expMs) && expMs > nowMs;
          })
          .map((s) => ({
            ...s,
            viewed: s.viewed || viewedSet.has(s.id),
          }));
      });
    }

    const dbFollowNotifs = Array.isArray(res.followNotifications) ? res.followNotifications : [];
    const dbTableNotifs = notifRes.ok ? notifRes.notifications : [];
    if (dbFollowNotifs.length > 0 || dbTableNotifs.length > 0) {
      setNotifications((prev) => {
        const prevReadMap = new Map(prev.map((n) => [n.id, Boolean(n.read)]));
        const combined = [...dbTableNotifs, ...dbFollowNotifs];
        const seenIds = new Set<string>();
        const merged: FrekansNotification[] = [];
        for (const n of combined) {
          if (seenIds.has(n.id)) continue;
          seenIds.add(n.id);
          merged.push({ ...n, read: Boolean(n.read || prevReadMap.get(n.id)) });
        }
        return merged;
      });
      [...dbTableNotifs, ...dbFollowNotifs].forEach((n) => {
        if (!n.read && !emittedNotifIdsRef.current.has(n.id)) {
          emittedNotifIdsRef.current.add(n.id);
          onEmitNotification?.(n);
        }
      });
    }
  }, [
    isDemoSession,
    student,
    buildSelfFrekansUser,
    onEmitNotification,
  ]);

  useEffect(() => {
    if (isDemoSession || !isUuid(student.id)) return;
    void refreshFrekansData();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshFrekansData();
      }
    }, 12000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshFrekansData();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isDemoSession, student.id, refreshFrekansData]);

  const usersMap = useMemo(() => {
    const map: Record<string, FrekansUser> = {};
    users.forEach((u) => {
      map[u.id] = u;
    });
    return map;
  }, [users]);

  const currentUser = usersMap[student.id] || users[0];

  // Stories & Highlights (Live mode strictly empty until real DB records load)
  const [stories, setStories] = useState<FrekansStory[]>((): FrekansStory[] =>
    isLiveMode
      ? []
      : [
          {
            id: 'st-self-1',
            author_id: student.id,
            author_name: student.full_name,
            author_username: student.username,
            author_avatar: student.avatar_url,
            story_type: 'text',
            media_url: '',
            media_type: 'image',
            bg_gradient: 'from-[#111827] via-[#115E59] to-[#0F766E]',
            emoji_overlay: '🎯',
            caption: 'Bugünkü Türev tekrar notlarım hazır. 3 blok odak seansı başlıyor!',
            privacy: 'public',
            viewers: [
              {
                id: 'community-01',
                name: 'Deniz Arslan',
                username: 'denizarslan',
                viewed_at: '12 dk önce',
              },
            ],
            created_at: '2s önce',
            expires_at: new Date(Date.now() + 22 * 60 * 60 * 1000).toISOString(),
            viewed: false,
          },
          {
            id: 'st-comm-1',
            author_id: 'community-01',
            author_name: 'Deniz Arslan',
            author_username: 'denizarslan',
            story_type: 'image',
            media_url: ASSET_STUDY_DESK,
            media_type: 'image',
            caption: 'Sabah 07:30 geometri masası.',
            privacy: 'public',
            viewers: [],
            created_at: '1s önce',
            expires_at: new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString(),
            viewed: false,
          },
        ]
  );

  const [highlights, setHighlights] = useState<FrekansHighlight[]>((): FrekansHighlight[] =>
    isLiveMode
      ? []
      : [
          {
            id: 'hl-1',
            owner_id: student.id,
            title: 'Türev Kampı',
            category: 'Eğitim',
            cover_gradient: 'from-[#111827] to-[#0F766E]',
            story_ids: ['st-self-1'],
          },
          {
            id: 'hl-2',
            owner_id: 'community-01',
            title: 'Masa Düzeni',
            category: 'Günlük',
            cover_gradient: 'from-[#0F766E] to-[#0F766E]',
            story_ids: ['st-comm-1'],
          },
        ]
  );

  // Posts & Comments (Live mode NEVER pastes real user identity onto mock/seed posts)
  const [posts, setPosts] = useState<FrekansPost[]>((): FrekansPost[] =>
    isLiveMode
      ? []
      : [
          {
            id: 'fp-1',
            author_id: 'community-01',
            author_name: 'Deniz Arslan',
            author_username: 'denizarslan',
            author_verified: true,
            created_at: '1 saat önce',
            text: 'Pomodoro ile 3 blok AYT Matematik ve Geometri tamamladım. Özellikle bileşke fonksiyon türevlerinde hata analiz defteri tutmak hızımı belirgin artırdı.',
            media_items: [
              {
                id: 'm-1a',
                url: ASSET_STUDY_DESK,
                type: 'image',
                aspect_ratio: '4:5',
                alt_text: 'Pencere kenarında matematik ve geometri çalışma masası',
              },
              {
                id: 'm-1b',
                url: ASSET_LIBRARY_NOTES,
                type: 'image',
                aspect_ratio: '4:5',
                alt_text: 'Biyoloji hücresel solunum zihin haritası notları',
              },
            ],
            subject_tag: 'Matematik',
            category: 'Sınav hazırlığı',
            hashtags: ['AYT', 'Türev', 'Odak'],
            tagged_usernames: [student.username],
            location: 'Ankara, Türkiye',
            allow_comments: true,
            visibility: 'public',
            likes_count: 18,
            liked_by_me: false,
            saved_by_me: false,
            comments_count: 2,
            shares_count: 3,
            reaction_counts: { '👏': 4, '🔥': 3 },
            is_following_author: true,
          },
          {
            id: 'fp-2',
            author_id: 'community-02',
            author_name: 'Kaan Özdemir',
            author_username: 'kaanozdemir',
            created_at: '3 saat önce',
            text: 'Hücresel solunum ve Krebs döngüsü için tek sayfalık görsel zihin haritası çıkardım. Sınav öncesi hızlı tekrar için ideal oldu.',
            media_items: [
              {
                id: 'm-2a',
                url: ASSET_LIBRARY_NOTES,
                type: 'image',
                aspect_ratio: '4:5',
                alt_text: 'Renkli kalemlerle hazırlanmış biyoloji zihin haritası',
              },
            ],
            subject_tag: 'Biyoloji',
            category: 'Bilim',
            hashtags: ['YKS2026', 'ZihinHaritası', 'Kitaplar'],
            allow_comments: true,
            visibility: 'public',
            likes_count: 27,
            liked_by_me: true,
            saved_by_me: false,
            comments_count: 1,
            shares_count: 5,
            reaction_counts: { '💡': 7, '🎯': 2 },
            is_following_author: false,
          },
          {
            id: 'fp-self-1',
            author_id: student.id,
            author_name: student.full_name,
            author_username: student.username,
            created_at: 'Dün',
            text: 'Kütüphane terasında akşam tekrarları. Bugün yalnızca soru çözümü değil, yanlış yaptığım soruların sebebini kategorize etmeye odaklandım.',
            media_items: [
              {
                id: 'm-3a',
                url: ASSET_CAMPUS_COVER,
                type: 'image',
                aspect_ratio: '16:9',
                alt_text: 'Üniversite kütüphanesi terasında çalışma alanı',
              },
            ],
            subject_tag: 'Türkçe',
            category: 'Öğrenci yaşamı',
            hashtags: ['KampüsHedefi', 'Disiplin'],
            allow_comments: true,
            visibility: 'public',
            pinned: true,
            likes_count: 14,
            liked_by_me: false,
            saved_by_me: false,
            comments_count: 0,
            shares_count: 1,
            reaction_counts: { '👏': 5 },
            is_following_author: false,
          },
        ]
  );

  const [comments, setComments] = useState<FrekansComment[]>((): FrekansComment[] =>
    isLiveMode
      ? []
      : [
          {
            id: 'cm-1',
            target_id: 'fp-1',
            author_id: 'community-02',
            author_name: 'Kaan Özdemir',
            author_username: 'kaanozdemir',
            text: 'Hata analiz defteri fikri gerçekten çok işe yarıyor, özellikle işaret hatalarını azaltıyor.',
            created_at: '40 dk önce',
            likes_count: 3,
            liked_by_me: false,
          },
          {
            id: 'cm-2',
            target_id: 'fp-1',
            parent_id: 'cm-1',
            author_id: 'community-01',
            author_name: 'Deniz Arslan',
            author_username: 'denizarslan',
            text: 'Kesinlikle! Her Pazar sadece o defteri tekrar ediyorum.',
            created_at: '25 dk önce',
            likes_count: 2,
            liked_by_me: false,
          },
          {
            id: 'cm-3',
            target_id: 'fp-2',
            author_id: 'community-01',
            author_name: 'Deniz Arslan',
            author_username: 'denizarslan',
            text: 'Şema çok net olmuş, eline sağlık!',
            created_at: '2 saat önce',
            likes_count: 4,
            liked_by_me: false,
          },
        ]
  );

  // Reels
  const [reels, setReels] = useState<FrekansReel[]>((): FrekansReel[] =>
    isLiveMode
      ? []
      : [
          {
            id: 'rl-1',
            author_id: 'community-01',
            author_name: 'Deniz Arslan',
            author_username: 'denizarslan',
            author_verified: true,
            cover_url: ASSET_STUDENT_REEL,
            poster_gradient: 'from-[#111827] via-[#115E59] to-[#0F766E]',
            caption: '45 saniyede Paragraf hızlandırma taktiği: Önce soru kökü, sonra anahtar kavram taraması.',
            subject_tag: 'Türkçe',
            category: 'Sınav hazırlığı',
            hashtags: ['TYT', 'Paragraf', 'ÇalışmaTekniği'],
            duration_label: '0:45',
            likes_count: 42,
            liked_by_me: false,
            saved_by_me: false,
            comments_count: 0,
            shares_count: 4,
          },
          {
            id: 'rl-2',
            author_id: 'community-02',
            author_name: 'Kaan Özdemir',
            author_username: 'kaanozdemir',
            poster_gradient: 'from-[#111827] via-[#0F766E] to-[#0F766E]',
            caption: 'Organik Kimya fonksiyonel gruplar hızlı tekrar kartları.',
            subject_tag: 'Kimya',
            category: 'Bilim',
            hashtags: ['AYTKimya', 'Organik'],
            duration_label: '0:58',
            likes_count: 31,
            liked_by_me: false,
            saved_by_me: true,
            comments_count: 0,
            shares_count: 2,
          },
        ]
  );
  const [activeReelIdx, setActiveReelIdx] = useState(0);

  // Saved Collections (Strictly Private to Current User)
  const [collections, setCollections] = useState<FrekansCollection[]>(() => [
    { id: 'col-fav', name: 'Favoriler', is_private: true, post_ids: [] },
    {
      id: 'col-notes',
      name: 'Ders notları',
      is_private: true,
      post_ids: isLiveMode ? [] : ['fp-2'],
    },
    { id: 'col-motiv', name: 'Motivasyon', is_private: true, post_ids: [] },
    { id: 'col-books', name: 'Kitaplar', is_private: true, post_ids: [] },
  ]);

  // Notifications (Live mode receives real incoming follow notifications from DB)
  const [notifications, setNotifications] = useState<FrekansNotification[]>((): FrekansNotification[] =>
    isLiveMode
      ? []
      : [
          {
            id: 'fn-1',
            type: 'tag',
            actor_id: 'community-01',
            actor_name: 'Deniz Arslan',
            actor_username: 'denizarslan',
            text: 'seni AYT Matematik paylaşımında etiketledi.',
            created_at: '1 saat önce',
            read: false,
            target_post_id: 'fp-1',
          },
          {
            id: 'fn-2',
            type: 'follow_request',
            actor_id: 'community-03',
            actor_name: 'Elif Demirtaş',
            actor_username: 'elifdemirtas',
            text: 'sana takip isteği gönderdi.',
            created_at: '2 saat önce',
            read: false,
            target_username: 'elifdemirtas',
          },
        ]
  );

  // Security, Blocking & Moderation
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [reportedIds, setReportedIds] = useState<string[]>([]);
  const [reports, setReports] = useState<FrekansReport[]>([]);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [reportDraft, setReportDraft] = useState<{
    targetType: FrekansReport['target_type'];
    targetId: string;
    targetLabel: string;
  } | null>(null);

  // Composer & Detail Modals
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<FrekansPost | null>(null);
  const [quotedPost, setQuotedPost] = useState<FrekansPost | null>(null);
  const [composerCommunityId, setComposerCommunityId] = useState<string | null>(null);
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    if (!detailPostId || isDemoSession || !isUuid(student.id)) return;
    let cancelled = false;
    void loadFrekansCommentsForPost(detailPostId).then((res) => {
      if (cancelled) return;
      if (!res.ok && res.error) {
        showToast(res.error);
        return;
      }
      setComments((prev) => {
        const others = prev.filter((c) => c.target_id !== detailPostId);
        const prevMap = new Map(prev.map((c) => [c.id, c]));
        const nextForPost = res.comments.map((c) => {
          const existing = prevMap.get(c.id);
          return existing
            ? { ...c, likes_count: existing.likes_count, liked_by_me: existing.liked_by_me }
            : c;
        });
        return [...others, ...nextForPost];
      });
      const visibleCount = res.comments.filter((c) => !c.hidden_by_owner).length;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === detailPostId
            ? { ...p, comments: res.comments, comments_count: visibleCount }
            : p
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, [detailPostId, isDemoSession, student.id]);

  const pushNotification = (
    n: Omit<FrekansNotification, 'id' | 'created_at' | 'read'>,
    recipientId?: string
  ) => {
    const id = isLiveMode
      ? ensureUuid(`fn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
      : `fn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const full: FrekansNotification = {
      id,
      created_at: 'Az önce',
      read: false,
      ...n,
    };
    if (isLiveMode && recipientId && isUuid(recipientId) && recipientId !== student.id) {
      void persistFrekansNotification(recipientId, full);
      return;
    }
    setNotifications((prev) => [full, ...prev]);
    onEmitNotification?.(full);
  };

  const activeProfileId = profileHistory[profileHistory.length - 1] || student.id;
  const activeProfileUser = usersMap[activeProfileId] || currentUser;

  const openProfile = (userId: string) => {
    setProfileHistory((prev) =>
      prev[prev.length - 1] === userId ? prev : [...prev, userId]
    );
    setSection('profile');
  };

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  // Follow / Unfollow / Request System
  const handleToggleFollow = (targetId: string) => {
    if (targetId === student.id) return;
    if (followInFlightRef.current.has(targetId)) return;
    const target = usersMap[targetId];
    if (!target) return;

    const alreadyFollowing =
      target.followers_ids.includes(student.id) ||
      currentUser.following_ids.includes(targetId);
    const alreadyPending = target.pending_request_ids.includes(student.id);
    const prevUsers = users;

    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === targetId) {
          if (alreadyFollowing) {
            return {
              ...u,
              followers_ids: u.followers_ids.filter((id) => id !== student.id),
            };
          }
          if (alreadyPending) {
            return {
              ...u,
              pending_request_ids: u.pending_request_ids.filter((id) => id !== student.id),
            };
          }
          if (u.is_private) {
            return {
              ...u,
              pending_request_ids: u.pending_request_ids.includes(student.id)
                ? u.pending_request_ids
                : [...u.pending_request_ids, student.id],
            };
          }
          return {
            ...u,
            followers_ids: u.followers_ids.includes(student.id)
              ? u.followers_ids
              : [...u.followers_ids, student.id],
          };
        }
        if (u.id === student.id) {
          if (alreadyFollowing) {
            return {
              ...u,
              following_ids: u.following_ids.filter((id) => id !== targetId),
            };
          }
          if (!target.is_private && !alreadyPending) {
            return {
              ...u,
              following_ids: u.following_ids.includes(targetId)
                ? u.following_ids
                : [...u.following_ids, targetId],
            };
          }
        }
        return u;
      })
    );

    setPosts((prev) =>
      prev.map((p) =>
        p.author_id === targetId
          ? {
              ...p,
              is_following_author: alreadyFollowing
                ? false
                : !target.is_private && !alreadyPending
                ? true
                : p.is_following_author,
            }
          : p
      )
    );

    if (alreadyFollowing) {
      showToast(`@${target.username} takipten çıkarıldı.`);
    } else if (alreadyPending) {
      showToast(`@${target.username} takip isteği geri çekildi.`);
    } else if (target.is_private) {
      showToast(`@${target.username} gizli hesabına takip isteği gönderildi.`);
    } else {
      showToast(`@${target.username} takip edildi.`);
    }

    if (!isDemoSession && isUuid(student.id) && isUuid(targetId)) {
      const nextFollowStatus =
        alreadyFollowing || alreadyPending
          ? 'remove'
          : target.is_private
          ? 'pending'
          : 'accepted';
      followInFlightRef.current.add(targetId);
      void persistFrekansFollow(student.id, targetId, nextFollowStatus).then((res) => {
        followInFlightRef.current.delete(targetId);
        if (!res.ok) {
          setUsers(prevUsers);
          showToast(res.error || 'Takip işlemi veritabanına kaydedilemedi.');
        } else {
          void refreshFrekansData();
        }
      });
    }
  };

  const handleAcceptFollowRequest = (requesterId: string) => {
    const requester = usersMap[requesterId];
    const prevUsers = users;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === student.id) {
          return {
            ...u,
            pending_request_ids: u.pending_request_ids.filter((id) => id !== requesterId),
            followers_ids: u.followers_ids.includes(requesterId)
              ? u.followers_ids
              : [...u.followers_ids, requesterId],
          };
        }
        if (u.id === requesterId) {
          return {
            ...u,
            following_ids: u.following_ids.includes(student.id)
              ? u.following_ids
              : [...u.following_ids, student.id],
          };
        }
        return u;
      })
    );
    if (requester) {
      pushNotification({
        type: 'follow_accept',
        actor_id: requester.id,
        actor_name: requester.full_name,
        actor_username: requester.username,
        text: 'takip isteğini onayladın.',
        target_username: requester.username,
      });
      showToast(`@${requester.username} artık takipçin.`);
    }
    if (!isDemoSession && isUuid(student.id) && isUuid(requesterId)) {
      void persistFrekansFollow(requesterId, student.id, 'accepted').then((res) => {
        if (!res.ok) {
          setUsers(prevUsers);
          showToast(res.error || 'Takip isteği onayı kaydedilemedi.');
        }
      });
    }
  };

  const handleRejectFollowRequest = (requesterId: string) => {
    const prevUsers = users;
    setUsers((prev) =>
      prev.map((u) =>
        u.id === student.id
          ? {
              ...u,
              pending_request_ids: u.pending_request_ids.filter((id) => id !== requesterId),
            }
          : u
      )
    );
    if (!isDemoSession && isUuid(student.id) && isUuid(requesterId)) {
      void persistFrekansFollow(requesterId, student.id, 'remove').then((res) => {
        if (!res.ok) {
          setUsers(prevUsers);
          showToast(res.error || 'Takip isteği reddedilemedi.');
        }
      });
    }
    showToast('Takip isteği reddedildi.');
  };

  // Visibility + Custom Feed + Topic Filter for Feed Posts
  const activeCustomFeed = customFeeds.find((f) => f.id === activeFeedId) || null;
  const visibleFeedPosts = useMemo(() => {
    const filtered = posts.filter((p) => {
      if (p.archived) return false;
      if (blockedIds.includes(p.author_id)) return false;
      const author = usersMap[p.author_id];
      const isFollowingAuthor = currentUser.following_ids.includes(p.author_id);
      if (p.author_id !== student.id) {
        if (author?.is_private && !isFollowingAuthor) return false;
        if (p.visibility === 'followers' && !isFollowingAuthor) return false;
      }
      if (topicFilter && p.subject_tag.toLowerCase() !== topicFilter.toLowerCase()) {
        return false;
      }
      if (activeFeedId === 'following') {
        return isFollowingAuthor || p.author_id === student.id;
      }
      if (activeCustomFeed) {
        const subjectMatch =
          activeCustomFeed.subjects.length === 0 ||
          activeCustomFeed.subjects.some(
            (s) => s.toLowerCase() === p.subject_tag.toLowerCase()
          );
        const tagMatch =
          activeCustomFeed.hashtags.length === 0 ||
          activeCustomFeed.hashtags.some((h) =>
            p.hashtags.some((ph) => ph.toLowerCase() === h.toLowerCase())
          );
        const commMatch =
          activeCustomFeed.community_ids.length === 0 ||
          (p.community_id ? activeCustomFeed.community_ids.includes(p.community_id) : false);
        return subjectMatch && tagMatch && commMatch;
      }
      return true;
    });
    return filtered;
  }, [
    posts,
    blockedIds,
    usersMap,
    currentUser.following_ids,
    student.id,
    activeFeedId,
    activeCustomFeed,
    topicFilter,
  ]);

  const handleToggleLikePost = (postId: string) => {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;
    const prevLiked = target.liked_by_me;
    const prevLikesCount = target.likes_count;
    const nextLiked = !prevLiked;
    const nextLikesCount = Math.max(0, prevLikesCount + (nextLiked ? 1 : -1));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              liked_by_me: nextLiked,
              likes_count: nextLikesCount,
            }
          : p
      )
    );
    if (!isDemoSession && isUuid(student.id)) {
      void persistFrekansReaction(postId, student.id, 'like', nextLiked).then((res) => {
        if (!res.ok) {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? {
                    ...p,
                    liked_by_me: prevLiked,
                    likes_count: prevLikesCount,
                  }
                : p
            )
          );
          showToast(res.error || 'Beğeni kaydedilemedi.');
        }
      });
    }
    if (!isLiveMode && nextLiked && target.author_id !== student.id) {
      pushNotification({
        type: 'like',
        actor_id: student.id,
        actor_name: student.full_name,
        actor_username: student.username,
        text: `@${target.author_username} paylaşımını beğendin.`,
        target_post_id: postId,
      });
    }
  };

  const handleEmojiReact = (postId: string, emoji: string) => {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;
    const prevReaction = target.my_reaction;
    const prevReactionCounts = { ...target.reaction_counts };
    const removing = prevReaction === emoji;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const counts = { ...p.reaction_counts };
        if (p.my_reaction === emoji) {
          counts[emoji] = Math.max(0, (counts[emoji] || 1) - 1);
          return { ...p, my_reaction: undefined, reaction_counts: counts };
        }
        if (p.my_reaction) {
          counts[p.my_reaction] = Math.max(0, (counts[p.my_reaction] || 1) - 1);
        }
        counts[emoji] = (counts[emoji] || 0) + 1;
        return { ...p, my_reaction: emoji, reaction_counts: counts };
      })
    );
    if (!isDemoSession && isUuid(student.id)) {
      void persistFrekansReaction(postId, student.id, 'emoji', !removing, emoji).then((res) => {
        if (!res.ok) {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? {
                    ...p,
                    my_reaction: prevReaction,
                    reaction_counts: prevReactionCounts,
                  }
                : p
            )
          );
          showToast(res.error || 'Tepki kaydedilemedi.');
        }
      });
    }
  };

  const handleToggleSaveToCollection = (postId: string, collectionId?: string) => {
    const targetColId = collectionId || 'col-fav';
    const col = collections.find((c) => c.id === targetColId);
    const alreadyInCol = col?.post_ids.includes(postId) ?? false;
    const targetPost = posts.find((p) => p.id === postId);
    const prevSaved = Boolean(targetPost?.saved_by_me);
    const nextSaved = collectionId ? true : !prevSaved;
    const prevCollections = collections;
    const prevPosts = posts;

    setCollections((prev) =>
      prev.map((c) => {
        if (c.id !== targetColId) return c;
        return {
          ...c,
          post_ids: alreadyInCol
            ? c.post_ids.filter((id) => id !== postId)
            : [...c.post_ids, postId],
        };
      })
    );

    if (!collectionId) {
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, saved_by_me: nextSaved } : p))
      );
    } else {
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, saved_by_me: true } : p))
      );
    }

    if (!isDemoSession && isUuid(student.id) && nextSaved !== prevSaved) {
      void persistFrekansReaction(postId, student.id, 'save', nextSaved).then((res) => {
        if (!res.ok) {
          setCollections(prevCollections);
          setPosts(prevPosts);
          showToast(res.error || 'Kaydetme durumu veritabanına kaydedilemedi.');
        }
      });
    }

    showToast(
      alreadyInCol
        ? `Gönderi "${col?.name}" koleksiyonundan çıkarıldı.`
        : `Gönderi "${col?.name || 'Favoriler'}" koleksiyonuna kaydedildi.`
    );
  };

  const handleSharePost = async (post: FrekansPost) => {
    const internalUrl = `https://mahfaza.co/frekans/p/${post.id}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(internalUrl);
      }
    } catch {
      // Clipboard blocked in sandboxed iframe — still confirm internal share action
    }
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, shares_count: (p.shares_count || 0) + 1 } : p
      )
    );
    showToast(`Bağlantı kopyalandı: frekans.co/p/${post.id}`);
  };

  const handleRepostPost = (post: FrekansPost) => {
    const nextReposted = !post.reposted_by_me;
    const prevPosts = posts;
    const nextCount = Math.max(0, (post.reposts_count || 0) + (nextReposted ? 1 : -1));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, reposted_by_me: nextReposted, reposts_count: nextCount }
          : p
      )
    );
    showToast(nextReposted ? 'Gönderi yeniden paylaşıldı (Repost).' : 'Repost geri alındı.');

    if (isLiveMode) {
      void persistFrekansReaction(post.id, student.id, 'repost', nextReposted).then((res) => {
        if (!res.ok) {
          setPosts(prevPosts);
          showToast(res.error || 'Repost veritabanına kaydedilemedi.');
          return;
        }
        if (nextReposted && post.author_id !== student.id) {
          pushNotification(
            {
              type: 'repost',
              actor_id: student.id,
              actor_name: student.full_name,
              actor_username: student.username,
              actor_avatar: student.avatar_url,
              text: 'gönderini yeniden paylaştı.',
              target_post_id: post.id,
            },
            post.author_id
          );
        }
      });
    }
  };

  const handleOpenQuoteComposer = (post: FrekansPost) => {
    if (post.allow_quote === false) {
      showToast('Yazar bu gönderinin alıntılanmasına izin vermiyor.');
      return;
    }
    setEditingPost(null);
    setQuotedPost(post);
    setComposerCommunityId(post.community_id || null);
    setComposerOpen(true);
  };

  const handleToggleJoinCommunity = (communityId: string) => {
    const target = communities.find((c) => c.id === communityId);
    if (!target) return;
    const nextJoin = !target.is_member;
    const prevCommunities = communities;
    setCommunities((prev) =>
      prev.map((c) =>
        c.id === communityId
          ? {
              ...c,
              is_member: nextJoin,
              members_count: Math.max(0, c.members_count + (nextJoin ? 1 : -1)),
            }
          : c
      )
    );
    showToast(nextJoin ? `${target.name} topluluğuna katıldın.` : `${target.name} topluluğundan ayrıldın.`);
    if (isLiveMode) {
      void toggleFrekansCommunityMembership(communityId, student.id, nextJoin).then((res) => {
        if (!res.ok) {
          setCommunities(prevCommunities);
          showToast(res.error || 'Topluluk üyeliği güncellenemedi.');
        }
      });
    }
  };

  const handleSaveCustomFeed = async () => {
    const trimmed = newFeedName.trim();
    if (!trimmed) {
      showToast('Lütfen özel akış için bir ad girin.');
      return;
    }
    const hashtags = newFeedHashtags
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean);
    const feedItem: FrekansCustomFeed = {
      id: isLiveMode ? ensureUuid(`cf-${Date.now()}`) : `cf-${Date.now()}`,
      owner_id: student.id,
      name: trimmed,
      subjects: newFeedSubjects,
      hashtags,
      community_ids: newFeedCommunities,
      pinned: true,
    };
    if (isLiveMode) {
      const res = await persistFrekansCustomFeed(feedItem);
      if (!res.ok) {
        showToast(res.error || 'Özel akış kaydedilemedi.');
        return;
      }
      setCustomFeeds((prev) => [...prev, res.data || feedItem]);
    } else {
      setCustomFeeds((prev) => [...prev, feedItem]);
    }
    setActiveFeedId(feedItem.id);
    setNewFeedName('');
    setNewFeedSubjects([]);
    setNewFeedHashtags('');
    setNewFeedCommunities([]);
    setManageFeedsOpen(false);
    showToast(`"${feedItem.name}" özel akışı oluşturuldu.`);
  };

  const handleDeleteCustomFeed = async (feedId: string) => {
    const prevFeeds = customFeeds;
    setCustomFeeds((prev) => prev.filter((f) => f.id !== feedId));
    if (activeFeedId === feedId) setActiveFeedId('all');
    if (isLiveMode) {
      const res = await deleteFrekansCustomFeed(feedId, student.id);
      if (!res.ok) {
        setCustomFeeds(prevFeeds);
        showToast(res.error || 'Özel akış silinemedi.');
        return;
      }
    }
    showToast('Özel akış kaldırıldı.');
  };

  const handlePublishPost = async (
    draft: {
      text: string;
      subject_tag: string;
      category: FrekansExploreCategory;
      hashtags: string[];
      tagged_usernames: string[];
      location: string;
      allow_comments: boolean;
      reply_permission: FrekansReplyPermission;
      allow_quote: boolean;
      quoted_post_id?: string;
      community_id?: string;
      community_name?: string;
      visibility: 'public' | 'followers';
      media_items: FrekansMediaItem[];
      academic_share?: FrekansPost['academic_share'];
    },
    newlyUploadedUrls?: string[]
  ): Promise<PersistResult> => {
    if (editingPost) {
      if (editingPost.author_id !== student.id) {
        return { ok: false, stage: 'auth', error: 'Yalnızca kendi gönderinizi düzenleyebilirsiniz.' };
      }
      const updatedPost: FrekansPost = {
        ...editingPost,
        text: draft.text,
        subject_tag: draft.subject_tag,
        category: draft.category,
        hashtags: draft.hashtags,
        tagged_usernames: draft.tagged_usernames,
        location: draft.location || undefined,
        allow_comments: draft.allow_comments,
        reply_permission: draft.reply_permission,
        allow_quote: draft.allow_quote,
        community_id: draft.community_id,
        community_name: draft.community_name,
        visibility: draft.visibility,
        media_items: draft.media_items,
        media_url: draft.media_items[0]?.url,
        media_type: draft.media_items[0]?.type,
        updated_at: 'Az önce',
      };
      if (isLiveMode) {
        const hasMedia = draft.media_items.length > 0 || Boolean(updatedPost.media_url);
        const tx = hasMedia
          ? await runMediaPersistTransaction({
              isLiveMode: true,
              newlyUploadedUrls: newlyUploadedUrls || [],
              mediaUrlsToVerify: [
                updatedPost.media_url,
                ...(updatedPost.media_items || []).map((m) => m.url),
              ],
              sourceLabel: 'Frekans Gönderi Medyası',
              persist: () => updateFrekansPost(updatedPost),
            })
          : await updateFrekansPost(updatedPost);
        if (!tx.ok) {
          setPendingCleanupsCount(getPendingStorageCleanups().length);
          showToast(tx.error || 'Gönderi güncellenemedi.');
          return tx;
        }
        setPosts((prev) => prev.map((p) => (p.id === editingPost.id ? updatedPost : p)));
        void refreshFrekansData();
        setEditingPost(null);
        setQuotedPost(null);
        setComposerCommunityId(null);
        setComposerOpen(false);
        showToast('Gönderin kalıcı olarak güncellendi.');
        return { ok: true };
      }
      setPosts((prev) => prev.map((p) => (p.id === editingPost.id ? updatedPost : p)));
      setEditingPost(null);
      setQuotedPost(null);
      setComposerCommunityId(null);
      setComposerOpen(false);
      showToast('Gönderin güncellendi.');
      return { ok: true };
    }

    const nowIso = new Date().toISOString();
    const rawId = `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPost: FrekansPost = {
      id: isLiveMode ? ensureUuid(rawId) : `fp-${Date.now()}`,
      author_id: student.id,
      author_name: student.full_name,
      author_username: student.username,
      author_avatar: student.avatar_url,
      author_verified: student.verified,
      created_at: 'Az önce',
      created_at_iso: nowIso,
      text: draft.text,
      media_items: draft.media_items,
      media_url: draft.media_items[0]?.url,
      media_type: draft.media_items[0]?.type,
      subject_tag: draft.subject_tag,
      category: draft.category,
      hashtags: draft.hashtags,
      tagged_usernames: draft.tagged_usernames,
      location: draft.location || undefined,
      allow_comments: draft.allow_comments,
      reply_permission: draft.reply_permission,
      allow_quote: draft.allow_quote,
      quoted_post_id: draft.quoted_post_id,
      quoted_post: quotedPost || undefined,
      community_id: draft.community_id,
      community_name: draft.community_name,
      visibility: draft.visibility,
      academic_share: draft.academic_share,
      likes_count: 0,
      liked_by_me: false,
      saved_by_me: false,
      comments_count: 0,
      shares_count: 0,
      reposts_count: 0,
      reposted_by_me: false,
      reaction_counts: {},
      is_following_author: false,
    };

    if (isLiveMode) {
      const uploadedList = newlyUploadedUrls || [];
      const hasMedia = draft.media_items.length > 0 || uploadedList.length > 0;
      const tx = hasMedia
        ? await runMediaPersistTransaction({
            isLiveMode: true,
            newlyUploadedUrls: uploadedList,
            mediaUrlsToVerify: [newPost.media_url, ...(newPost.media_items || []).map((m) => m.url)],
            sourceLabel: 'Frekans Gönderi Medyası',
            persist: () => persistFrekansPost(newPost),
          })
        : await persistFrekansPost(newPost);
      if (!tx.ok) {
        setPendingCleanupsCount(getPendingStorageCleanups().length);
        showToast(tx.error || 'Gönderi veritabanına kaydedilemedi.');
        return tx;
      }
      setPosts((prev) => [newPost, ...prev]);
      if (quotedPost && quotedPost.author_id !== student.id) {
        pushNotification(
          {
            type: 'quote',
            actor_id: student.id,
            actor_name: student.full_name,
            actor_username: student.username,
            actor_avatar: student.avatar_url,
            text: 'gönderini alıntılayarak paylaştı.',
            target_post_id: newPost.id,
          },
          quotedPost.author_id
        );
      }
      void refreshFrekansData();
      setComposerOpen(false);
      setQuotedPost(null);
      setComposerCommunityId(null);
      if (section !== 'communities') setSection('feed');
      showToast('Gönderin Frekans akışında paylaşıldı.');
      return { ok: true };
    }

    setPosts((prev) => [newPost, ...prev]);
    setComposerOpen(false);
    setQuotedPost(null);
    setComposerCommunityId(null);
    if (section !== 'communities') setSection('feed');
    showToast('Gönderin Frekans akışında paylaşıldı.');
    return { ok: true };
  };

  const handleLoadMoreFeedPosts = async () => {
    if (loadingMorePosts) return;
    const nextPageSize = feedPageSize + 6;
    setFeedPageSize(nextPageSize);

    if (
      !isDemoSession &&
      isUuid(student.id) &&
      hasMoreServerPosts &&
      nextPageSize >= visibleFeedPosts.length
    ) {
      const postsWithCursor = posts.filter((p) => Boolean(p.created_at_iso));
      const oldestCursor = postsWithCursor[postsWithCursor.length - 1]?.created_at_iso;
      if (!oldestCursor) {
        setHasMoreServerPosts(false);
        return;
      }
      setLoadingMorePosts(true);
      const res = await loadMoreFrekansPosts(student.id, oldestCursor, 15);
      setLoadingMorePosts(false);
      if (!res.ok) {
        showToast(res.error || 'Daha fazla gönderi yüklenemedi.');
        return;
      }
      if (res.posts && res.posts.length > 0) {
        setPosts((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = res.posts!.filter((p) => !existingIds.has(p.id));
          return [...prev, ...uniqueNew];
        });
      }
      if (res.comments && res.comments.length > 0) {
        const loadedIds = new Set((res.posts || []).map((p) => p.id));
        setComments((prev) => {
          const preserved = prev.filter((c) => !loadedIds.has(c.target_id));
          return [...preserved, ...res.comments!];
        });
      }
      setHasMoreServerPosts(Boolean(res.hasMorePosts));
    }
  };

  const handleConfirmDeletePost = async () => {
    if (!confirmDeletePost || deletingPostId) return;
    const target = confirmDeletePost;

    if (isDemoSession || !isUuid(student.id)) {
      setPosts((prev) => prev.filter((p) => p.id !== target.id));
      if (detailPostId === target.id) setDetailPostId(null);
      setConfirmDeletePost(null);
      showToast('Gönderin silindi.');
      return;
    }

    setDeletingPostId(target.id);
    const mediaUrls = [
      target.media_url,
      ...(target.media_items || []).map((m) => m.url),
    ];
    const res = await deleteFrekansPostSafely(target.id, student.id, mediaUrls);
    setDeletingPostId(null);
    setConfirmDeletePost(null);

    if (!res.ok) {
      showToast(res.error || 'Gönderi silinemedi.');
      return;
    }

    setPosts((prev) => prev.filter((p) => p.id !== target.id));
    if (detailPostId === target.id) setDetailPostId(null);
    setPendingCleanupsCount(getPendingStorageCleanups().length);
    showToast(res.warning || 'Gönderin ve ilişkili medyası kalıcı olarak silindi.');
  };

  // Persistent Comment Actions (frekans_comments)
  const handleAddComment = (targetId: string, text: string, parentId?: string) => {
    const trimmedText = text.trim();
    if (!trimmedText) return;
    const nowIso = new Date().toISOString();
    const isPostTarget = posts.some((p) => p.id === targetId);
    const isReelTarget = !isPostTarget && reels.some((r) => r.id === targetId);
    const commentId =
      isLiveMode && (isPostTarget || isReelTarget)
        ? ensureUuid(`cm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`)
        : `cm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const newComment: FrekansComment = {
      id: commentId,
      target_id: targetId,
      parent_id: parentId,
      author_id: student.id,
      author_name: student.full_name,
      author_username: student.username,
      author_avatar: student.avatar_url,
      text: trimmedText,
      created_at: 'Az önce',
      created_at_iso: nowIso,
      likes_count: 0,
      liked_by_me: false,
    };

    const prevComments = comments;
    const prevPosts = posts;
    const prevReels = reels;

    setComments((prev) => [...prev, newComment]);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === targetId
          ? {
              ...p,
              comments: [...(p.comments || []), newComment],
              comments_count: (p.comments_count || 0) + 1,
            }
          : p
      )
    );
    setReels((prev) =>
      prev.map((r) =>
        r.id === targetId ? { ...r, comments_count: (r.comments_count || 0) + 1 } : r
      )
    );

    if (isLiveMode && isPostTarget) {
      void persistFrekansComment(newComment).then((res) => {
        if (!res.ok) {
          setComments(prevComments);
          setPosts(prevPosts);
          setReels(prevReels);
          showToast(res.error || 'Yorum veritabanına kaydedilemedi.');
        } else if (res.data) {
          setComments((prev) =>
            prev.map((c) => (c.id === newComment.id ? { ...c, ...res.data } : c))
          );
        }
      });
    } else if (isLiveMode && isReelTarget) {
      void persistFrekansReelComment(newComment).then((res) => {
        if (!res.ok) {
          setComments(prevComments);
          setPosts(prevPosts);
          setReels(prevReels);
          showToast(res.error || 'Reels yorumu veritabanına kaydedilemedi.');
        } else if (res.data) {
          setComments((prev) =>
            prev.map((c) => (c.id === newComment.id ? { ...c, ...res.data } : c))
          );
        }
      });
    } else if (!isLiveMode) {
      pushNotification({
        type: parentId ? 'reply' : 'comment',
        actor_id: student.id,
        actor_name: student.full_name,
        actor_username: student.username,
        text: parentId ? 'bir yoruma yanıt verdi.' : 'bir gönderiye yorum yaptı.',
        target_post_id: targetId,
      });
    }
  };

  const handleEditComment = (commentId: string, newText: string) => {
    const trimmed = newText.trim();
    if (!trimmed) return;
    const target = comments.find((c) => c.id === commentId);
    if (!target || target.author_id !== student.id) return;

    const prevComments = comments;
    const prevPosts = posts;

    setComments((prev) =>
      prev.map((c) =>
        c.id === commentId && c.author_id === student.id
          ? { ...c, text: trimmed, edited: true }
          : c
      )
    );
    setPosts((prev) =>
      prev.map((p) =>
        p.id === target.target_id
          ? {
              ...p,
              comments: (p.comments || []).map((c) =>
                c.id === commentId ? { ...c, text: trimmed, edited: true } : c
              ),
            }
          : p
      )
    );

    if (!isDemoSession && isUuid(student.id) && posts.some((p) => p.id === target.target_id)) {
      void updateFrekansComment(commentId, student.id, trimmed).then((res) => {
        if (!res.ok) {
          setComments(prevComments);
          setPosts(prevPosts);
          showToast(res.error || 'Yorum güncellenemedi.');
        }
      });
    }
  };

  const handleDeleteComment = (commentId: string) => {
    const target = comments.find((c) => c.id === commentId);
    if (!target || target.author_id !== student.id) return;

    const prevComments = comments;
    const prevPosts = posts;

    const remaining = comments.filter((c) => c.id !== commentId && c.parent_id !== commentId);
    const remainingForPost = remaining.filter((c) => c.target_id === target.target_id);
    const visibleCount = remainingForPost.filter((c) => !c.hidden_by_owner).length;

    setComments(remaining);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === target.target_id
          ? { ...p, comments: remainingForPost, comments_count: visibleCount }
          : p
      )
    );

    if (!isDemoSession && isUuid(student.id) && posts.some((p) => p.id === target.target_id)) {
      void deleteFrekansComment(commentId, student.id).then((res) => {
        if (!res.ok) {
          setComments(prevComments);
          setPosts(prevPosts);
          showToast(res.error || 'Yorum silinemedi.');
        }
      });
    }
  };

  const handleToggleHideComment = (commentId: string) => {
    const target = comments.find((c) => c.id === commentId);
    if (!target) return;
    const nextHidden = !target.hidden_by_owner;

    const prevComments = comments;
    const prevPosts = posts;

    const nextComments = comments.map((c) =>
      c.id === commentId ? { ...c, hidden_by_owner: nextHidden } : c
    );
    const forPost = nextComments.filter((c) => c.target_id === target.target_id);
    const visibleCount = forPost.filter((c) => !c.hidden_by_owner).length;

    setComments(nextComments);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === target.target_id
          ? { ...p, comments: forPost, comments_count: visibleCount }
          : p
      )
    );

    if (!isDemoSession && isUuid(student.id) && posts.some((p) => p.id === target.target_id)) {
      void updateFrekansCommentHidden(commentId, nextHidden).then((res) => {
        if (!res.ok) {
          setComments(prevComments);
          setPosts(prevPosts);
          showToast(res.error || 'Yorum görünürlüğü güncellenemedi.');
        }
      });
    }
  };

  const handleToggleLikeComment = (commentId: string) => {
    setComments((prev) =>
      prev.map((c) =>
        c.id === commentId
          ? {
              ...c,
              liked_by_me: !c.liked_by_me,
              likes_count: Math.max(0, c.likes_count + (c.liked_by_me ? -1 : 1)),
            }
          : c
      )
    );
  };

  const handleBlockUser = (userId: string, name: string) => {
    if (userId === student.id) return;
    setBlockedIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
    setUsers((prev) =>
      prev.map((u) => ({
        ...u,
        followers_ids: u.followers_ids.filter((id) => id !== userId && id !== student.id),
        following_ids: u.following_ids.filter((id) => id !== userId && id !== student.id),
      }))
    );
    if (activeProfileId === userId) {
      setProfileHistory([student.id]);
      setSection('feed');
    }
    showToast(`${name} engellendi.`);
  };

  const handleSubmitReport = (reason: string) => {
    if (!reportDraft) return;
    const newRep: FrekansReport = {
      id: `rep-${Date.now()}`,
      target_type: reportDraft.targetType,
      target_id: reportDraft.targetId,
      target_label: reportDraft.targetLabel,
      reporter_id: student.id,
      reporter_name: student.full_name,
      reason,
      status: 'İnceleniyor',
      created_at: 'Az önce',
    };
    setReports((prev) => [newRep, ...prev]);
    setReportedIds((prev) => [...prev, reportDraft.targetId]);
    setReportDraft(null);
    showToast('Bildirimin moderasyon ekibine iletildi.');
  };

  const handleResolveReport = (reportId: string, status: 'İçerik Gizlendi' | 'Reddedildi') => {
    if (activeRole !== 'coach') return;
    const rep = reports.find((r) => r.id === reportId);
    setReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status } : r))
    );
    if (rep && status === 'İçerik Gizlendi' && rep.target_type === 'post') {
      setPosts((prev) =>
        prev.map((p) => (p.id === rep.target_id ? { ...p, archived: true } : p))
      );
    }
    showToast(`Moderasyon kararı kaydedildi: ${status}`);
  };

  const detailPost = detailPostId ? posts.find((p) => p.id === detailPostId) || null : null;

  // Trending Hashtags computed strictly from active posts & reels
  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) =>
      p.hashtags.forEach((h) => counts.set(h, (counts.get(h) || 0) + 1))
    );
    reels.forEach((r) =>
      r.hashtags.forEach((h) => counts.set(h, (counts.get(h) || 0) + 1))
    );
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [posts, reels]);

  const suggestedProfiles = users.filter(
    (u) => u.id !== student.id && !blockedIds.includes(u.id)
  );

  return (
    <div className="max-w-6xl mx-auto pb-20 md:pb-6 space-y-5 w-full overflow-x-hidden">
      {/* Transparent DB / Storage Readiness Notice */}
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-[#B45309]">
          <Database className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Frekans Sosyal Ağ Oturumu:</span> Çok kullanıcılı kalıcı sosyal ağ tabloları (<code className="font-mono bg-[#F3F4F6] px-1 rounded">frekans_posts</code>, <code className="font-mono bg-[#F3F4F6] px-1 rounded">frekans_comments</code>, <code className="font-mono bg-[#F3F4F6] px-1 rounded">frekans_stories</code>, <code className="font-mono bg-[#F3F4F6] px-1 rounded">frekans_reactions</code>, <code className="font-mono bg-[#F3F4F6] px-1 rounded">frekans_follows</code>) ve Storage kovaları (<code className="font-mono bg-[#F3F4F6] px-1 rounded">frekans-media</code>) henüz Supabase projesinde oluşturulmadığından içerikler aktif oturumda çalışır.
          </div>
        </div>
      )}

      {/* Pending Storage Cleanup Retry Banner */}
      {pendingCleanupsCount > 0 && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[#D97706]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>{pendingCleanupsCount}</strong> silinmiş medya dosyası Storage temizleme kuyruğunda bekliyor.
            </span>
          </div>
          <button
            type="button"
            disabled={retryingCleanups}
            onClick={async () => {
              setRetryingCleanups(true);
              const res = await retryPendingStorageCleanups();
              setRetryingCleanups(false);
              setPendingCleanupsCount(res.remainingCount);
              if (res.remainingCount === 0) {
                showToast('Bekleyen depolama temizliği tamamlandı.');
              } else {
                showToast(`${res.resolvedCount} dosya temizlendi, ${res.remainingCount} dosya bekliyor.`);
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-white border border-[#FDE68A] hover:bg-[#FEF3C7] text-[#B45309] font-semibold flex items-center gap-1.5 self-start sm:self-auto shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retryingCleanups ? 'animate-spin' : ''}`} />
            {retryingCleanups ? 'Temizleniyor...' : 'Tekrar Dene'}
          </button>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="bg-[#111827] text-white px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between gap-2 shadow-lg">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Frekans Brand Header + Internal Desktop Nav */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setSection('feed')}
            className="text-left"
          >
            <FrekansLogo />
          </button>

          {/* Desktop 6-section Sub-Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-[#F9FAFB] p-1 rounded-xl">
            {(
              [
                { id: 'feed', label: 'Ana Akış', icon: Home },
                { id: 'communities', label: 'Topluluklar', icon: Users },
                { id: 'explore', label: 'Keşfet', icon: Compass },
                { id: 'reels', label: 'Reels', icon: Film },
                { id: 'notifications', label: 'Bildirimler', icon: Bell, badge: unreadNotifications },
                { id: 'profile', label: 'Profilim', icon: UserIcon },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'profile') setProfileHistory([student.id]);
                    setSection(item.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition ${
                    active
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#6B7280] hover:text-[#111827] hover:bg-white/80'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {'badge' in item && item.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection('notifications')}
            aria-label="Bildirimler"
            className="relative md:hidden min-w-[40px] min-h-[40px] rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-center text-[#111827]"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#0F766E] text-white text-[10px] font-bold tabular-nums">
                {unreadNotifications}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="px-3 py-2 min-h-[40px] rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#111827] flex items-center gap-1.5"
          >
            <Shield className="w-3.5 h-3.5 text-[#0F766E]" />
            <span className="hidden sm:inline">Gizlilik</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setQuotedPost(null);
              setComposerCommunityId(
                section === 'communities' && selectedCommunityId ? selectedCommunityId : null
              );
              setComposerOpen(true);
            }}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <PlusSquare className="w-4 h-4" />
            <span>Gönderi Oluştur</span>
          </button>

          <button
            type="button"
            onClick={() => openProfile(student.id)}
            aria-label="Frekans Profilim"
            className="rounded-xl hover:opacity-90 transition"
          >
            <UserAvatar
              src={currentUser.avatar_url}
              name={currentUser.full_name}
              size="sm"
              ringClassName="border-2 border-[#0F766E]"
            />
          </button>
        </div>
      </div>

      {/* Section Router */}
      {section === 'feed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Center Column: Stories + Feed */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            <FrekansStoriesSection
              stories={stories}
              currentUserId={student.id}
              currentUserName={student.full_name}
              currentUserUsername={student.username}
              currentUserAvatar={currentUser.avatar_url}
              allUsers={users}
              followingIds={currentUser.following_ids}
              blockedIds={blockedIds}
              isLiveMode={isLiveMode}
              storiesError={storiesError}
              onRetryStories={() => void refreshFrekansData()}
              onExpiredStoryClick={() => showToast('Bu hikâyenin görüntüleme süresi dolmuş.')}
              onOpenProfile={openProfile}
              onAddStory={async (st, newlyUploadedUrl): Promise<PersistResult> => {
                const storyToSave: FrekansStory = isLiveMode
                  ? { ...st, id: ensureUuid(st.id) }
                  : st;
                if (isLiveMode) {
                  // Metin hikâyesi Storage boru hattından tamamen izole edilir (storage upload/cleanup/rollback YOK).
                  if (storyToSave.story_type === 'text') {
                    const res = await persistFrekansStory(storyToSave);
                    if (!res.ok) {
                      showToast(res.error || 'Metin hikâyesi veritabanına kaydedilemedi.');
                      return { ok: false, stage: res.stage || 'database', error: res.error };
                    }
                    setStories((prev) => [storyToSave, ...prev]);
                    void refreshFrekansData();
                    showToast('Metin hikâyen 24 saatliğine yayınlandı.');
                    return { ok: true };
                  }

                  const tx = await runMediaPersistTransaction({
                    isLiveMode: true,
                    newlyUploadedUrls: newlyUploadedUrl ? [newlyUploadedUrl] : [],
                    mediaUrlsToVerify: storyToSave.media_url ? [storyToSave.media_url] : [],
                    sourceLabel: 'Frekans Hikâye Medyası',
                    persist: () => persistFrekansStory(storyToSave),
                  });
                  if (!tx.ok) {
                    setPendingCleanupsCount(getPendingStorageCleanups().length);
                    showToast(tx.error || 'Hikâye veritabanına kaydedilemedi.');
                    return { ok: false, stage: tx.stage, error: tx.error };
                  }
                  setStories((prev) => [storyToSave, ...prev]);
                  void refreshFrekansData();
                  showToast('Hikâyen 24 saatliğine yayınlandı.');
                  return { ok: true };
                }
                setStories((prev) => [storyToSave, ...prev]);
                showToast('Hikâyen 24 saatliğine yayınlandı.');
                return { ok: true };
              }}
              onDeleteStory={async (story) => {
                if (isDemoSession || !isUuid(student.id)) {
                  setStories((prev) => prev.filter((s) => s.id !== story.id));
                  showToast('Hikâye silindi.');
                  return true;
                }
                const res = await deleteFrekansStorySafely(story.id, student.id, story.media_url);
                if (!res.ok) {
                  showToast(res.error || 'Hikâye silinemedi.');
                  return false;
                }
                setStories((prev) => prev.filter((s) => s.id !== story.id));
                setPendingCleanupsCount(getPendingStorageCleanups().length);
                showToast(res.warning || 'Hikâye kalıcı olarak silindi.');
                return true;
              }}
              onMarkStoryViewed={(storyId) => {
                setStories((prev) =>
                  prev.map((s) => {
                    if (s.id !== storyId) return s;
                    const alreadyViewer = s.viewers?.some((v) => v.id === student.id);
                    const nextViewers =
                      s.author_id === student.id || alreadyViewer
                        ? s.viewers
                        : [
                            ...(s.viewers || []),
                            {
                              id: student.id,
                              name: student.full_name,
                              username: student.username,
                              avatar: currentUser.avatar_url,
                              viewed_at: 'Az önce',
                            },
                          ];
                    return { ...s, viewed: true, viewers: nextViewers };
                  })
                );
              }}
              onReportStory={(story) =>
                setReportDraft({
                  targetType: 'story',
                  targetId: story.id,
                  targetLabel: `${story.author_name} hikâyesi`,
                })
              }
              onAddStoryToHighlight={(story) => {
                setHighlights((prev) => {
                  const existing = prev.find((h) => h.owner_id === student.id);
                  if (existing) {
                    return prev.map((h) =>
                      h.id === existing.id && !h.story_ids.includes(story.id)
                        ? { ...h, story_ids: [...h.story_ids, story.id] }
                        : h
                    );
                  }
                  return [
                    {
                      id: `hl-${Date.now()}`,
                      owner_id: student.id,
                      title: 'Öne Çıkanlarım',
                      category: 'Günlük',
                      cover_gradient: 'from-[#111827] to-[#0F766E]',
                      story_ids: [story.id],
                    },
                    ...prev,
                  ];
                });
                showToast('Hikâye profil öne çıkanlarına eklendi.');
              }}
            />

            {feedError && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-[#DC2626]">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{feedError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshFrekansData()}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] font-semibold flex items-center gap-1.5 self-start sm:self-auto shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Tekrar Dene
                </button>
              </div>
            )}

            {/* Feed Scope & Custom Feeds Bar */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-1.5 flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveFeedId('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  activeFeedId === 'all'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
                }`}
              >
                Senin İçin
              </button>
              <button
                type="button"
                onClick={() => setActiveFeedId('following')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  activeFeedId === 'following'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
                }`}
              >
                Takip Edilenler ({currentUser.following_ids.length})
              </button>
              {customFeeds
                .filter((cf) => cf.pinned || cf.id === activeFeedId)
                .map((cf) => (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => setActiveFeedId(cf.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                      activeFeedId === cf.id
                        ? 'bg-[#0F766E] text-white'
                        : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
                    }`}
                  >
                    {cf.name}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setManageFeedsOpen(true)}
                className="ml-auto px-3 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#111827] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F766E]" />
                Akışları Yönet
              </button>
            </div>

            {topicFilter && (
              <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-xl px-3.5 py-2 flex items-center justify-between text-xs text-[#0F766E]">
                <span>
                  Konu filtresi aktif: <strong>{topicFilter}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setTopicFilter(null)}
                  className="font-semibold hover:underline flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Filtreyi Kaldır
                </button>
              </div>
            )}

            {visibleFeedPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center space-y-2">
                <p className="text-sm font-bold text-[#111827]">
                  Bu akışta gösterilecek gönderi bulunmuyor.
                </p>
                <p className="text-xs text-[#6B7280]">
                  Yeni bir gönderi paylaşabilir veya Keşfet ekranından öğrenci hesapları bulabilirsin.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {visibleFeedPosts.slice(0, feedPageSize).map((post) => {
                  const author = usersMap[post.author_id];
                  const isFollowingAuthor = currentUser.following_ids.includes(post.author_id);
                  const isPending = Boolean(
                    author?.pending_request_ids.includes(student.id)
                  );
                  return (
                    <FrekansPostCard
                      key={post.id}
                      post={post}
                      currentUserId={student.id}
                      currentUsername={student.username}
                      authorUser={author}
                      comments={comments.filter((c) => c.target_id === post.id)}
                      collections={collections}
                      isFollowing={isFollowingAuthor}
                      isPendingRequest={isPending}
                      isReported={reportedIds.includes(post.id)}
                      onOpenProfile={openProfile}
                      onOpenDetail={(p) => setDetailPostId(p.id)}
                      onToggleLike={handleToggleLikePost}
                      onEmojiReact={handleEmojiReact}
                      onToggleSaveToCollection={handleToggleSaveToCollection}
                      onSharePost={handleSharePost}
                      onRepostPost={handleRepostPost}
                      onQuotePost={handleOpenQuoteComposer}
                      onOpenCommunity={(commId) => {
                        setSelectedCommunityId(commId);
                        setSection('communities');
                      }}
                      onFilterSubject={(subj) => setTopicFilter(subj)}
                      onToggleFollow={handleToggleFollow}
                      onEditPost={(p) => {
                        setEditingPost(p);
                        setQuotedPost(null);
                        setComposerCommunityId(p.community_id || null);
                        setComposerOpen(true);
                      }}
                      onDeletePost={(id) => {
                        const target = posts.find((p) => p.id === id);
                        if (target) setConfirmDeletePost(target);
                      }}
                      onToggleArchive={(id) => {
                        const target = posts.find((p) => p.id === id);
                        if (!target) return;
                        const updated = { ...target, archived: !target.archived };
                        setPosts((prev) => prev.map((p) => (p.id === id ? updated : p)));
                        if (!isDemoSession && isUuid(student.id)) {
                          void updateFrekansPost(updated).then((res) => {
                            if (!res.ok) {
                              setPosts((prev) =>
                                prev.map((p) => (p.id === id ? target : p))
                              );
                              showToast(res.error || 'Gönderi arşiv durumu güncellenemedi.');
                            } else {
                              showToast('Gönderi arşiv durumu güncellendi.');
                            }
                          });
                        } else {
                          showToast('Gönderi arşiv durumu güncellendi.');
                        }
                      }}
                      onTogglePin={(id) => {
                        const target = posts.find((p) => p.id === id);
                        if (!target) return;
                        const updated = { ...target, pinned: !target.pinned };
                        setPosts((prev) => prev.map((p) => (p.id === id ? updated : p)));
                        if (!isDemoSession && isUuid(student.id)) {
                          void updateFrekansPost(updated).then((res) => {
                            if (!res.ok) {
                              setPosts((prev) =>
                                prev.map((p) => (p.id === id ? target : p))
                              );
                              showToast(res.error || 'Gönderi sabitleme durumu güncellenemedi.');
                            } else {
                              showToast('Gönderi sabitleme durumu güncellendi.');
                            }
                          });
                        } else {
                          showToast('Gönderi sabitleme durumu güncellendi.');
                        }
                      }}
                      onReportPost={(p) =>
                        setReportDraft({
                          targetType: 'post',
                          targetId: p.id,
                          targetLabel: `@${p.author_username} gönderisi`,
                        })
                      }
                      onBlockUser={handleBlockUser}
                      onQuickComment={(postId, txt) => handleAddComment(postId, txt)}
                      onSearchHashtag={(tag) => {
                        setExploreQuery(`#${tag}`);
                        setSection('explore');
                      }}
                    />
                  );
                })}

                {(visibleFeedPosts.length > feedPageSize || hasMoreServerPosts) && (
                  <button
                    type="button"
                    disabled={loadingMorePosts}
                    onClick={handleLoadMoreFeedPosts}
                    className="w-full py-3 rounded-2xl bg-white border border-[#E5E7EB] text-xs font-bold text-[#0F766E] hover:bg-[#F9FAFB] disabled:opacity-60"
                  >
                    {loadingMorePosts ? 'Gönderiler Yükleniyor...' : 'Daha Fazla Gönderi Yükle'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Desktop Right Rail */}
          <aside className="hidden lg:block lg:col-span-4 space-y-4 sticky top-24">
            {/* Current User Quick Card */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3">
              <button
                type="button"
                onClick={() => openProfile(student.id)}
                className="flex items-center gap-3 text-left w-full group"
              >
                <UserAvatar
                  src={currentUser.avatar_url}
                  name={currentUser.full_name}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-[#111827] truncate group-hover:text-[#0F766E]">
                    {currentUser.full_name}
                  </div>
                  <div className="text-xs text-[#6B7280] truncate">
                    frekans.co/@{currentUser.username}
                  </div>
                </div>
              </button>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E5E7EB] text-center text-xs tabular-nums">
                <div>
                  <div className="font-extrabold text-[#111827]">
                    {posts.filter((p) => p.author_id === student.id && !p.archived).length}
                  </div>
                  <div className="text-[11px] text-[#6B7280]">Gönderi</div>
                </div>
                <div>
                  <div className="font-extrabold text-[#111827]">
                    {currentUser.followers_ids.length}
                  </div>
                  <div className="text-[11px] text-[#6B7280]">Takipçi</div>
                </div>
                <div>
                  <div className="font-extrabold text-[#111827]">
                    {currentUser.following_ids.length}
                  </div>
                  <div className="text-[11px] text-[#6B7280]">Takip</div>
                </div>
              </div>
            </div>

            {/* Suggested Profiles */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-[#111827]">Senin İçin Önerilen Profiller</h4>
                <button
                  type="button"
                  onClick={() => setSection('explore')}
                  className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                >
                  Keşfet
                </button>
              </div>

              <div className="space-y-2.5">
                {suggestedProfiles.map((u) => {
                  const following = currentUser.following_ids.includes(u.id);
                  const pending = u.pending_request_ids.includes(student.id);
                  return (
                    <div key={u.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openProfile(u.id)}
                        className="flex items-center gap-2.5 text-left min-w-0"
                      >
                        <UserAvatar src={u.avatar_url} name={u.full_name} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-xs font-bold text-[#111827]">
                            <span className="truncate">{u.full_name}</span>
                            {u.verified && <BadgeCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
                          </div>
                          <div className="text-[11px] text-[#6B7280] truncate">
                            @{u.username} · {u.exam_type}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleFollow(u.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 flex items-center gap-1 ${
                          following
                            ? 'bg-[#F9FAFB] text-[#111827] border border-[#E5E7EB]'
                            : pending
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                        }`}
                      >
                        {following ? (
                          <>
                            <UserCheck className="w-3 h-3" /> Takip Ediliyor
                          </>
                        ) : pending ? (
                          <>
                            <Clock className="w-3 h-3" /> İstek
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3 h-3" /> Takip Et
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Trending Hashtags */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 font-bold text-xs text-[#111827]">
                <TrendingUp className="w-4 h-4 text-[#0F766E]" />
                Gündemdeki Konular
              </div>
              <div className="flex flex-wrap gap-1.5">
                {trendingTags.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setExploreQuery(`#${tag}`);
                      setSection('explore');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#F9FAFB] hover:bg-[#F0FDFA] text-xs font-medium text-[#0F766E]"
                  >
                    #{tag} <span className="text-[#6B7280] tabular-nums">({count})</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Opt-in Academic Share Prompt */}
            <div className="bg-gradient-to-br from-[#111827] to-[#0F766E] text-white rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Award className="w-4 h-4 text-[#D97706]" />
                Akademik Başarını Paylaş
              </div>
              <p className="text-[11px] text-white/80 leading-relaxed">
                İstersen çalışma süreni, son deneme sonucunu veya lig başarını seçerek takipçilerinle paylaşabilirsin. Otomatik paylaşım yapılmaz.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingPost(null);
                  setComposerOpen(true);
                }}
                className="w-full py-2 rounded-xl bg-white text-[#111827] text-xs font-bold hover:bg-[#F9FAFB] transition"
              >
                Başarı Kartı Oluştur
              </button>
            </div>
          </aside>
        </div>
      )}

      {section === 'communities' && (() => {
        const selectedCommunity = communities.find((c) => c.id === selectedCommunityId) || null;
        const communityPosts = selectedCommunity
          ? posts.filter(
              (p) =>
                !p.archived &&
                !blockedIds.includes(p.author_id) &&
                (p.community_id === selectedCommunity.id ||
                  p.community_name?.toLowerCase() === selectedCommunity.name.toLowerCase())
            )
          : [];
        return selectedCommunity ? (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedCommunityId(null)}
                  className="px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#111827] flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Tüm Topluluklar
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleJoinCommunity(selectedCommunity.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                      selectedCommunity.is_member
                        ? 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] hover:bg-[#F3F4F6]'
                        : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                    }`}
                  >
                    {selectedCommunity.is_member ? 'Topluluktan Ayrıl' : 'Topluluğa Katıl'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPost(null);
                      setQuotedPost(null);
                      setComposerCommunityId(selectedCommunity.id);
                      setComposerOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#111827]/90 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <PlusSquare className="w-3.5 h-3.5" /> Bu Toplulukta Paylaş
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-lg text-[#111827]">{selectedCommunity.name}</h3>
                  <span className="text-xs font-semibold text-[#0F766E]">
                    · {selectedCommunity.category}
                  </span>
                </div>
                <p className="text-xs text-[#6B7280] leading-relaxed">
                  {selectedCommunity.description}
                </p>
                <div className="text-xs font-semibold text-[#111827] pt-1 tabular-nums">
                  {selectedCommunity.members_count} üye · {communityPosts.length} paylaşım
                </div>
              </div>
            </div>

            {communityPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center space-y-2">
                <p className="text-sm font-bold text-[#111827]">
                  Bu topluluk odasında henüz paylaşım bulunmuyor.
                </p>
                <p className="text-xs text-[#6B7280]">
                  İlk akademik notu veya tartışma sorusunu paylaşarak odayı başlatabilirsin.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {communityPosts.map((post) => {
                  const author = usersMap[post.author_id];
                  const isFollowingAuthor = currentUser.following_ids.includes(post.author_id);
                  const isPending = Boolean(author?.pending_request_ids.includes(student.id));
                  return (
                    <FrekansPostCard
                      key={post.id}
                      post={post}
                      currentUserId={student.id}
                      currentUsername={student.username}
                      authorUser={author}
                      comments={comments.filter((c) => c.target_id === post.id)}
                      collections={collections}
                      isFollowing={isFollowingAuthor}
                      isPendingRequest={isPending}
                      isReported={reportedIds.includes(post.id)}
                      onOpenProfile={openProfile}
                      onOpenDetail={(p) => setDetailPostId(p.id)}
                      onToggleLike={handleToggleLikePost}
                      onEmojiReact={handleEmojiReact}
                      onToggleSaveToCollection={handleToggleSaveToCollection}
                      onSharePost={handleSharePost}
                      onRepostPost={handleRepostPost}
                      onQuotePost={handleOpenQuoteComposer}
                      onFilterSubject={(subj) => {
                        setTopicFilter(subj);
                        setSection('feed');
                      }}
                      onToggleFollow={handleToggleFollow}
                      onEditPost={(p) => {
                        setEditingPost(p);
                        setQuotedPost(null);
                        setComposerCommunityId(p.community_id || null);
                        setComposerOpen(true);
                      }}
                      onDeletePost={(id) => {
                        const target = posts.find((p) => p.id === id);
                        if (target) setConfirmDeletePost(target);
                      }}
                      onToggleArchive={(id) => {
                        const target = posts.find((p) => p.id === id);
                        if (!target) return;
                        const updated = { ...target, archived: !target.archived };
                        setPosts((prev) => prev.map((p) => (p.id === id ? updated : p)));
                        if (isLiveMode) void updateFrekansPost(updated);
                      }}
                      onTogglePin={(id) => {
                        const target = posts.find((p) => p.id === id);
                        if (!target) return;
                        const updated = { ...target, pinned: !target.pinned };
                        setPosts((prev) => prev.map((p) => (p.id === id ? updated : p)));
                        if (isLiveMode) void updateFrekansPost(updated);
                      }}
                      onReportPost={(p) =>
                        setReportDraft({
                          targetType: 'post',
                          targetId: p.id,
                          targetLabel: `@${p.author_username} gönderisi`,
                        })
                      }
                      onBlockUser={handleBlockUser}
                      onQuickComment={(postId, txt) => handleAddComment(postId, txt)}
                      onSearchHashtag={(tag) => {
                        setExploreQuery(`#${tag}`);
                        setSection('explore');
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-[#111827]">Eğitim Toplulukları</h3>
                <p className="text-xs text-[#6B7280]">
                  Sınav alanına göre çalışma odalarına katıl, notlarını ve stratejilerini paylaş.
                </p>
              </div>
              <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                {communities.filter((c) => c.is_member).length} / {communities.length} katılımlı oda
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {communities.map((comm) => {
                const roomPostsCount = posts.filter(
                  (p) =>
                    !p.archived &&
                    (p.community_id === comm.id ||
                      p.community_name?.toLowerCase() === comm.name.toLowerCase())
                ).length;
                return (
                  <div
                    key={comm.id}
                    className="bg-white rounded-2xl border border-[#E5E7EB] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-semibold text-[#0F766E]">
                            {comm.category}
                          </div>
                          <h4 className="font-bold text-sm text-[#111827]">{comm.name}</h4>
                        </div>
                        <span className="text-[11px] text-[#6B7280] tabular-nums">
                          {comm.members_count} üye · {roomPostsCount} gönderi
                        </span>
                      </div>
                      <p className="text-xs text-[#6B7280] leading-relaxed">{comm.description}</p>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-[#E5E7EB]">
                      <button
                        type="button"
                        onClick={() => setSelectedCommunityId(comm.id)}
                        className="flex-1 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#111827] transition"
                      >
                        Odayı Aç
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleJoinCommunity(comm.id)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                          comm.is_member
                            ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
                            : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                        }`}
                      >
                        {comm.is_member ? 'Üyesin' : 'Katıl'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {section === 'explore' && (
        <FrekansExploreView
          posts={posts.filter((p) => !blockedIds.includes(p.author_id))}
          reels={reels.filter((r) => !blockedIds.includes(r.author_id))}
          users={users.filter((u) => !blockedIds.includes(u.id))}
          communities={communities}
          initialQuery={exploreQuery}
          onOpenPostDetail={(p) => setDetailPostId(p.id)}
          onOpenReel={(reelId) => {
            const idx = reels.findIndex((r) => r.id === reelId);
            setActiveReelIdx(idx >= 0 ? idx : 0);
            setSection('reels');
          }}
          onOpenProfile={openProfile}
          onOpenCommunity={(commId) => {
            setSelectedCommunityId(commId);
            setSection('communities');
          }}
        />
      )}

      {section === 'reels' && (
        <FrekansReelsView
          reels={reels.filter((r) => !blockedIds.includes(r.author_id))}
          activeIdx={activeReelIdx}
          onChangeIdx={setActiveReelIdx}
          student={student}
          isLiveMode={isLiveMode}
          reelsSchemaAvailable={reelsSchemaAvailable}
          reelsError={reelsError}
          onRetryReels={() => void refreshFrekansData()}
          usersMap={usersMap}
          subjects={subjects}
          comments={comments}
          onOpenProfile={openProfile}
          onToggleLikeReel={(reelId) => {
            const target = reels.find((r) => r.id === reelId);
            if (!target) return;
            const prevReels = reels;
            const nextLiked = !target.liked_by_me;
            setReels((prev) =>
              prev.map((r) =>
                r.id === reelId
                  ? {
                      ...r,
                      liked_by_me: nextLiked,
                      likes_count: Math.max(0, r.likes_count + (nextLiked ? 1 : -1)),
                    }
                  : r
              )
            );
            if (isLiveMode) {
              void persistFrekansReelReaction(reelId, student.id, 'like', nextLiked).then((res) => {
                if (!res.ok) {
                  setReels(prevReels);
                  showToast(res.error || 'Reels beğenisi kaydedilemedi.');
                }
              });
            }
          }}
          onToggleSaveReel={(reelId) => {
            const target = reels.find((r) => r.id === reelId);
            if (!target) return;
            const prevReels = reels;
            const nextSaved = !target.saved_by_me;
            setReels((prev) =>
              prev.map((r) =>
                r.id === reelId ? { ...r, saved_by_me: nextSaved } : r
              )
            );
            if (isLiveMode) {
              void persistFrekansReelReaction(reelId, student.id, 'save', nextSaved).then((res) => {
                if (!res.ok) {
                  setReels(prevReels);
                  showToast(res.error || 'Reels kaydetme işlemi kaydedilemedi.');
                } else {
                  showToast('Reels kaydetme durumu güncellendi.');
                }
              });
            } else {
              showToast('Reels kaydetme durumu güncellendi.');
            }
          }}
          onShareReel={async (reel) => {
            const nextShares = (reel.shares_count || 0) + 1;
            try {
              if (navigator.clipboard) {
                await navigator.clipboard.writeText(`https://mahfaza.co/frekans/reel/${reel.id}`);
              }
            } catch {
              // Ignore clipboard restrictions
            }
            setReels((prev) =>
              prev.map((r) => (r.id === reel.id ? { ...r, shares_count: nextShares } : r))
            );
            if (isLiveMode) {
              void persistFrekansReelShare(reel.id, nextShares);
            }
            showToast(`Reels bağlantısı kopyalandı: frekans.co/reel/${reel.id}`);
          }}
          onAddReelComment={(reelId, txt) => handleAddComment(reelId, txt)}
          onCreateReel={async (newReel, newlyUploadedUrls): Promise<PersistResult> => {
            const reelToSave: FrekansReel = isLiveMode
              ? { ...newReel, id: ensureUuid(newReel.id) }
              : newReel;
            if (isLiveMode) {
              const tx = await runMediaPersistTransaction({
                isLiveMode: true,
                newlyUploadedUrls: newlyUploadedUrls || [],
                mediaUrlsToVerify: [reelToSave.video_url, reelToSave.cover_url],
                sourceLabel: 'Frekans Reels Medyası',
                persist: () => persistFrekansReel(reelToSave),
              });
              if (!tx.ok) {
                setPendingCleanupsCount(getPendingStorageCleanups().length);
                showToast(tx.error || 'Reels veritabanına kaydedilemedi.');
                return { ok: false, stage: tx.stage, error: tx.error };
              }
              setReels((prev) => [tx.data || reelToSave, ...prev]);
              void refreshFrekansData();
              showToast('Yeni Reels videosu kalıcı olarak yayınlandı.');
              return { ok: true };
            }
            setReels((prev) => [reelToSave, ...prev]);
            showToast('Yeni Reels videosu yayınlandı.');
            return { ok: true };
          }}
          onDeleteReel={async (reel) => {
            if (!isLiveMode) {
              setReels((prev) => prev.filter((r) => r.id !== reel.id));
              showToast('Reels videosu silindi.');
              return true;
            }
            const res = await deleteFrekansReelSafely(reel.id, student.id, [
              reel.video_url,
              reel.cover_url,
            ]);
            if (!res.ok) {
              showToast(res.error || 'Reels videosu silinemedi.');
              return false;
            }
            setReels((prev) => prev.filter((r) => r.id !== reel.id));
            setComments((prev) => prev.filter((c) => c.target_id !== reel.id));
            setPendingCleanupsCount(getPendingStorageCleanups().length);
            showToast(res.warning || 'Reels videosu ve ilişkili medyası kalıcı olarak silindi.');
            return true;
          }}
        />
      )}

      {section === 'notifications' && (
        <FrekansNotificationsView
          notifications={notifications}
          pendingFollowers={users.filter((u) =>
            currentUser.pending_request_ids.includes(u.id)
          )}
          onMarkRead={(id) => {
            setNotifications((prev) =>
              prev.map((n) => (n.id === id ? { ...n, read: true } : n))
            );
            if (!isDemoSession && isUuid(student.id)) {
              void markNotificationReadInDb(student.id, id);
            }
          }}
          onMarkAllRead={() => {
            const ids = notifications.map((n) => n.id);
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            if (!isDemoSession && isUuid(student.id) && ids.length > 0) {
              void markAllNotificationsReadInDb(student.id, ids);
            }
          }}
          onClickNotification={(n) => {
            if (n.target_post_id) {
              setDetailPostId(n.target_post_id);
            } else if (n.target_reel_id) {
              const idx = reels.findIndex((r) => r.id === n.target_reel_id);
              if (idx >= 0) setActiveReelIdx(idx);
              setSection('reels');
            } else if (n.actor_id) {
              openProfile(n.actor_id);
            }
          }}
          onAcceptFollowRequest={handleAcceptFollowRequest}
          onRejectFollowRequest={handleRejectFollowRequest}
        />
      )}

      {section === 'profile' && (
        <FrekansProfileView
          profileUser={activeProfileUser}
          currentUserId={student.id}
          student={student}
          isDemoSession={isDemoSession}
          allUsers={users.filter((u) => !blockedIds.includes(u.id))}
          posts={posts}
          comments={comments}
          reels={reels}
          stories={stories}
          highlights={highlights}
          collections={collections}
          canGoBack={profileHistory.length > 1}
          onGoBack={() =>
            setProfileHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
          }
          onOpenProfile={openProfile}
          onOpenPostDetail={(p) => setDetailPostId(p.id)}
          onOpenReel={(reelId) => {
            const idx = reels.findIndex((r) => r.id === reelId);
            setActiveReelIdx(idx >= 0 ? idx : 0);
            setSection('reels');
          }}
          onOpenComposer={() => {
            setEditingPost(null);
            setQuotedPost(null);
            setComposerCommunityId(null);
            setComposerOpen(true);
          }}
          onOpenPrivacyModal={() => setPrivacyOpen(true)}
          onToggleFollow={handleToggleFollow}
          onAcceptFollowRequest={handleAcceptFollowRequest}
          onRejectFollowRequest={handleRejectFollowRequest}
          onBlockUser={handleBlockUser}
          onReportUser={(u) =>
            setReportDraft({
              targetType: 'user',
              targetId: u.id,
              targetLabel: `@${u.username} kullanıcısı`,
            })
          }
          onUpdateSocialProfile={(patch) =>
            setUsers((prev) =>
              prev.map((u) => (u.id === student.id ? { ...u, ...patch } : u))
            )
          }
          onUpdateStudent={(patch) => onUpdateStudent?.(patch)}
          onCreateCollection={(name) => {
            setCollections((prev) => [
              ...prev,
              { id: `col-${Date.now()}`, name, is_private: true, post_ids: [] },
            ]);
            showToast(`"${name}" özel koleksiyonu oluşturuldu.`);
          }}
          onRemoveFromCollection={(colId, postId) => {
            setCollections((prev) =>
              prev.map((c) =>
                c.id === colId
                  ? { ...c, post_ids: c.post_ids.filter((id) => id !== postId) }
                  : c
              )
            );
            showToast('Gönderi koleksiyondan kaldırıldı.');
          }}
          onCreateHighlight={(title, category, storyIds) => {
            setHighlights((prev) => [
              {
                id: `hl-${Date.now()}`,
                owner_id: student.id,
                title,
                category,
                cover_gradient: 'from-[#111827] via-[#115E59] to-[#0F766E]',
                story_ids: storyIds,
              },
              ...prev,
            ]);
            showToast(`"${title}" öne çıkanlara eklendi.`);
          }}
        />
      )}

      {/* Mobile Bottom Thumb Navigation */}
      <nav
        aria-label="Frekans Mobil Navigasyon"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5E7EB] grid grid-cols-6 h-14 px-1"
      >
        {(
          [
            { id: 'feed', label: 'Akış', icon: Home },
            { id: 'communities', label: 'Odalar', icon: Users },
            { id: 'explore', label: 'Keşfet', icon: Compass },
            { id: 'create', label: 'Paylaş', icon: PlusSquare },
            { id: 'reels', label: 'Reels', icon: Film },
            { id: 'profile', label: 'Profilim', icon: UserIcon },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'create') {
                  setEditingPost(null);
                  setQuotedPost(null);
                  setComposerCommunityId(
                    section === 'communities' && selectedCommunityId ? selectedCommunityId : null
                  );
                  setComposerOpen(true);
                  return;
                }
                if (tab.id === 'profile') setProfileHistory([student.id]);
                setSection(tab.id);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition ${
                active ? 'text-[#0F766E]' : 'text-[#6B7280]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <FrekansComposerModal
        isOpen={composerOpen}
        editingPost={editingPost}
        quotedPost={quotedPost}
        communities={communities}
        defaultCommunityId={composerCommunityId}
        student={student}
        isLiveMode={isLiveMode}
        subjects={subjects}
        studyLogs={studyLogs}
        exams={exams}
        onClose={() => {
          setComposerOpen(false);
          setEditingPost(null);
          setQuotedPost(null);
          setComposerCommunityId(null);
        }}
        onPublish={handlePublishPost}
      />

      <FrekansPostDetailModal
        post={detailPost}
        currentUserId={student.id}
        currentUsername={student.username}
        isFollowingAuthor={Boolean(
          detailPost && currentUser.following_ids.includes(detailPost.author_id)
        )}
        usersMap={usersMap}
        comments={comments}
        onClose={() => setDetailPostId(null)}
        onOpenProfile={openProfile}
        onToggleLikePost={handleToggleLikePost}
        onToggleSavePost={(postId) => handleToggleSaveToCollection(postId)}
        onSharePost={handleSharePost}
        onRepostPost={handleRepostPost}
        onQuotePost={handleOpenQuoteComposer}
        onAddComment={handleAddComment}
        onEditComment={handleEditComment}
        onDeleteComment={handleDeleteComment}
        onToggleHideComment={handleToggleHideComment}
        onToggleLikeComment={handleToggleLikeComment}
        onReportComment={(c) =>
          setReportDraft({
            targetType: 'comment',
            targetId: c.id,
            targetLabel: `@${c.author_username} yorumu`,
          })
        }
        onEditPost={(p) => {
          setDetailPostId(null);
          setEditingPost(p);
          setQuotedPost(null);
          setComposerCommunityId(p.community_id || null);
          setComposerOpen(true);
        }}
        onDeletePost={(p) => {
          setDetailPostId(null);
          setConfirmDeletePost(p);
        }}
      />

      {/* Custom Feeds Management Modal */}
      {manageFeedsOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm">Özel Akışları Yönet</h4>
                <p className="text-[11px] text-white/70">
                  Ders, hashtag veya topluluklara göre kişisel akış sekmeleri oluştur
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageFeedsOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {customFeeds.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#111827]">Kayıtlı Akışların</div>
                  {customFeeds.map((cf) => (
                    <div
                      key={cf.id}
                      className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-[#111827] truncate">{cf.name}</div>
                        <div className="text-[11px] text-[#6B7280] truncate">
                          {[
                            ...cf.subjects,
                            ...cf.hashtags.map((h) => `#${h}`),
                          ].join(' · ') || 'Tüm konular'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomFeed(cf.id)}
                        className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] shrink-0"
                        title="Akışı sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
                <div className="text-xs font-bold text-[#111827]">Yeni Özel Akış Oluştur</div>
                <input
                  type="text"
                  value={newFeedName}
                  onChange={(e) => setNewFeedName(e.target.value)}
                  placeholder="Örn: AYT Matematik Kampı"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#6B7280]">Ders Filtresi</div>
                  <div className="flex flex-wrap gap-1.5">
                    {subjects.slice(0, 8).map((sub) => {
                      const active = newFeedSubjects.includes(sub.name);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() =>
                            setNewFeedSubjects((prev) =>
                              active ? prev.filter((s) => s !== sub.name) : [...prev, sub.name]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition flex items-center gap-1 ${
                            active
                              ? 'bg-[#0F766E] text-white border-[#0F766E]'
                              : 'bg-[#F9FAFB] text-[#111827] border-[#E5E7EB]'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                          {sub.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-[#6B7280] mb-1">
                    Hashtag Filtresi (virgülle)
                  </div>
                  <input
                    type="text"
                    value={newFeedHashtags}
                    onChange={(e) => setNewFeedHashtags(e.target.value)}
                    placeholder="Örn: Türev, AYT, Odak"
                    className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                  />
                </div>

                {communities.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#6B7280]">
                      Topluluk Odaları
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {communities.map((c) => {
                        const active = newFeedCommunities.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setNewFeedCommunities((prev) =>
                                active ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                              active
                                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                : 'bg-[#F9FAFB] text-[#111827] border-[#E5E7EB]'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleSaveCustomFeed()}
                  className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" /> Özel Akışı Kaydet ve Sabitle
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <FrekansPrivacyModals
        privacyOpen={privacyOpen}
        onClosePrivacy={() => setPrivacyOpen(false)}
        student={student}
        socialUser={currentUser}
        activeRole={activeRole}
        blockedUsers={users.filter((u) => blockedIds.includes(u.id))}
        reports={reports}
        onUpdateVisibility={onUpdateVisibility}
        onUpdateSocialPrivacy={(patch) =>
          setUsers((prev) =>
            prev.map((u) => (u.id === student.id ? { ...u, ...patch } : u))
          )
        }
        onUnblockUser={(uid) => {
          setBlockedIds((prev) => prev.filter((id) => id !== uid));
          showToast('Kullanıcı engeli kaldırıldı.');
        }}
        onResolveReport={handleResolveReport}
        reportDraft={reportDraft}
        onCloseReport={() => setReportDraft(null)}
        onSubmitReport={handleSubmitReport}
      />

      {/* Delete Post Confirmation Modal */}
      {confirmDeletePost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-frekans-post-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="delete-frekans-post-title">Gönderiyi Kalıcı Olarak Sil</span>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingPostId)}
                onClick={() => setConfirmDeletePost(null)}
                className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
                Bu gönderi ve başka yerde kullanılmayan ekli fotoğraf/videolar kalıcı olarak silinecektir. Devam etmek istiyor musunuz?
              </p>
              <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={Boolean(deletingPostId)}
                  onClick={() => setConfirmDeletePost(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingPostId)}
                  onClick={handleConfirmDeletePost}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {deletingPostId ? 'Siliniyor...' : 'Evet, Kalıcı Sil'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
