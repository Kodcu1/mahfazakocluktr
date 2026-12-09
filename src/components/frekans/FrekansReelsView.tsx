import { useState, useRef, useEffect } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  ChevronUp,
  ChevronDown,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Plus,
  X,
  BadgeCheck,
  AlertTriangle,
  Film,
  Image as ImageIcon,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import {
  FrekansComment,
  FrekansExploreCategory,
  FrekansReel,
  FrekansUser,
  StudentProfile,
} from '../../types';
import { StudySubjectDefinition } from '../../config/exams';
import { UserAvatar } from '../UserAvatar';
import {
  cleanupUploadedStorageUrls,
  PersistResult,
} from '../../services/supabasePersistence';
import {
  formatCategorizedMediaError,
  MAX_FREKANS_MEDIA_BYTES,
  uploadValidatedFrekansFile,
  validateFrekansMediaFile,
} from '../../services/frekansMediaTransaction';
import { registerPlayingVideo, releasePlayingVideo } from './videoCoordinator';

interface FrekansReelsViewProps {
  reels: FrekansReel[];
  activeIdx: number;
  onChangeIdx: (idx: number) => void;
  student: StudentProfile;
  isLiveMode?: boolean;
  reelsSchemaAvailable?: boolean;
  reelsError?: string | null;
  onRetryReels?: () => void;
  usersMap: Record<string, FrekansUser>;
  subjects: StudySubjectDefinition[];
  comments: FrekansComment[];
  onOpenProfile: (userId: string) => void;
  onToggleLikeReel: (reelId: string) => void;
  onToggleSaveReel: (reelId: string) => void;
  onShareReel: (reel: FrekansReel) => void;
  onAddReelComment: (reelId: string, text: string) => void;
  onCreateReel: (
    reel: FrekansReel,
    newlyUploadedUrls?: string[]
  ) => Promise<PersistResult | boolean> | PersistResult | boolean | void;
  onDeleteReel?: (reel: FrekansReel) => Promise<boolean>;
}

const REEL_CATEGORIES: FrekansExploreCategory[] = [
  'Sınav hazırlığı',
  'Eğitim',
  'Bilim',
  'Tarih',
  'Teknoloji',
  'Psikoloji',
  'Kitaplar',
  'Öğrenci yaşamı',
];

export function FrekansReelsView({
  reels,
  activeIdx,
  onChangeIdx,
  student,
  isLiveMode = false,
  reelsSchemaAvailable = true,
  reelsError = null,
  onRetryReels,
  usersMap,
  subjects,
  comments,
  onOpenProfile,
  onToggleLikeReel,
  onToggleSaveReel,
  onShareReel,
  onAddReelComment,
  onCreateReel,
  onDeleteReel,
}: FrekansReelsViewProps) {
  const [autoPlay, setAutoPlay] = useState(true);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [playerMediaError, setPlayerMediaError] = useState(false);
  const [confirmDeleteReel, setConfirmDeleteReel] = useState(false);
  const [deletingReel, setDeletingReel] = useState(false);

  // Reel creator modal state
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [durationLabel, setDurationLabel] = useState('0:30');
  const [caption, setCaption] = useState('');
  const [subjectTag, setSubjectTag] = useState(subjects[0]?.name || 'Matematik');
  const [category, setCategory] = useState<FrekansExploreCategory>('Sınav hazırlığı');
  const [hashtagsRaw, setHashtagsRaw] = useState('YKS2026, Reels');
  const [taggedRaw, setTaggedRaw] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoFileRef = useRef<HTMLInputElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const videoObjectUrlRef = useRef<string | null>(null);
  const coverObjectUrlRef = useRef<string | null>(null);

  const revokeVideoPreview = () => {
    if (videoObjectUrlRef.current) {
      URL.revokeObjectURL(videoObjectUrlRef.current);
      videoObjectUrlRef.current = null;
    }
  };

  const revokeCoverPreview = () => {
    if (coverObjectUrlRef.current) {
      URL.revokeObjectURL(coverObjectUrlRef.current);
      coverObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeVideoPreview();
      revokeCoverPreview();
    };
  }, []);

  const activeReel = reels[activeIdx] || null;

  useEffect(() => {
    setPlayerMediaError(false);
    setConfirmDeleteReel(false);
    const el = videoRef.current;
    return () => {
      releasePlayingVideo(el);
    };
  }, [activeReel?.id]);
  const activeAuthor = activeReel ? usersMap[activeReel.author_id] : undefined;
  const reelComments = activeReel
    ? comments.filter((c) => c.target_id === activeReel.id && !c.hidden_by_owner)
    : [];

  const handleTogglePlay = () => {
    const next = !playing;
    setPlaying(next);
    if (videoRef.current) {
      if (next) videoRef.current.play().catch(() => {});
      else videoRef.current.pause();
    }
  };

  const handleVideoFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const check = validateFrekansMediaFile(file, 'video_mp4_only', MAX_FREKANS_MEDIA_BYTES);
    if (!check.ok) {
      setErrorMsg(check.error || 'Reels için yalnızca MP4 video formatı desteklenir.');
      return;
    }

    const localObjUrl = URL.createObjectURL(file);

    // Read real video duration (max 90 seconds)
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = localObjUrl;
    let durationExceeded = false;
    await new Promise<void>((resolve) => {
      probe.onloadedmetadata = () => {
        const secs = Math.round(probe.duration || 0);
        if (secs > 90) {
          durationExceeded = true;
          setErrorMsg('Reels video süresi en fazla 90 saniye olabilir.');
        } else {
          const m = Math.floor(secs / 60);
          const s = String(secs % 60).padStart(2, '0');
          setDurationLabel(`${m}:${s}`);
        }
        resolve();
      };
      probe.onerror = () => resolve();
    });

    if (durationExceeded) {
      URL.revokeObjectURL(localObjUrl);
      return;
    }

    revokeVideoPreview();
    videoObjectUrlRef.current = localObjUrl;
    setVideoFile(file);
    setVideoUrl(localObjUrl);
  };

  const handleCoverFile = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const check = validateFrekansMediaFile(file, 'image_only', MAX_FREKANS_MEDIA_BYTES);
    if (!check.ok) {
      setErrorMsg(check.error || 'Kapak görseli için JPEG, PNG veya WebP seçin.');
      return;
    }
    revokeCoverPreview();
    const localCoverUrl = URL.createObjectURL(file);
    coverObjectUrlRef.current = localCoverUrl;
    setCoverFile(file);
    setCoverUrl(localCoverUrl);
  };

  const resetCreatorAndClose = () => {
    revokeVideoPreview();
    revokeCoverPreview();
    setVideoFile(null);
    setCoverFile(null);
    setVideoUrl('');
    setCoverUrl('');
    setCaption('');
    setTaggedRaw('');
    setErrorMsg(null);
    setCreatorOpen(false);
  };

  const publishReelAttempt = async () => {
    if (uploading || submitting) return;
    setErrorMsg(null);
    if (!videoFile && !videoUrl) {
      setErrorMsg('Lütfen en fazla 20 MB boyutunda bir MP4 Reels videosu seçin.');
      return;
    }
    if (!caption.trim()) {
      setErrorMsg('Lütfen video açıklaması yazın.');
      return;
    }

    let finalVideoUrl = videoUrl;
    let finalCoverUrl = coverUrl;
    const newlyUploadedUrls: string[] = [];

    if (videoFile) {
      setUploading(true);
      try {
        const videoRes = await uploadValidatedFrekansFile({
          file: videoFile,
          userId: student.id,
          folder: 'reels',
          scope: 'video_mp4_only',
          maxBytes: MAX_FREKANS_MEDIA_BYTES,
          isLiveMode,
        });
        if (!videoRes.ok || !videoRes.url) {
          setErrorMsg(formatCategorizedMediaError(videoRes.stage, videoRes.error));
          return;
        }
        finalVideoUrl = videoRes.url;
        if (videoRes.uploadedStorageUrl) {
          newlyUploadedUrls.push(videoRes.uploadedStorageUrl);
        }

        if (coverFile) {
          const coverRes = await uploadValidatedFrekansFile({
            file: coverFile,
            userId: student.id,
            folder: 'reel-covers',
            scope: 'image_only',
            maxBytes: MAX_FREKANS_MEDIA_BYTES,
            isLiveMode,
          });
          if (!coverRes.ok || !coverRes.url) {
            if (isLiveMode && newlyUploadedUrls.length > 0) {
              await cleanupUploadedStorageUrls(newlyUploadedUrls, 'Frekans Reels Video');
            }
            setErrorMsg(formatCategorizedMediaError(coverRes.stage, coverRes.error));
            return;
          }
          finalCoverUrl = coverRes.url;
          if (coverRes.uploadedStorageUrl) {
            newlyUploadedUrls.push(coverRes.uploadedStorageUrl);
          }
        }
      } finally {
        setUploading(false);
      }
    }

    const newReel: FrekansReel = {
      id: `rl-${Date.now()}`,
      author_id: student.id,
      author_name: student.full_name,
      author_username: student.username,
      author_avatar: student.avatar_url,
      author_verified: student.verified,
      video_url: finalVideoUrl,
      cover_url: finalCoverUrl || undefined,
      poster_gradient: 'from-[#111827] via-[#115E59] to-[#0F766E]',
      caption: caption.trim(),
      subject_tag: subjectTag,
      category,
      hashtags: hashtagsRaw
        .split(',')
        .map((s) => s.trim().replace(/^#/, ''))
        .filter(Boolean),
      tagged_usernames: taggedRaw
        .split(',')
        .map((s) => s.trim().replace(/^@/, ''))
        .filter(Boolean),
      duration_label: durationLabel,
      likes_count: 0,
      liked_by_me: false,
      saved_by_me: false,
      comments_count: 0,
      shares_count: 0,
    };

    setSubmitting(true);
    try {
      const result = await onCreateReel(newReel, newlyUploadedUrls);
      if (result === false) {
        setErrorMsg('Veritabanı Kayıt Hatası: Reels videosu kaydedilemedi. Lütfen tekrar deneyin.');
        return;
      }
      if (typeof result === 'object' && result !== null && !result.ok) {
        setErrorMsg(formatCategorizedMediaError(result.stage || 'database', result.error));
        return;
      }
      resetCreatorAndClose();
      onChangeIdx(0);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    await publishReelAttempt();
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-[#111827]">Frekans Reels</h3>
          <p className="text-xs text-[#6B7280]">
            Dikey kısa çalışma ve motivasyon videoları
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#6B7280] px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] cursor-pointer">
            <input
              type="checkbox"
              checked={autoPlay}
              onChange={(e) => setAutoPlay(e.target.checked)}
              className="accent-[#0F766E]"
            />
            Otomatik Oynat
          </label>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setCreatorOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" /> Reels Oluştur
          </button>
        </div>
      </div>

      {isLiveMode && (!reelsSchemaAvailable || reelsError) && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-3 flex items-center justify-between gap-2.5 text-xs text-[#DC2626]">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">
              {reelsError ||
                'Reels tablosu (frekans_reels) veya erişim izinleri hazır olmadığından videolar yüklenemedi.'}
            </span>
          </div>
          {onRetryReels && (
            <button
              type="button"
              onClick={onRetryReels}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] font-semibold flex items-center gap-1 shrink-0"
            >
              <RefreshCw className="w-3 h-3" /> Yenile
            </button>
          )}
        </div>
      )}

      {/* Vertical Player Container */}
      {!activeReel ? (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-sm text-[#6B7280]">
          Henüz Reels videosu yok. İlk videoyu sen paylaşabilirsin.
        </div>
      ) : (
        <div className="flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-5">
          {/* 9:16 Vertical Stage */}
          <div className="w-full max-w-[380px] relative aspect-[9/15] rounded-3xl overflow-hidden bg-[#111827] shadow-xl border border-[#E5E7EB] flex flex-col justify-between text-white">
            {playerMediaError ? (
              <div
                className={`absolute inset-0 bg-gradient-to-br ${activeReel.poster_gradient} flex flex-col items-center justify-center p-6 text-center gap-3 z-10`}
              >
                <AlertTriangle className="w-7 h-7 text-white/85" />
                <span className="text-xs font-semibold text-white/90">Reels medyası yüklenemedi</span>
                <button
                  type="button"
                  onClick={() => {
                    setPlayerMediaError(false);
                    window.setTimeout(() => {
                      videoRef.current?.load();
                    }, 0);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Tekrar Dene
                </button>
              </div>
            ) : activeReel.video_url ? (
              <video
                ref={videoRef}
                key={activeReel.id}
                src={activeReel.video_url}
                poster={activeReel.cover_url}
                preload="metadata"
                autoPlay={autoPlay}
                loop
                muted={muted}
                playsInline
                onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                onPause={(e) => releasePlayingVideo(e.currentTarget)}
                onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                onError={() => setPlayerMediaError(true)}
                onClick={handleTogglePlay}
                className="absolute inset-0 w-full h-full object-cover cursor-pointer"
              />
            ) : activeReel.cover_url ? (
              <img
                src={activeReel.cover_url}
                alt={activeReel.caption}
                referrerPolicy="no-referrer"
                onError={() => setPlayerMediaError(true)}
                onClick={handleTogglePlay}
                className="absolute inset-0 w-full h-full object-cover cursor-pointer"
              />
            ) : (
              <div
                onClick={handleTogglePlay}
                className={`absolute inset-0 bg-gradient-to-br ${activeReel.poster_gradient} cursor-pointer`}
              />
            )}

            {/* Top Gradient Scrim */}
            <div className="relative z-10 p-4 bg-gradient-to-b from-black/70 via-black/30 to-transparent flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onOpenProfile(activeReel.author_id)}
                className="flex items-center gap-2.5 text-left min-w-0"
              >
                <UserAvatar
                  src={activeAuthor?.avatar_url ?? activeReel.author_avatar}
                  name={activeAuthor?.full_name ?? activeReel.author_name}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-bold">
                    <span className="truncate">{activeAuthor?.full_name ?? activeReel.author_name}</span>
                    {(activeAuthor?.verified ?? activeReel.author_verified) && (
                      <BadgeCheck className="w-3.5 h-3.5 text-[#0F766E]" />
                    )}
                  </div>
                  <div className="text-[11px] text-white/75 truncate">
                    @{activeAuthor?.username ?? activeReel.author_username}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeReel.author_id === student.id && onDeleteReel && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteReel((prev) => !prev)}
                    title="Reels Videosunu Sil"
                    aria-label="Reels Videosunu Sil"
                    className="p-2 rounded-full bg-[#DC2626]/80 hover:bg-[#DC2626] text-white transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMuted(!muted)}
                  aria-label={muted ? 'Sesi Aç' : 'Sesi Kapat'}
                  className="p-2 rounded-full bg-black/45 hover:bg-black/65"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <span className="text-[11px] font-mono tabular-nums bg-black/45 px-2 py-1 rounded-lg">
                  {activeReel.duration_label}
                </span>
              </div>
            </div>

            {confirmDeleteReel && activeReel.author_id === student.id && onDeleteReel && (
              <div className="relative z-20 mx-4 p-3 rounded-xl bg-[#111827]/95 border border-white/15 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">Reels kalıcı olarak silinsin mi?</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={deletingReel}
                    onClick={() => setConfirmDeleteReel(false)}
                    className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={deletingReel}
                    onClick={async () => {
                      setDeletingReel(true);
                      const ok = await onDeleteReel(activeReel);
                      setDeletingReel(false);
                      setConfirmDeleteReel(false);
                      if (ok && activeIdx > 0) {
                        onChangeIdx(Math.max(0, activeIdx - 1));
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold disabled:opacity-60"
                  >
                    {deletingReel ? 'Siliniyor...' : 'Evet, Sil'}
                  </button>
                </div>
              </div>
            )}

            {/* Center Play Button */}
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={playing ? 'Duraklat' : 'Oynat'}
              className="relative z-10 mx-auto w-14 h-14 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xs flex items-center justify-center transition"
            >
              {playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
            </button>

            {/* Bottom Scrim Info + Vertical Actions */}
            <div className="relative z-10 p-4 bg-gradient-to-t from-black/85 via-black/50 to-transparent flex items-end justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="text-[11px] font-semibold text-[#99F6E4]">
                  {activeReel.subject_tag} · {activeReel.hashtags.map((h) => `#${h}`).join(' ')}
                </div>
                <p className="text-xs leading-relaxed text-white line-clamp-3">
                  {activeReel.caption}
                </p>
              </div>

              <div className="flex flex-col items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleLikeReel(activeReel.id)}
                  className="flex flex-col items-center gap-0.5 text-xs"
                >
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      activeReel.liked_by_me ? 'bg-[#DC2626] text-white' : 'bg-black/45 text-white'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${activeReel.liked_by_me ? 'fill-current' : ''}`} />
                  </div>
                  <span className="text-[11px] tabular-nums">{activeReel.likes_count}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentsOpen(!commentsOpen)}
                  className="flex flex-col items-center gap-0.5 text-xs"
                >
                  <div className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] tabular-nums">{reelComments.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleSaveReel(activeReel.id)}
                  className="flex flex-col items-center gap-0.5 text-xs"
                >
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      activeReel.saved_by_me ? 'bg-[#0F766E] text-white' : 'bg-black/45 text-white'
                    }`}
                  >
                    <Bookmark className={`w-5 h-5 ${activeReel.saved_by_me ? 'fill-current' : ''}`} />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onShareReel(activeReel)}
                  className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Side Controls & Reel Comments */}
          <div className="w-full max-w-[380px] flex flex-col justify-between gap-4">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#6B7280] tabular-nums">
                Reel {activeIdx + 1} / {reels.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeIdx === 0}
                  onClick={() => onChangeIdx(Math.max(0, activeIdx - 1))}
                  className="px-3 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] disabled:opacity-40 text-xs font-semibold flex items-center gap-1 transition"
                >
                  <ChevronUp className="w-4 h-4" /> Önceki
                </button>
                <button
                  type="button"
                  disabled={activeIdx >= reels.length - 1}
                  onClick={() => onChangeIdx(Math.min(reels.length - 1, activeIdx + 1))}
                  className="px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white disabled:opacity-40 text-xs font-semibold flex items-center gap-1 transition"
                >
                  <ChevronDown className="w-4 h-4" /> Sonraki
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex-1 flex flex-col max-h-[420px]">
              <h4 className="font-bold text-sm text-[#111827] pb-2.5 border-b border-[#E5E7EB]">
                Reels Yorumları ({reelComments.length})
              </h4>

              <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
                {reelComments.length === 0 ? (
                  <p className="text-xs text-[#6B7280] text-center py-8">
                    Henüz yorum yok. İlk yorumu ekle.
                  </p>
                ) : (
                  reelComments.map((c) => (
                    <div key={c.id} className="text-xs flex items-start gap-2">
                      <UserAvatar src={c.author_avatar} name={c.author_name} size="xs" />
                      <div className="min-w-0">
                        <span className="font-bold text-[#111827] mr-1.5">@{c.author_username}</span>
                        <span className="text-[#111827]/85">{c.text}</span>
                        <div className="text-[10px] text-[#6B7280] mt-0.5">{c.created_at}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commentInput.trim()) return;
                  onAddReelComment(activeReel.id, commentInput.trim());
                  setCommentInput('');
                }}
                className="pt-2.5 border-t border-[#E5E7EB] flex gap-2"
              >
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Reels'e yorum yaz..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!commentInput.trim()}
                  className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold disabled:opacity-40 transition"
                >
                  Gönder
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Reel Creator Modal */}
      {creatorOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <div>
                <h4 className="font-bold text-base">Yeni Reels Videosu Paylaş</h4>
                <p className="text-[11px] text-white/70">
                  Yalnızca MP4 · En fazla 20 MB ve 90 saniye
                </p>
              </div>
              <button
                type="button"
                disabled={uploading || submitting}
                onClick={() => setCreatorOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePublishReel} className="p-5 space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span className="break-words">{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    disabled={uploading || submitting}
                    onClick={() => void publishReelAttempt()}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" /> Tekrar Dene
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <input
                    ref={videoFileRef}
                    type="file"
                    accept="video/mp4"
                    className="hidden"
                    onChange={(e) => {
                      void handleVideoFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploading || submitting}
                    onClick={() => videoFileRef.current?.click()}
                    className="w-full py-3.5 px-3 rounded-xl border-2 border-dashed border-[#0F766E] bg-[#F0FDFA] hover:bg-[#F0FDFA] text-xs font-semibold text-[#0F766E] flex items-center justify-center gap-1.5 transition disabled:opacity-60"
                  >
                    <Film className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {uploading
                        ? 'Yükleniyor...'
                        : videoFile
                        ? `${videoFile.name} (${durationLabel})`
                        : 'MP4 Video Seç'}
                    </span>
                  </button>
                </div>

                <div>
                  <input
                    ref={coverFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleCoverFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => coverFileRef.current?.click()}
                    className="w-full py-3.5 px-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-xs font-semibold text-[#111827] flex items-center justify-center gap-1.5 transition"
                  >
                    <ImageIcon className="w-4 h-4 text-[#0F766E]" />
                    {coverUrl ? 'Kapak Seçildi' : 'Kapak Görseli Seç'}
                  </button>
                </div>
              </div>

              {videoUrl && (
                <div className="rounded-xl overflow-hidden bg-[#111827] max-h-48">
                  <video
                    src={videoUrl}
                    poster={coverUrl}
                    preload="metadata"
                    controls
                    onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                    onPause={(e) => releasePlayingVideo(e.currentTarget)}
                    onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                    className="w-full max-h-48 object-contain"
                  />
                </div>
              )}

              <textarea
                rows={3}
                required
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Reels videosu hakkında kısa açıklama..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none resize-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={subjectTag}
                  onChange={(e) => setSubjectTag(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="Genel Çalışma">Genel Çalışma</option>
                </select>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FrekansExploreCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  {REEL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={hashtagsRaw}
                  onChange={(e) => setHashtagsRaw(e.target.value)}
                  placeholder="Hashtagler (virgülle)"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
                <input
                  type="text"
                  value={taggedRaw}
                  onChange={(e) => setTaggedRaw(e.target.value)}
                  placeholder="Etiketlenenler (@kullanıcı)"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={uploading || submitting}
                  onClick={() => setCreatorOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition disabled:opacity-50"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={uploading || submitting}
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {uploading
                    ? 'Video Yükleniyor...'
                    : submitting
                    ? 'Yayınlanıyor...'
                    : 'Reels Yayınla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
