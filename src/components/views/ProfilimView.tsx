import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Save,
  Camera,
  Trash2,
  Award,
  Trophy,
  Shield,
  CheckCircle2,
  AlertTriangle,
  Upload,
  GraduationCap,
  Sparkles,
  Lock,
  History,
  Crown,
} from 'lucide-react';
import {
  AytField,
  BadgeRarity,
  ExamType,
  GameWorldConfig,
  LeaderboardVisibilityMode,
  PomodoroSession,
  ProfileVisibility,
  StudentProfile,
  StudyLog,
  StudyProof,
  XpTransaction,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import { ImageCropModal } from '../ImageCropModal';
import { LeagueCrestSvg } from '../common/LeagueCrests';
import {
  COSMETIC_FRAMES,
  COSMETIC_TITLES,
  computeAcademicLevel,
  evaluateAcademicBadges,
  normalizeGameWorldConfig,
} from '../../config/leagueAndXpConfig';
import {
  syncAuthProfileMetadata,
  syncHeroProfileToSupabase,
  uploadImageToSupabaseBucket,
} from '../../services/supabaseCapabilities';
import {
  compressImageForUpload,
  getExtensionForMime,
} from '../../services/imageCompression';
import { confirmStudentCoachMatch } from '../../services/supabasePersistence';

interface ProfilimViewProps {
  student: StudentProfile;
  isDemoSession: boolean;
  studyLogs?: StudyLog[];
  proofs?: StudyProof[];
  pomodoroSessions?: PomodoroSession[];
  xpTransactions?: XpTransaction[];
  gameWorldConfig?: GameWorldConfig;
  equippedFrameId?: string;
  equippedTitleId?: string;
  onEquipCosmetic?: (cosmetics: { frameId: string; titleId: string }) => void;
  onUpdateStudent: (updated: Partial<StudentProfile>) => void;
}

const BADGE_RARITY_LABELS: Record<BadgeRarity, string> = {
  yaygin: 'Sıradan',
  nadir: 'Nadir',
  epik: 'Destansı',
  efsanevi: 'Efsanevi',
  mitik: 'Mitik',
  sezon_ozel: 'Sezon Özel',
};

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_COVER_BYTES = 8 * 1024 * 1024; // 8 MB

export function ProfilimView({
  student,
  isDemoSession,
  studyLogs = [],
  proofs = [],
  pomodoroSessions = [],
  xpTransactions = [],
  gameWorldConfig,
  equippedFrameId = 'frame-obsidian',
  equippedTitleId = 'title-cirak',
  onEquipCosmetic,
  onUpdateStudent,
}: ProfilimViewProps) {
  const gw = useMemo(() => normalizeGameWorldConfig(gameWorldConfig), [gameWorldConfig]);
  const [fullName, setFullName] = useState(student.full_name);
  const [username, setUsername] = useState(student.username);
  const [bio, setBio] = useState(student.bio);
  const [targetUni, setTargetUni] = useState(student.target_university || '');
  const [targetDept, setTargetDept] = useState(student.target_department || '');
  const [targetScore, setTargetScore] = useState(student.target_score || '');
  const [examType, setExamType] = useState<ExamType>(student.exam_type);
  const [aytField, setAytField] = useState<AytField>(student.ayt_field || 'sayisal');
  const [visibility, setVisibility] = useState<ProfileVisibility>(student.visibility);
  const [leaderboardMode, setLeaderboardMode] = useState<LeaderboardVisibilityMode>(
    student.leaderboard_visibility ||
      student.visibility?.leaderboard_mode ||
      (student.visibility?.show_stats === false ? 'hidden' : 'hero_and_name')
  );

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [matchingCoach, setMatchingCoach] = useState(false);
  const [matchMessage, setMatchMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const levelInfo = useMemo(
    () => computeAcademicLevel(student.earned_xp_total),
    [student.earned_xp_total]
  );

  const approvedLogsCount = useMemo(
    () => studyLogs.filter((l) => l.review_status === 'Onaylandı').length,
    [studyLogs]
  );

  const activeFrame =
    COSMETIC_FRAMES.find((f) => f.id === equippedFrameId) || COSMETIC_FRAMES[0];
  const activeTitle =
    COSMETIC_TITLES.find((t) => t.id === equippedTitleId) || COSMETIC_TITLES[0];

  const academicBadges = useMemo(
    () =>
      evaluateAcademicBadges({
        studyLogs,
        proofs,
        pomodoroSessions,
        tasks: [],
        exams: [],
        streakDays: student.streak_days,
        earnedXpTotal: student.earned_xp_total,
        badgeCatalog: gw.badges,
        minPomodoroMinutes: gw.pomodoro.minValidMinutes,
      }),
    [
      studyLogs,
      proofs,
      pomodoroSessions,
      student.streak_days,
      student.earned_xp_total,
      gw.badges,
      gw.pomodoro.minValidMinutes,
    ]
  );

  const journeyTimeline = useMemo(() => {
    const items: Array<{
      id: string;
      date: string;
      title: string;
      detail: string;
      xpDelta?: number;
      kind: 'xp' | 'log' | 'proof';
    }> = [];

    xpTransactions
      .filter((t) => t.amount > 0)
      .slice(0, 10)
      .forEach((tx) => {
        items.push({
          id: `tx-${tx.id}`,
          date: (tx.created_at || '').slice(0, 10),
          title: tx.label.replace(/<!--mhfz_xp:[\s\S]*?-->/g, '').trim() || 'Doğrulanmış XP',
          detail: tx.reason || tx.source,
          xpDelta: tx.amount,
          kind: 'xp',
        });
      });

    studyLogs
      .filter((l) => l.review_status === 'Onaylandı')
      .slice(0, 6)
      .forEach((l) => {
        items.push({
          id: `log-${l.id}`,
          date: l.date,
          title: `Onaylı Çalışma: ${l.subject} — ${l.topic}`,
          detail: `${l.duration_minutes} dk · ${l.solved_questions} soru`,
          kind: 'log',
        });
      });

    proofs
      .filter((p) => p.status === 'Onaylandı')
      .slice(0, 6)
      .forEach((p) => {
        items.push({
          id: `prf-${p.id}`,
          date: p.date,
          title: `Onaylı Kanıt: ${p.title}`,
          detail: `${p.subject} · ${p.topic}`,
          kind: 'proof',
        });
      });

    return items.sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 10);
  }, [xpTransactions, studyLogs, proofs]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('invite');
    if (code && !isDemoSession && student.id) {
      setInviteCodeInput(code);
      confirmStudentCoachMatch(student.id, code).then((res) => {
        if (res.ok) {
          setMatchMessage({
            ok: true,
            text: `Koçunuz (${res.coach_name || 'Akademik Koç'}) ile başarıyla eşleştirildiniz!`,
          });
          onUpdateStudent({});
        } else {
          setMatchMessage({ ok: false, text: res.error || 'Eşleşme başarısız.' });
        }
      });
    }
  }, [student.id, isDemoSession]);

  const handleManualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCodeInput.trim()) return;
    if (isDemoSession) {
      setMatchMessage({ ok: true, text: 'Demo oturumunda örnek koçla eşleşildi.' });
      return;
    }
    setMatchingCoach(true);
    setMatchMessage(null);
    const res = await confirmStudentCoachMatch(student.id, inviteCodeInput);
    setMatchingCoach(false);
    if (res.ok) {
      setMatchMessage({
        ok: true,
        text: `Koçunuz (${res.coach_name || 'Akademik Koç'}) ile başarıyla eşleştirildiniz!`,
      });
    } else {
      setMatchMessage({
        ok: false,
        text: res.error || 'Geçersiz veya süresi dolmuş davet kodu.',
      });
    }
  };

  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState<'avatar' | 'cover' | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const [cropTarget, setCropTarget] = useState<'avatar' | 'cover'>('avatar');
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropModalOpen, setCropModalOpen] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelect = (target: 'avatar' | 'cover', file: File | undefined) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setStatusBanner({
        type: 'error',
        text: 'Desteklenmeyen dosya türü. Yalnızca PNG, JPG veya WebP yükleyebilirsiniz.',
      });
      return;
    }

    const limit = target === 'avatar' ? MAX_AVATAR_BYTES : MAX_COVER_BYTES;
    if (file.size > limit) {
      setStatusBanner({
        type: 'error',
        text: `Dosya boyutu çok büyük. Maksimum sınır ${target === 'avatar' ? '5 MB' : '8 MB'} olmalıdır.`,
      });
      return;
    }

    setStatusBanner(null);
    setCropTarget(target);
    setCropFile(file);
    setCropModalOpen(true);
  };

  const handleConfirmCrop = async (croppedFile: File, previewDataUrl: string) => {
    setCropModalOpen(false);
    setCropFile(null);
    setUploadingMedia(cropTarget);

    try {
      const uploadFile = await compressImageForUpload(croppedFile);
      const ext = getExtensionForMime(uploadFile.type);
      const bucket = cropTarget === 'avatar' ? 'avatars' : 'covers';
      const storagePath = `${student.id}/${cropTarget}_${Date.now()}.${ext}`;
      const uploadRes = await uploadImageToSupabaseBucket(bucket, storagePath, uploadFile);

      if (uploadRes.ok && uploadRes.publicUrl) {
        const patch =
          cropTarget === 'avatar'
            ? { avatar_url: uploadRes.publicUrl }
            : { cover_url: uploadRes.publicUrl };
        onUpdateStudent(patch);
        await syncAuthProfileMetadata(patch, isDemoSession);
        setStatusBanner({
          type: 'success',
          text: `${cropTarget === 'avatar' ? 'Profil fotoğrafı' : 'Kapak görseli'} kalıcı olarak yüklendi ve tüm ekranlarda güncellendi.`,
        });
      } else {
        const patch =
          cropTarget === 'avatar'
            ? { avatar_url: previewDataUrl }
            : { cover_url: previewDataUrl };
        onUpdateStudent(patch);
        setStatusBanner({
          type: 'warning',
          text: `${uploadRes.error || 'Storage yüklemesi yapılamadı.'} Oturum içi önizleme tüm bileşenlere uygulandı ancak kalıcı depolama için Supabase Storage bucket kurulumu beklenmektedir.`,
        });
      }
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleRemoveImage = (target: 'avatar' | 'cover') => {
    if (target === 'avatar') {
      onUpdateStudent({ avatar_url: '' });
    } else {
      onUpdateStudent({ cover_url: '' });
    }
    setStatusBanner({
      type: 'success',
      text: `${target === 'avatar' ? 'Profil fotoğrafı' : 'Kapak görseli'} kaldırıldı.`,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setStatusBanner(null);

    const nextVisibility: ProfileVisibility = {
      ...visibility,
      leaderboard_mode: leaderboardMode,
      show_stats: leaderboardMode !== 'hidden',
    };

    const updated: Partial<StudentProfile> = {
      full_name: fullName.trim(),
      username: username.trim().replace(/^@+/, ''),
      bio: bio.trim(),
      target_university: targetUni.trim(),
      target_department: targetDept.trim(),
      target_score: targetScore.trim(),
      exam_type: examType,
      ayt_field: examType === 'YKS' ? aytField : undefined,
      visibility: nextVisibility,
      leaderboard_visibility: leaderboardMode,
    };

    onUpdateStudent(updated);
    const syncRes = await syncAuthProfileMetadata(updated, isDemoSession);
    await syncHeroProfileToSupabase({
      userId: student.id,
      isDemoUser: isDemoSession,
      leaderboardVisibility: leaderboardMode,
      visibility: nextVisibility,
    });
    setSavingProfile(false);

    if (syncRes.ok && syncRes.persistedToAuth) {
      setStatusBanner({
        type: 'success',
        text: 'Profil bilgileriniz Supabase Auth hesabınıza kaydedildi ve tüm panellerde güncellendi.',
      });
    } else {
      setStatusBanner({
        type: syncRes.ok ? 'warning' : 'error',
        text:
          syncRes.message ||
          'Profil bilgileriniz oturum içinde güncellendi.',
      });
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 w-full overflow-x-hidden">
      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-start gap-2.5 ${
            statusBanner.type === 'success'
              ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 border-[#99F6E4] student-dark:border-emerald-500/30 text-[#0F766E] student-dark:text-emerald-300'
              : statusBanner.type === 'warning'
              ? 'bg-[#FFFBEB] student-dark:bg-amber-500/15 border-[#FDE68A] student-dark:border-amber-500/30 text-[#D97706] student-dark:text-amber-300'
              : 'bg-[#FEF2F2] student-dark:bg-rose-500/15 border-[#FECACA] student-dark:border-rose-500/30 text-[#DC2626] student-dark:text-rose-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Profile Hero Card with Cover Photo & Equipped Frame/Title */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden">
        <div className="relative h-40 sm:h-48 bg-[#F0FDFA] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700/60">
          {student.cover_url && (
            <img
              src={student.cover_url}
              alt="Kapak görseli"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}
          {student.cover_url && (
            <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/55 via-transparent to-transparent" />
          )}

          <div className="absolute top-3 right-3 flex items-center gap-2">
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                handleFileSelect('cover', e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingMedia === 'cover'}
              onClick={() => coverInputRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-white/90 student-dark:bg-[#0B1020]/90 hover:bg-white border border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-white text-xs font-semibold backdrop-blur-xs transition flex items-center gap-1.5"
            >
              {uploadingMedia === 'cover' ? (
                <Upload className="w-3.5 h-3.5 animate-spin text-[#0F766E] student-dark:text-sky-400" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
              )}
              {student.cover_url ? 'Kapağı Değiştir' : 'Kapak Yükle'}
            </button>
            {student.cover_url && (
              <button
                type="button"
                onClick={() => handleRemoveImage('cover')}
                className="p-1.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white transition"
                title="Kapak Görselini Kaldır"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-6 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10">
            <div className="flex items-end gap-4">
              <div className={`relative rounded-full p-0.5 bg-white student-dark:bg-[#0B1020] ${activeFrame.ringClass}`}>
                <UserAvatar
                  src={student.avatar_url}
                  name={student.full_name}
                  size="xl"
                  ringClassName="border-2 border-white student-dark:border-[#0B1020] shadow-lg"
                />
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelect('avatar', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="pt-12 sm:pt-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-bold text-[#111827] student-dark:text-white">
                    {student.full_name}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] student-dark:bg-sky-500/15 border border-[#99F6E4] student-dark:border-sky-500/30 text-[11px] font-bold text-[#0F766E] student-dark:text-sky-300">
                    {activeTitle.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                  <span>@{student.username}</span>
                  <span aria-hidden="true">·</span>
                  <span>{student.exam_type}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#D97706] student-dark:text-amber-400">
                    <LeagueCrestSvg leagueName={student.league} size="xs" />
                    {student.league} Ligi · Seviye {levelInfo.level}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingMedia === 'avatar'}
                onClick={() => avatarInputRef.current?.click()}
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-white text-xs font-semibold transition flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
                {student.avatar_url ? 'Fotoğrafı Değiştir' : 'Fotoğraf Yükle'}
              </button>
              {student.avatar_url && (
                <button
                  type="button"
                  onClick={() => handleRemoveImage('avatar')}
                  className="min-h-[38px] px-3 py-2 rounded-xl bg-[#FEF2F2] student-dark:bg-rose-500/15 hover:bg-[#FEE2E2] text-[#DC2626] student-dark:text-rose-300 text-xs font-semibold transition flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Kaldır
                </button>
              )}
            </div>
          </div>

          <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 mt-3">
            Desteklenen formatlar: PNG, JPG, WebP · Maksimum dosya boyutu: Profil 5 MB, Kapak 8 MB.
          </p>

          <div className="mt-5 pt-5 border-t border-[#E5E7EB] student-dark:border-slate-700/60 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold text-[#6B7280] student-dark:text-slate-400 mb-2 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#D97706] student-dark:text-amber-400" /> Başarılarım
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-[#111827] student-dark:text-slate-200 font-medium">
                {student.achievements.map((ach, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1">
                    <Trophy className="w-3 h-3 text-[#D97706] student-dark:text-amber-400" /> {ach}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#6B7280] student-dark:text-slate-400 mb-2">
                Lig ve XP Özeti
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                <div>
                  <span className="text-[#6B7280] student-dark:text-slate-400">Kalıcı: </span>
                  <strong className="text-[#111827] student-dark:text-white">
                    {student.earned_xp_total.toLocaleString('tr-TR')} XP
                  </strong>
                </div>
                <div>
                  <span className="text-[#6B7280] student-dark:text-slate-400">Harcanabilir: </span>
                  <strong className="text-[#0F766E] student-dark:text-sky-400">
                    {student.xp.toLocaleString('tr-TR')} XP
                  </strong>
                </div>
                <div>
                  <span className="text-[#6B7280] student-dark:text-slate-400">Haftalık: </span>
                  <strong className="text-[#0F766E] student-dark:text-emerald-400">
                    {student.weekly_xp.toLocaleString('tr-TR')} XP
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* AKADEMİK KARAKTER ÖZELLEŞTİRME */}
      {onEquipCosmetic && (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-3">
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-[#D97706] student-dark:text-amber-400" />
              <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
                Akademik Karakter Özelleştirme
              </h4>
            </div>
            <span className="text-xs font-semibold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
              Seviye {levelInfo.level} · {student.streak_days} Gün Seri · {approvedLogsCount} Onaylı Kayıt
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Avatar Frames */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#111827] student-dark:text-slate-200">
                Avatar Çerçeveleri
              </div>
              <div className="space-y-2">
                {COSMETIC_FRAMES.map((frame) => {
                  const unlocked =
                    levelInfo.level >= frame.requiredLevel ||
                    (frame.requiredStreak ? student.streak_days >= frame.requiredStreak : false);
                  const equipped = equippedFrameId === frame.id;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() =>
                        onEquipCosmetic({ frameId: frame.id, titleId: equippedTitleId })
                      }
                      className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition ${
                        equipped
                          ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 border-[#0F766E] student-dark:border-sky-400'
                          : unlocked
                          ? 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-[#0F766E]'
                          : 'bg-[#F9FAFB]/60 student-dark:bg-[#0F1629] border-[#E5E7EB] student-dark:border-slate-800 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-7 h-7 rounded-full bg-slate-200 student-dark:bg-slate-700 shrink-0 ${frame.ringClass}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#111827] student-dark:text-white truncate">
                            {frame.label}
                          </div>
                          <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                            {frame.description}
                          </div>
                        </div>
                      </div>
                      {equipped ? (
                        <span className="text-[11px] font-bold text-[#0F766E] student-dark:text-sky-300 shrink-0">
                          Kuşanıldı
                        </span>
                      ) : unlocked ? (
                        <span className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-300 shrink-0">
                          Seç
                        </span>
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Academic Titles */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#111827] student-dark:text-slate-200">
                Akademik Ünvanlar
              </div>
              <div className="space-y-2">
                {COSMETIC_TITLES.map((title) => {
                  const unlocked =
                    levelInfo.level >= title.requiredLevel ||
                    (title.requiredApprovedLogs
                      ? approvedLogsCount >= title.requiredApprovedLogs
                      : false);
                  const equipped = equippedTitleId === title.id;
                  return (
                    <button
                      key={title.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() =>
                        onEquipCosmetic({ frameId: equippedFrameId, titleId: title.id })
                      }
                      className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition ${
                        equipped
                          ? 'bg-[#FFFBEB] student-dark:bg-amber-500/15 border-[#D97706] student-dark:border-amber-400'
                          : unlocked
                          ? 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-[#D97706]'
                          : 'bg-[#F9FAFB]/60 student-dark:bg-[#0F1629] border-[#E5E7EB] student-dark:border-slate-800 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#111827] student-dark:text-white truncate">
                          {title.label}
                        </div>
                        <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                          {title.description}
                        </div>
                      </div>
                      {equipped ? (
                        <span className="text-[11px] font-bold text-[#D97706] student-dark:text-amber-300 shrink-0">
                          Aktif Ünvan
                        </span>
                      ) : unlocked ? (
                        <span className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-300 shrink-0">
                          Kuşan
                        </span>
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BAŞARIM GALERİSİ */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#0F766E] student-dark:text-sky-400" />
            <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
              Başarım Galerisi
            </h4>
          </div>
          <span className="text-xs font-semibold text-[#0F766E] student-dark:text-emerald-400 tabular-nums">
            {academicBadges.filter((b) => b.status === 'earned').length} / {academicBadges.length} Kazanıldı
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {academicBadges.map((badge) => {
            const pct = Math.min(100, Math.round((badge.progressCurrent / Math.max(1, badge.progressTarget)) * 100));
            return (
              <div
                key={badge.id}
                className={`p-4 rounded-xl border space-y-2 ${
                  badge.status === 'earned'
                    ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/10 border-[#99F6E4] student-dark:border-emerald-500/30'
                    : badge.status === 'in_progress'
                    ? 'bg-[#F9FAFB] student-dark:bg-[#1D2742] border-[#E5E7EB] student-dark:border-slate-700/60'
                    : 'bg-[#F9FAFB]/60 student-dark:bg-[#0F1629] border-[#E5E7EB] student-dark:border-slate-800 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[#111827] student-dark:text-white truncate block">
                      {badge.title}
                    </span>
                    {badge.rarity && (
                      <span className="text-[10px] font-semibold text-[#6B7280] student-dark:text-slate-400">
                        {BADGE_RARITY_LABELS[badge.rarity]}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                      badge.status === 'earned'
                        ? 'bg-[#0F766E] text-white'
                        : badge.status === 'in_progress'
                        ? 'bg-[#FFFBEB] student-dark:bg-amber-500/15 text-[#D97706] student-dark:text-amber-300'
                        : 'bg-[#E5E7EB] student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-400'
                    }`}
                  >
                    {badge.status === 'earned'
                      ? 'Kazanıldı'
                      : badge.status === 'in_progress'
                      ? 'İlerliyor'
                      : 'Kilitli'}
                  </span>
                </div>
                <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 leading-snug">
                  {badge.description}
                </p>
                <div className="space-y-1">
                  <div className="w-full h-1.5 rounded-full bg-white student-dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F766E] student-dark:bg-sky-400"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                    <span>
                      {badge.progressCurrent} / {badge.progressTarget}
                    </span>
                    {badge.xpReward > 0 && <span>+{badge.xpReward} XP</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ÖĞRENCİ GELİŞİM YOLCULUĞU ZAMAN ÇİZELGESİ */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-3">
          <History className="w-5 h-5 text-[#0F766E] student-dark:text-sky-400" />
          <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
            Öğrenci Gelişim Yolculuğu
          </h4>
        </div>

        {journeyTimeline.length === 0 ? (
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Onaylanan çalışma kayıtların, kanıtların ve doğrulanmış XP kazanımların kronolojik olarak burada listelenir.
          </p>
        ) : (
          <div className="space-y-2">
            {journeyTimeline.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#111827] student-dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 truncate">
                    {item.date} · {item.detail}
                  </div>
                </div>
                {typeof item.xpDelta === 'number' && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#FFFBEB] student-dark:bg-amber-500/15 text-[#D97706] student-dark:text-amber-300 font-bold tabular-nums shrink-0">
                    +{item.xpDelta} XP
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Coach Matching Center Card */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-3">
          <GraduationCap className="w-5 h-5 text-[#0F766E] student-dark:text-sky-400" />
          <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
            Akademik Koç Eşleşme Merkezi
          </h4>
        </div>

        {matchMessage && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold ${
              matchMessage.ok
                ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 border-[#99F6E4] student-dark:border-emerald-500/30 text-[#0F766E] student-dark:text-emerald-300'
                : 'bg-[#FEF2F2] student-dark:bg-rose-500/15 border-[#FECACA] student-dark:border-rose-500/30 text-[#DC2626] student-dark:text-rose-300'
            }`}
          >
            {matchMessage.text}
          </div>
        )}

        <form onSubmit={handleManualMatch} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={inviteCodeInput}
            onChange={(e) => setInviteCodeInput(e.target.value)}
            placeholder="Koçunuzdan aldığınız davet kodunu girin (Örn: MHF-XXXXXX)"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-[#F9FAFB] student-dark:bg-[#1D2742] text-xs font-mono text-[#111827] student-dark:text-white focus:border-[#0F766E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={matchingCoach || !inviteCodeInput.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] student-dark:bg-sky-500 student-dark:hover:bg-sky-400 student-dark:text-slate-950 text-white font-semibold text-xs transition disabled:opacity-60 whitespace-nowrap"
          >
            {matchingCoach ? 'Eşleştiriliyor...' : 'Koçumla Eşleş'}
          </button>
        </form>
        <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
          Koçunuzun size ilettiği özel davet kodunu girerek 360° takip ve ödev sistemine anında bağlanabilirsiniz.
        </p>
      </div>

      {/* Edit Profile Form */}
      <form
        onSubmit={handleSave}
        className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 sm:p-6 border border-[#E5E7EB] student-dark:border-slate-700/60 space-y-6"
      >
        <h4 className="font-bold text-base text-[#111827] student-dark:text-white border-b border-[#E5E7EB] student-dark:border-slate-700/60 pb-3">
          Kişisel Bilgiler ve Akademik Hedefler
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Ad Soyad
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#1D2742] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827] student-dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Kullanıcı Adı
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#1D2742] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827] student-dark:text-white"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Biyografi
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Çalışma hedeflerinizi ve motivasyonunuzu yazın..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#1D2742] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827] student-dark:text-white resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Hedef Sınav Türü
            </label>
            <select
              value={examType}
              onChange={(e) => setExamType(e.target.value as ExamType)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 focus:border-[#0F766E] focus:outline-none text-sm bg-white student-dark:bg-[#1D2742] text-[#111827] student-dark:text-white"
            >
              <option value="YKS">YKS (TYT - AYT)</option>
              <option value="LGS">LGS</option>
              <option value="KPSS">KPSS</option>
            </select>
          </div>

          {examType === 'YKS' && (
            <div>
              <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
                AYT Alanı
              </label>
              <select
                value={aytField}
                onChange={(e) => setAytField(e.target.value as AytField)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 focus:border-[#0F766E] focus:outline-none text-sm bg-white student-dark:bg-[#1D2742] text-[#111827] student-dark:text-white"
              >
                <option value="sayisal">Sayısal (MF)</option>
                <option value="esit_agirlik">Eşit Ağırlık (TM)</option>
                <option value="sozel">Sözel (TS)</option>
                <option value="dil">Yabancı Dil (YDT)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Hedef Üniversite / Okul
            </label>
            <input
              type="text"
              value={targetUni}
              onChange={(e) => setTargetUni(e.target.value)}
              placeholder="Örn: Boğaziçi Üniversitesi"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#1D2742] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827] student-dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Hedef Bölüm / Kurum
            </label>
            <input
              type="text"
              value={targetDept}
              onChange={(e) => setTargetDept(e.target.value)}
              placeholder="Örn: Bilgisayar Mühendisliği"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#1D2742] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827] student-dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1.5">
              Hedef Puan / Net / Sıralama
            </label>
            <input
              type="text"
              value={targetScore}
              onChange={(e) => setTargetScore(e.target.value)}
              placeholder="Örn: 510 Puan / 105 TYT Net"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60 bg-white student-dark:bg-[#1D2742] focus:border-[#0F766E] focus:outline-none text-sm text-[#111827] student-dark:text-white"
            />
          </div>
        </div>

        {/* Visibility Settings */}
        <div className="pt-4 border-t border-[#E5E7EB] student-dark:border-slate-700/60 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#111827] student-dark:text-white">
            <Shield className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
            Gizlilik ve Görünürlük Ayarları
          </div>

          <div className="space-y-2.5 text-sm">
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 cursor-pointer">
              <div>
                <div className="font-semibold text-xs text-[#111827] student-dark:text-white">
                  Hedef Okul & Bölüm Bilgisi Görünürlüğü
                </div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                  Akademik koçunuz ve lig profil kartınız hedef bölümünüzü görebilir.
                </div>
              </div>
              <input
                type="checkbox"
                checked={visibility.show_target}
                onChange={(e) =>
                  setVisibility((v) => ({ ...v, show_target: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0F766E]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-3 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 cursor-pointer">
              <div>
                <div className="font-semibold text-xs text-[#111827] student-dark:text-white">
                  Frekans'ta Çalışma Aktivitesi Paylaşımı
                </div>
                <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                  Kapalı olduğunda çalışma saatleriniz ve deneme sonuçlarınız kesinlikle sosyal akışta paylaşılmaz.
                </div>
              </div>
              <input
                type="checkbox"
                checked={visibility.show_activity_on_frekans}
                onChange={(e) =>
                  setVisibility((v) => ({
                    ...v,
                    show_activity_on_frekans: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0F766E]"
              />
            </label>

            {gw.rankingRules.allowStudentPrivacyOptOut !== false && (
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 space-y-2.5">
                <div>
                  <div className="font-semibold text-xs text-[#111827] student-dark:text-white">
                    Kahramanım Sıralamalarda Görünsün (Lig &amp; Liderlik Gizliliği)
                  </div>
                  <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">
                    Gerçek profil fotoğrafın ve e-posta/telefon bilgilerin diğer öğrencilere hiçbir zaman gösterilmez. Yalnızca kahraman portreni nasıl paylaşacağını seçebilirsin.
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      id: 'hero_and_name' as LeaderboardVisibilityMode,
                      title: 'Kahraman ve Kahraman İsmi',
                      desc: 'Kahraman avatarın ve kahraman ismin sıralamada görünür.',
                    },
                    {
                      id: 'alias_only' as LeaderboardVisibilityMode,
                      title: 'Sadece Takma Ad + Kahraman',
                      desc: 'Gerçek adın gizlenir; kahraman/kullanıcı takma adın gösterilir.',
                    },
                    {
                      id: 'anonymous' as LeaderboardVisibilityMode,
                      title: 'Anonim Kahraman Modu',
                      desc: 'Maskeli şövalye simgesi ve Gizli Kahraman #XXXX olarak listelenirsin.',
                    },
                    {
                      id: 'hidden' as LeaderboardVisibilityMode,
                      title: 'Gizle (Listede Görünme)',
                      desc: 'Diğer öğrencilere görünmezsin; yalnızca kendi sıranı ve koçunu görürsün.',
                    },
                  ].map((opt) => {
                    const selected = leaderboardMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setLeaderboardMode(opt.id);
                          setVisibility((v) => ({
                            ...v,
                            leaderboard_mode: opt.id,
                            show_stats: opt.id !== 'hidden',
                          }));
                        }}
                        className={`text-left p-2.5 rounded-xl border transition ${
                          selected
                            ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 border-[#0F766E] student-dark:border-sky-400 ring-1 ring-[#0F766E]/30'
                            : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60 hover:border-[#99F6E4]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[#111827] student-dark:text-white">
                          {opt.title}
                        </div>
                        <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-[#E5E7EB] student-dark:border-slate-700/60 flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="w-full sm:w-auto min-h-[44px] px-6 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] student-dark:bg-sky-500 student-dark:hover:bg-sky-400 student-dark:text-slate-950 text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
          </button>
        </div>
      </form>

      {/* Crop Modal */}
      <ImageCropModal
        isOpen={cropModalOpen}
        file={cropFile}
        aspect={cropTarget}
        onClose={() => {
          setCropModalOpen(false);
          setCropFile(null);
        }}
        onConfirmCrop={handleConfirmCrop}
      />
    </div>
  );
}
