import { useState, useEffect, useRef } from 'react';
import {
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  Sparkles,
  Image as ImageIcon,
  Type,
  Pause,
  Play,
  Shield,
  BookmarkPlus,
  Trash2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { FrekansStory, FrekansUser } from '../../types';
import { UserAvatar } from '../UserAvatar';
import { PersistResult } from '../../services/supabasePersistence';
import {
  formatCategorizedMediaError,
  MAX_FREKANS_MEDIA_BYTES,
  uploadValidatedFrekansFile,
  validateFrekansMediaFile,
} from '../../services/frekansMediaTransaction';
import { registerPlayingVideo, releasePlayingVideo } from './videoCoordinator';

interface FrekansStoriesSectionProps {
  stories: FrekansStory[];
  currentUserId: string;
  currentUserName: string;
  currentUserUsername: string;
  currentUserAvatar?: string;
  allUsers: FrekansUser[];
  followingIds: string[];
  blockedIds: string[];
  isLiveMode?: boolean;
  storiesError?: string | null;
  onRetryStories?: () => void;
  onExpiredStoryClick?: (story: FrekansStory) => void;
  onOpenProfile: (userId: string) => void;
  onAddStory: (
    story: FrekansStory,
    newlyUploadedUrl?: string
  ) => Promise<PersistResult | boolean> | PersistResult | boolean | void;
  onDeleteStory?: (story: FrekansStory) => Promise<boolean>;
  onMarkStoryViewed: (storyId: string) => void;
  onReportStory: (story: FrekansStory) => void;
  onAddStoryToHighlight: (story: FrekansStory) => void;
}

export function isStoryActiveUtc(
  story: Pick<FrekansStory, 'expires_at'>,
  nowMs = Date.now()
): boolean {
  if (!story?.expires_at || typeof story.expires_at !== 'string') return false;
  const parsedMs = Date.parse(story.expires_at);
  if (Number.isNaN(parsedMs)) return false;
  return parsedMs > nowMs;
}

function formatStoryExpiryLabel(story: FrekansStory, nowMs = Date.now()): string {
  if (!story.expires_at) return 'Süresi Dolmuş';
  const ms = Date.parse(story.expires_at);
  if (Number.isNaN(ms) || ms <= nowMs) return 'Süresi Dolmuş';
  const diffHours = Math.max(0, Math.ceil((ms - nowMs) / (60 * 60 * 1000)));
  return diffHours <= 1 ? '< 1 saat kaldı' : `${diffHours} saat kaldı`;
}

const STORY_BG_OPTIONS = [
  'from-[#111827] via-[#115E59] to-[#0F766E]',
  'from-[#115E59] via-[#0F766E] to-[#0F766E]',
  'from-[#111827] via-[#0F766E] to-[#0F766E]',
  'from-[#111827] via-[#92400E] to-[#D97706]',
  'from-[#7F1D1D] via-[#B91C1C] to-[#DC2626]',
];

const EMOJI_STICKERS = ['', '📚', '🔥', '🎯', '💡', '⏱️', '✨', '🏆'];

export function FrekansStoriesSection({
  stories,
  currentUserId,
  currentUserName,
  currentUserUsername,
  currentUserAvatar,
  allUsers,
  followingIds,
  blockedIds,
  isLiveMode = false,
  storiesError = null,
  onRetryStories,
  onExpiredStoryClick,
  onOpenProfile,
  onAddStory,
  onDeleteStory,
  onMarkStoryViewed,
  onReportStory,
  onAddStoryToHighlight,
}: FrekansStoriesSectionProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showViewersSheet, setShowViewersSheet] = useState(false);
  const [confirmDeleteStory, setConfirmDeleteStory] = useState(false);
  const [deletingStory, setDeletingStory] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState(false);
  const [expiredAlert, setExpiredAlert] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [storyMode, setStoryMode] = useState<'media' | 'text'>('media');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [bgGradient, setBgGradient] = useState(STORY_BG_OPTIONS[0]);
  const [caption, setCaption] = useState('');
  const [emojiOverlay, setEmojiOverlay] = useState('');
  const [privacy, setPrivacy] = useState<'public' | 'followers' | 'close_friends' | 'hidden_some'>('public');
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const markedViewedRef = useRef<Set<string>>(new Set());

  const revokePreviewObjectUrl = () => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokePreviewObjectUrl();
    };
  }, []);

  // Periodic clock tick so cached stories automatically reflect expiration without reload
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!expiredAlert) return;
    const t = window.setTimeout(() => setExpiredAlert(null), 4500);
    return () => window.clearTimeout(t);
  }, [expiredAlert]);

  const privacyFilteredStories = stories.filter((s) => {
    if (blockedIds.includes(s.author_id)) return false;
    if (s.author_id === currentUserId) return true;
    if (s.hidden_from_ids?.includes(currentUserId)) return false;
    if (s.privacy === 'followers' || s.privacy === 'close_friends') {
      return followingIds.includes(s.author_id);
    }
    return true;
  });

  // Active stories are playable; expired cached/owner stories remain visually distinct ("Süresi Dolmuş")
  const activeViewerStories = privacyFilteredStories.filter((s) => isStoryActiveUtc(s, nowMs));
  const stripStories = privacyFilteredStories;

  const activeStory = activeIndex !== null ? activeViewerStories[activeIndex] || null : null;
  const isOwnActiveStory = activeStory?.author_id === currentUserId;

  useEffect(() => {
    setMediaLoadError(false);
  }, [activeStory?.id]);

  // Record view once when an active story opens (never for expired stories)
  useEffect(() => {
    if (!activeStory) return;
    if (!isStoryActiveUtc(activeStory, Date.now())) {
      setActiveIndex(null);
      setExpiredAlert('Bu hikâyenin görüntüleme süresi dolmuş.');
      onExpiredStoryClick?.(activeStory);
      onRetryStories?.();
      return;
    }
    if (!activeStory.viewed && !markedViewedRef.current.has(activeStory.id)) {
      markedViewedRef.current.add(activeStory.id);
      onMarkStoryViewed(activeStory.id);
    }
  }, [activeStory, onMarkStoryViewed, onExpiredStoryClick, onRetryStories]);

  // Auto-advance timer (stops immediately if story expires mid-view)
  useEffect(() => {
    if (
      activeIndex === null ||
      !activeStory ||
      paused ||
      showViewersSheet ||
      confirmDeleteStory
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (!isStoryActiveUtc(activeStory, Date.now())) {
        setActiveIndex(null);
        setProgress(0);
        setExpiredAlert('Bu hikâyenin görüntüleme süresi dolmuş.');
        onRetryStories?.();
        return;
      }
      setProgress((prev) => {
        if (prev >= 100) {
          if (activeIndex < activeViewerStories.length - 1) {
            setActiveIndex(activeIndex + 1);
            return 0;
          }
          setActiveIndex(null);
          return 0;
        }
        return prev + 2.5;
      });
    }, 125);
    return () => window.clearInterval(timer);
  }, [
    activeIndex,
    activeStory,
    paused,
    showViewersSheet,
    confirmDeleteStory,
    activeViewerStories.length,
    onRetryStories,
  ]);

  // Keyboard accessibility for viewer
  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveIndex(null);
      } else if (e.key === 'ArrowLeft') {
        setProgress(0);
        setActiveIndex((i) => (i && i > 0 ? i - 1 : 0));
      } else if (e.key === 'ArrowRight') {
        setProgress(0);
        setActiveIndex((i) =>
          i !== null && i < activeViewerStories.length - 1 ? i + 1 : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, activeViewerStories.length]);

  const handleSelectStoryFile = (file: File | undefined) => {
    if (!file) return;
    setComposerError(null);
    const check = validateFrekansMediaFile(file, 'image_or_mp4', MAX_FREKANS_MEDIA_BYTES);
    if (!check.ok || !check.kind) {
      setComposerError(check.error || 'Geçersiz medya dosyası.');
      return;
    }
    revokePreviewObjectUrl();
    const localPreview = URL.createObjectURL(file);
    previewObjectUrlRef.current = localPreview;
    setSelectedFile(file);
    setMediaUrl(localPreview);
    setMediaType(check.kind);
  };

  const resetComposerAndClose = () => {
    revokePreviewObjectUrl();
    setSelectedFile(null);
    setCaption('');
    setMediaUrl('');
    setEmojiOverlay('');
    setHiddenIds([]);
    setPrivacy('public');
    setComposerError(null);
    setComposerOpen(false);
  };

  const publishStoryAttempt = async () => {
    if (uploading || submitting) return;
    setComposerError(null);
    if (storyMode === 'media') {
      if (!selectedFile) {
        setComposerError('Lütfen bir görsel (JPEG, PNG, WebP) veya video (MP4) dosyası seçin ya da metin hikâyesi sekmesine geçin.');
        return;
      }
    } else {
      if (!caption.trim()) {
        setComposerError('Metin hikâyesi için lütfen bir içerik ekleyin.');
        return;
      }
    }

    let finalMediaUrl = '';
    let finalMediaType: 'image' | 'video' = mediaType;
    let newlyUploadedUrl: string | undefined;

    if (storyMode === 'media' && selectedFile) {
      setUploading(true);
      try {
        const uploadRes = await uploadValidatedFrekansFile({
          file: selectedFile,
          userId: currentUserId,
          folder: 'stories',
          scope: 'image_or_mp4',
          maxBytes: MAX_FREKANS_MEDIA_BYTES,
          isLiveMode,
        });
        if (!uploadRes.ok || !uploadRes.url) {
          setComposerError(formatCategorizedMediaError(uploadRes.stage, uploadRes.error));
          return;
        }
        finalMediaUrl = uploadRes.url;
        finalMediaType = uploadRes.mediaType || mediaType;
        newlyUploadedUrl = uploadRes.uploadedStorageUrl;
      } finally {
        setUploading(false);
      }
    }

    const newStory: FrekansStory = {
      id: `st-${Date.now()}`,
      author_id: currentUserId,
      author_name: currentUserName,
      author_username: currentUserUsername,
      author_avatar: currentUserAvatar,
      story_type: storyMode === 'text' ? 'text' : finalMediaType,
      media_url: storyMode === 'text' ? '' : finalMediaUrl,
      media_type: storyMode === 'text' ? 'image' : finalMediaType,
      bg_gradient: bgGradient,
      emoji_overlay: emojiOverlay || undefined,
      caption: caption.trim() || undefined,
      privacy: storyMode === 'text' ? 'public' : privacy,
      hidden_from_ids: storyMode === 'text' ? [] : (privacy === 'hidden_some' ? hiddenIds : []),
      viewers: [],
      created_at: 'Az önce',
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      viewed: false,
    };

    setSubmitting(true);
    try {
      const result = await onAddStory(newStory, newlyUploadedUrl);
      if (result === false) {
        setComposerError('Veritabanı Kayıt Hatası: Hikâye kaydedilemedi. Lütfen tekrar deneyin.');
        return;
      }
      if (typeof result === 'object' && result !== null && !result.ok) {
        setComposerError(formatCategorizedMediaError(result.stage || 'database', result.error));
        return;
      }
      resetComposerAndClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    await publishStoryAttempt();
  };

  const handleClickStoryCard = (story: FrekansStory) => {
    const clickNow = Date.now();
    setNowMs(clickNow);

    // Dynamic expiry check at click time — never trust stale render cache
    if (!isStoryActiveUtc(story, clickNow)) {
      setActiveIndex(null);
      setProgress(0);
      setExpiredAlert('Bu hikâyenin görüntüleme süresi dolmuş.');
      onExpiredStoryClick?.(story);
      onRetryStories?.();
      return;
    }

    const activeIdx = activeViewerStories.findIndex((s) => s.id === story.id);
    if (activeIdx < 0) {
      setExpiredAlert('Bu hikâyenin görüntüleme süresi dolmuş.');
      onExpiredStoryClick?.(story);
      onRetryStories?.();
      return;
    }

    setProgress(0);
    setPaused(false);
    setShowViewersSheet(false);
    setConfirmDeleteStory(false);
    setActiveIndex(activeIdx);
  };

  return (
    <>
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-2.5">
        {storiesError && (
          <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="break-words">{storiesError}</span>
            </div>
            {onRetryStories && (
              <button
                type="button"
                onClick={onRetryStories}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] font-semibold flex items-center gap-1 shrink-0"
              >
                <RefreshCw className="w-3 h-3" /> Yenile
              </button>
            )}
          </div>
        )}

        {expiredAlert && (
          <div className="p-2.5 rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] text-xs text-[#374151] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
              <span className="font-medium">{expiredAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => setExpiredAlert(null)}
              aria-label="Uyarıyı kapat"
              className="p-0.5 rounded hover:bg-[#E5E7EB]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-4 overflow-x-auto pb-1">
          {/* Add Story Button */}
          <button
            type="button"
            onClick={() => {
              setComposerError(null);
              setComposerOpen(true);
            }}
            className="flex flex-col items-center gap-1.5 shrink-0 group min-w-[64px]"
          >
            <div className="w-15 h-15 rounded-2xl border-2 border-dashed border-[#0F766E] bg-[#F0FDFA] flex items-center justify-center text-[#0F766E] group-hover:bg-[#F0FDFA] transition">
              <Plus className="w-6 h-6" />
            </div>
            <span className="text-[11px] font-semibold text-[#111827]">Hikâyem</span>
          </button>

          {stripStories.map((story) => {
            const isActive = isStoryActiveUtc(story, nowMs);
            return (
              <button
                key={story.id}
                type="button"
                aria-disabled={!isActive}
                onClick={() => handleClickStoryCard(story)}
                className={`flex flex-col items-center gap-1 shrink-0 min-w-[70px] transition ${
                  !isActive ? 'opacity-80 cursor-not-allowed' : ''
                }`}
              >
                <div
                  className={`p-0.5 rounded-2xl transition ${
                    !isActive
                      ? 'bg-[#D1D5DB] border border-[#9CA3AF]/60'
                      : story.viewed
                      ? 'bg-[#E5E7EB]'
                      : 'bg-gradient-to-tr from-[#0F766E] via-[#0F766E] to-[#D97706]'
                  }`}
                >
                  <div className="bg-white p-0.5 rounded-[14px] overflow-hidden">
                    <div className={!isActive ? 'grayscale blur-[1.5px] opacity-75' : ''}>
                      <UserAvatar
                        src={
                          story.author_id === currentUserId
                            ? currentUserAvatar
                            : story.author_avatar
                        }
                        name={story.author_name}
                        size="md"
                        ringClassName=""
                      />
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-medium max-w-[68px] truncate ${
                    !isActive ? 'text-[#6B7280]' : 'text-[#111827]'
                  }`}
                >
                  {story.author_id === currentUserId ? 'Sen' : story.author_name.split(' ')[0]}
                </span>
                {!isActive && (
                  <span className="text-[9px] font-semibold text-[#6B7280] bg-[#F3F4F6] border border-[#E5E7EB] px-1.5 py-0.5 rounded-md whitespace-nowrap">
                    Süresi Dolmuş
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fullscreen Story Viewer */}
      {activeStory && activeIndex !== null && (
        <div className="fixed inset-0 z-50 bg-[#111827]/95 flex items-center justify-center p-2 sm:p-4">
          <div
            onPointerDown={() => setPaused(true)}
            onPointerUp={() => setPaused(false)}
            onPointerCancel={() => setPaused(false)}
            className={`w-full max-w-sm h-[84vh] max-h-[680px] bg-gradient-to-br ${
              activeStory.bg_gradient || 'from-[#111827] via-[#115E59] to-[#0F766E]'
            } rounded-3xl overflow-hidden text-white shadow-2xl border border-white/10 flex flex-col relative select-none`}
          >
            {/* Top Progress + Author */}
            <div className="p-3.5 space-y-3 z-20 bg-gradient-to-b from-black/65 to-transparent">
              <div className="flex gap-1">
                {activeViewerStories.map((st, idx) => (
                  <div key={st.id} className="flex-1 h-1 bg-white/25 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-white transition-all duration-100"
                      style={{
                        width:
                          idx < activeIndex
                            ? '100%'
                            : idx === activeIndex
                            ? `${progress}%`
                            : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(null);
                    onOpenProfile(activeStory.author_id);
                  }}
                  className="flex items-center gap-2.5 text-left min-w-0"
                >
                  <UserAvatar
                    src={
                      activeStory.author_id === currentUserId
                        ? currentUserAvatar
                        : activeStory.author_avatar
                    }
                    name={activeStory.author_name}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{activeStory.author_name}</div>
                    <div className="text-[10px] text-[#99F6E4]">
                      {activeStory.created_at} · {formatStoryExpiryLabel(activeStory, nowMs)}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPaused(!paused);
                    }}
                    aria-label={paused ? 'Devam Et' : 'Duraklat'}
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                  >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  {isOwnActiveStory && onDeleteStory && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteStory(true);
                      }}
                      title="Hikâyeyi Sil"
                      aria-label="Hikâyeyi Sil"
                      className="p-2 rounded-lg bg-[#DC2626]/85 hover:bg-[#DC2626] text-white transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  {!isOwnActiveStory && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReportStory(activeStory);
                      }}
                      title="Hikâyeyi Şikâyet Et"
                      className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveIndex(null);
                    }}
                    aria-label="Kapat"
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Center Story Content */}
            <div className="flex-1 relative flex items-center justify-center p-5 text-center overflow-hidden">
              {activeStory.media_url ? (
                mediaLoadError ? (
                  <div className="space-y-2 text-white/80 text-xs px-4">
                    <AlertTriangle className="w-6 h-6 mx-auto text-[#FDE68A]" />
                    <p>Hikâye medyası yüklenemedi.</p>
                  </div>
                ) : activeStory.media_type === 'video' ? (
                  <video
                    src={activeStory.media_url}
                    preload="metadata"
                    autoPlay
                    muted
                    playsInline
                    onError={() => setMediaLoadError(true)}
                    onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                    onPause={(e) => releasePlayingVideo(e.currentTarget)}
                    onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                    className="w-full h-full object-contain rounded-xl"
                  />
                ) : (
                  <img
                    src={activeStory.media_url}
                    alt="Hikâye medyası"
                    referrerPolicy="no-referrer"
                    onError={() => setMediaLoadError(true)}
                    className="w-full h-full object-cover rounded-xl"
                  />
                )
              ) : (
                <div className="space-y-3 px-4">
                  {activeStory.emoji_overlay && (
                    <div className="text-4xl">{activeStory.emoji_overlay}</div>
                  )}
                  <p className="text-lg font-bold leading-relaxed text-white">
                    {activeStory.caption}
                  </p>
                </div>
              )}

              {activeStory.media_url && (activeStory.caption || activeStory.emoji_overlay) && (
                <div className="absolute bottom-4 left-4 right-4 bg-black/55 backdrop-blur-xs rounded-xl px-3.5 py-2.5 text-xs text-white">
                  {activeStory.emoji_overlay && (
                    <span className="mr-1.5">{activeStory.emoji_overlay}</span>
                  )}
                  {activeStory.caption}
                </div>
              )}

              <button
                type="button"
                aria-label="Önceki Hikâye"
                onClick={(e) => {
                  e.stopPropagation();
                  setProgress(0);
                  setActiveIndex((i) => (i && i > 0 ? i - 1 : 0));
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/35 hover:bg-black/60"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Sonraki Hikâye"
                onClick={(e) => {
                  e.stopPropagation();
                  setProgress(0);
                  if (activeIndex < activeViewerStories.length - 1) {
                    setActiveIndex(activeIndex + 1);
                  } else {
                    setActiveIndex(null);
                  }
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/35 hover:bg-black/60"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Bottom Controls */}
            <div className="p-3.5 bg-gradient-to-t from-black/75 to-transparent flex items-center justify-between gap-2 text-xs z-20">
              {isOwnActiveStory ? (
                confirmDeleteStory ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="w-full flex items-center justify-between gap-2 bg-[#111827]/90 border border-white/15 rounded-xl px-3 py-2"
                  >
                    <span className="text-[11px] font-semibold text-white">Hikâye kalıcı olarak silinsin mi?</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={deletingStory}
                        onClick={() => setConfirmDeleteStory(false)}
                        className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={deletingStory}
                        onClick={async () => {
                          if (!onDeleteStory) return;
                          setDeletingStory(true);
                          const ok = await onDeleteStory(activeStory);
                          setDeletingStory(false);
                          setConfirmDeleteStory(false);
                          if (ok) {
                            setActiveIndex(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-semibold disabled:opacity-60"
                      >
                        {deletingStory ? 'Siliniyor...' : 'Evet, Sil'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="w-full flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowViewersSheet(!showViewersSheet);
                      }}
                      className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 flex items-center gap-1.5 font-semibold"
                    >
                      <Eye className="w-4 h-4" />
                      <span className="tabular-nums">{activeStory.viewers?.length || 0} Görüntüleyen</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddStoryToHighlight(activeStory);
                        }}
                        className="px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold flex items-center gap-1.5 transition"
                      >
                        <BookmarkPlus className="w-4 h-4" /> Öne Çıkar
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div className="text-[11px] text-white/80">
                  Duraklatmak için basılı tut · Sonraki için sağa dokun
                </div>
              )}
            </div>

            {/* Viewers Drawer (Owner Only) */}
            {showViewersSheet && isOwnActiveStory && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 z-30 bg-white text-[#111827] rounded-t-2xl p-4 max-h-60 overflow-y-auto space-y-2.5 shadow-2xl border-t border-[#E5E7EB]"
              >
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="font-bold text-xs">
                    Hikâyeni Görüntüleyenler ({activeStory.viewers?.length || 0})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowViewersSheet(false)}
                    className="p-1 text-[#6B7280]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {!activeStory.viewers || activeStory.viewers.length === 0 ? (
                  <p className="text-xs text-[#6B7280] py-3 text-center">
                    Henüz başka kullanıcı tarafından görüntülenmedi.
                  </p>
                ) : (
                  activeStory.viewers.map((v) => (
                    <div key={v.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <UserAvatar src={v.avatar} name={v.name} size="xs" />
                        <div>
                          <div className="font-semibold">{v.name}</div>
                          <div className="text-[11px] text-[#6B7280]">@{v.username}</div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#6B7280]">{v.viewed_at}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Story Composer Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <h4 className="font-bold text-base">Yeni Frekans Hikâyesi</h4>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePublish} className="p-5 space-y-4">
              {composerError && (
                <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center justify-between gap-2">
                  <span className="break-words">{composerError}</span>
                  <button
                    type="button"
                    disabled={uploading || submitting}
                    onClick={() => void publishStoryAttempt()}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" /> Tekrar Dene
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setStoryMode('media')}
                  className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    storyMode === 'media' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" /> Fotoğraf / Video
                </button>
                <button
                  type="button"
                  onClick={() => setStoryMode('text')}
                  className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    storyMode === 'text' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" /> Metin Hikâyesi
                </button>
              </div>

              {storyMode === 'media' && (
                <div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4"
                    className="hidden"
                    onChange={(e) => {
                      handleSelectStoryFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploading || submitting}
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-4 rounded-xl border-2 border-dashed border-[#0F766E] bg-[#F0FDFA] hover:bg-[#F0FDFA] text-xs font-semibold text-[#0F766E] transition disabled:opacity-60"
                  >
                    {uploading
                      ? 'Kalıcı depolamaya yükleniyor...'
                      : selectedFile
                      ? `${selectedFile.name} seçildi (değiştirmek için tıkla)`
                      : 'Cihazdan JPEG, PNG, WebP veya MP4 Seç'}
                  </button>
                </div>
              )}

              {/* Live Visual Preview */}
              <div
                className={`h-44 rounded-2xl bg-gradient-to-br ${bgGradient} text-white p-4 flex flex-col items-center justify-center text-center relative overflow-hidden`}
              >
                {storyMode === 'media' && mediaUrl ? (
                  mediaType === 'video' ? (
                    <video
                      src={mediaUrl}
                      preload="metadata"
                      onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                      onPause={(e) => releasePlayingVideo(e.currentTarget)}
                      onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                      className="w-full h-full object-contain rounded-xl"
                    />
                  ) : (
                    <img src={mediaUrl} alt="Hikâye önizleme" className="w-full h-full object-cover rounded-xl" />
                  )
                ) : (
                  <div className="space-y-1.5">
                    {emojiOverlay && <div className="text-3xl">{emojiOverlay}</div>}
                    <p className="text-sm font-bold">{caption || 'Hikâye metniniz burada görünecek'}</p>
                  </div>
                )}
              </div>

              {/* Background Gradient & Emoji */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#111827] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" /> Arka Plan & Emoji
                </div>
                <div className="flex items-center gap-2">
                  {STORY_BG_OPTIONS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setBgGradient(g)}
                      className={`w-7 h-7 rounded-lg bg-gradient-to-br ${g} border-2 transition ${
                        bgGradient === g ? 'border-[#111827] scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {EMOJI_STICKERS.map((em) => (
                    <button
                      key={em || 'none'}
                      type="button"
                      onClick={() => setEmojiOverlay(em)}
                      className={`px-2.5 py-1 rounded-lg text-xs border transition ${
                        emojiOverlay === em
                          ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E] font-semibold'
                          : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827]'
                      }`}
                    >
                      {em || 'Yok'}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Hikâye metni / açıklaması..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] focus:border-[#0F766E] focus:outline-none text-sm"
              />

              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#111827] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-[#0F766E]" /> Hikâye Gizliliği
                </label>
                <select
                  value={privacy}
                  onChange={(e) =>
                    setPrivacy(
                      e.target.value as 'public' | 'followers' | 'close_friends' | 'hidden_some'
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="public">Herkese Açık</option>
                  <option value="followers">Yalnızca Takipçilerim</option>
                  <option value="close_friends">Yakın Arkadaşlar</option>
                  <option value="hidden_some">Belirli Kullanıcılardan Gizle</option>
                </select>

                {privacy === 'hidden_some' && (
                  <div className="p-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1 max-h-28 overflow-y-auto">
                    {allUsers
                      .filter((u) => u.id !== currentUserId)
                      .map((u) => (
                        <label key={u.id} className="flex items-center gap-2 text-xs text-[#111827] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hiddenIds.includes(u.id)}
                            onChange={(e) =>
                              setHiddenIds((prev) =>
                                e.target.checked
                                  ? [...prev, u.id]
                                  : prev.filter((id) => id !== u.id)
                              )
                            }
                            className="accent-[#0F766E]"
                          />
                          <span>
                            {u.full_name} (@{u.username})
                          </span>
                        </label>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setComposerOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] font-semibold text-xs transition disabled:opacity-60"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={uploading || submitting}
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs transition disabled:opacity-60"
                >
                  {submitting ? 'Yayınlanıyor...' : 'Hikâyeyi Yayınla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
