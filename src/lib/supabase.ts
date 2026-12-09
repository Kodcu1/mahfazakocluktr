import { createClient } from '@supabase/supabase-js';
import { StudentProfile } from '../types';

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
const SUPABASE_URL =
  viteEnv?.VITE_SUPABASE_URL || 'https://rakixjuuodkhvwgktnjm.supabase.co';
const SUPABASE_ANON_KEY =
  viteEnv?.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_2Od_mh-S5kMJmebBuJU9sg_8JFOuoEh';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

export interface VerifiedSessionResult {
  ok: boolean;
  userId: string | null;
  email: string | null;
  role: string | null;
  accessToken: string | null;
  expiresInSeconds?: number;
  refreshed?: boolean;
  error?: string;
}

let refreshSessionInFlightPromise: Promise<{
  data: { session: any; user: any };
  error: any;
}> | null = null;

/**
 * Returns the verified active session.
 * Does NOT call refreshSession() unconditionally; first checks current session and token expiry.
 * If expired or expiring within 60s, uses a single in-flight lock to refresh smoothly without race conditions.
 */
export async function getVerifiedActiveSession(): Promise<VerifiedSessionResult> {
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session?.user?.id) {
      return {
        ok: false,
        userId: null,
        email: null,
        role: null,
        accessToken: null,
        error: error?.message || 'Aktif bir kullanıcı oturumu bulunamadı.',
      };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = session.expires_at || 0;
    const remainingSec = expiresAt - nowSec;

    // Only refresh if expiring in under 60 seconds
    if (remainingSec < 60) {
      if (!refreshSessionInFlightPromise) {
        refreshSessionInFlightPromise = supabase.auth
          .refreshSession()
          .finally(() => {
            refreshSessionInFlightPromise = null;
          });
      }
      const refreshRes = await refreshSessionInFlightPromise;
      const refreshedSession = refreshRes?.data?.session;
      if (refreshedSession?.user?.id) {
        return {
          ok: true,
          userId: refreshedSession.user.id,
          email: refreshedSession.user.email || null,
          role: refreshedSession.user.user_metadata?.role || null,
          accessToken: refreshedSession.access_token || null,
          expiresInSeconds: (refreshedSession.expires_at || 0) - nowSec,
          refreshed: true,
        };
      }
    }

    return {
      ok: true,
      userId: session.user.id,
      email: session.user.email || null,
      role: session.user.user_metadata?.role || null,
      accessToken: session.access_token || null,
      expiresInSeconds: remainingSec,
      refreshed: false,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      userId: null,
      email: null,
      role: null,
      accessToken: null,
      error: err instanceof Error ? err.message : 'Oturum doğrulama hatası',
    };
  }
}

export async function getVerifiedAuthUserId(): Promise<string | null> {
  const res = await getVerifiedActiveSession();
  return res.ok && res.userId ? res.userId : null;
}

export const DEFAULT_STUDENT_PROFILE: StudentProfile = {
  id: 'demo-student-01',
  role: 'student',
  full_name: 'Zeynep Yılmaz',
  username: 'zeynepyilmaz',
  student_number: '2026-0114',
  grade_level: '12. Sınıf / YKS',
  joined_at: '2026-01-15',
  bio: '2026 YKS Sayısal öğrencisi. Düzenli deneme analizi ve günlük odak seanslarıyla hedefime yürüyorum.',
  email: 'zeynep.yilmaz@mahfaza.co',
  avatar_url: '',
  cover_url: '',
  exam_type: 'YKS',
  ayt_field: 'sayisal',
  target_university: 'Boğaziçi Üniversitesi',
  target_department: 'Bilgisayar Mühendisliği',
  target_score: '510 Puan / İlk 2000',
  xp: 3450,
  earned_xp_total: 4250,
  blocked_xp: 0,
  weekly_xp: 920,
  gold: 420,
  streak_days: 14,
  league: 'Altın',
  rank: 1,
  next_league_xp: 4500,
  coach_name: 'Ahmet Hoca',
  coach_title: 'Kıdemli YKS Matematik Koçu',
  coach_avatar: '',
  achievements: [
    '14 Gün Kesintisiz Seri',
    'TYT 95+ Net Eşiği',
    'Altın Lig Yükselişi',
    '25 Odak Seansı Tamamlandı',
  ],
  visibility: {
    show_target: true,
    show_stats: true,
    show_activity_on_frekans: false,
  },
};
