import { useState, useRef, useEffect } from 'react';
import {
  X,
  Image as ImageIcon,
  Film,
  ArrowUp,
  ArrowDown,
  Trash2,
  Crop,
  Upload,
  Award,
  AlertTriangle,
  Eye,
  RefreshCw,
} from 'lucide-react';
import {
  ExamResult,
  FrekansCommunity,
  FrekansExploreCategory,
  FrekansMediaItem,
  FrekansPost,
  FrekansReplyPermission,
  StudentProfile,
  StudyLog,
} from '../../types';
import { StudySubjectDefinition } from '../../config/exams';
import { ImageCropModal } from '../ImageCropModal';
import {
  cleanupUploadedStorageUrls,
  isNonPersistentMediaUrl,
  PersistResult,
} from '../../services/supabasePersistence';
import {
  formatCategorizedMediaError,
  MAX_FREKANS_MEDIA_BYTES,
  uploadValidatedFrekansFile,
  validateFrekansMediaFile,
} from '../../services/frekansMediaTransaction';
import { registerPlayingVideo, releasePlayingVideo } from './videoCoordinator';

interface FrekansComposerModalProps {
  isOpen: boolean;
  editingPost: FrekansPost | null;
  quotedPost?: FrekansPost | null;
  communities?: FrekansCommunity[];
  defaultCommunityId?: string | null;
  student: StudentProfile;
  isLiveMode?: boolean;
  subjects: StudySubjectDefinition[];
  studyLogs: StudyLog[];
  exams: ExamResult[];
  onClose: () => void;
  onPublish: (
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
  ) => Promise<PersistResult | boolean | void> | PersistResult | boolean | void;
}

const EXPLORE_CATEGORIES: FrekansExploreCategory[] = [
  'Eğitim',
  'Sınav hazırlığı',
  'Bilim',
  'Tarih',
  'Teknoloji',
  'Psikoloji',
  'Kitaplar',
  'Öğrenci yaşamı',
];

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = MAX_FREKANS_MEDIA_BYTES;

export function FrekansComposerModal({
  isOpen,
  editingPost,
  quotedPost = null,
  communities = [],
  defaultCommunityId = null,
  student,
  isLiveMode = false,
  subjects,
  studyLogs,
  exams,
  onClose,
  onPublish,
}: FrekansComposerModalProps) {
  const [text, setText] = useState('');
  const [subjectTag, setSubjectTag] = useState(subjects[0]?.name || 'Matematik');
  const [category, setCategory] = useState<FrekansExploreCategory>('Sınav hazırlığı');
  const [hashtagsRaw, setHashtagsRaw] = useState('YKS2026, Çalışma');
  const [taggedRaw, setTaggedRaw] = useState('');
  const [location, setLocation] = useState('');
  const [allowComments, setAllowComments] = useState(true);
  const [replyPermission, setReplyPermission] = useState<FrekansReplyPermission>('public');
  const [allowQuote, setAllowQuote] = useState(true);
  const [selectedCommunityId, setSelectedCommunityId] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');
  const [mediaItems, setMediaItems] = useState<FrekansMediaItem[]>([]);
  const [selectedAspect, setSelectedAspect] = useState<'1:1' | '4:5' | '16:9'>('4:5');
  const [academicChoice, setAcademicChoice] = useState<string>('none');
  const [showPreview, setShowPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [failedMediaIds, setFailedMediaIds] = useState<Record<string, boolean>>({});

  // Cropper state
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const newlyUploadedUrlsRef = useRef<Set<string>>(new Set());
  const localFilesByIdRef = useRef<Map<string, File>>(new Map());
  const objectUrlsRef = useRef<Set<string>>(new Set());

  const revokeAllObjectUrls = () => {
    objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    objectUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      revokeAllObjectUrls();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setShowPreview(false);
    setSubmitting(false);
    setFailedMediaIds({});
    newlyUploadedUrlsRef.current.clear();
    localFilesByIdRef.current.clear();
    revokeAllObjectUrls();
    if (editingPost) {
      setText(editingPost.text);
      setSubjectTag(editingPost.subject_tag);
      setCategory(editingPost.category || 'Sınav hazırlığı');
      setHashtagsRaw(editingPost.hashtags.join(', '));
      setTaggedRaw((editingPost.tagged_usernames || []).join(', '));
      setLocation(editingPost.location || '');
      setAllowComments(editingPost.allow_comments !== false);
      setReplyPermission(editingPost.reply_permission || 'public');
      setAllowQuote(editingPost.allow_quote !== false);
      setSelectedCommunityId(editingPost.community_id || '');
      setVisibility(editingPost.visibility || 'public');
      const existing =
        editingPost.media_items && editingPost.media_items.length > 0
          ? editingPost.media_items
          : editingPost.media_url
          ? [
              {
                id: `${editingPost.id}-m0`,
                url: editingPost.media_url,
                type: (editingPost.media_type || 'image') as 'image' | 'video',
              },
            ]
          : [];
      setMediaItems(existing);
      setAcademicChoice('none');
    } else {
      setText('');
      setSubjectTag(quotedPost?.subject_tag || subjects[0]?.name || 'Matematik');
      setCategory(quotedPost?.category || 'Sınav hazırlığı');
      setHashtagsRaw('YKS2026, Odak');
      setTaggedRaw('');
      setLocation('');
      setAllowComments(student.allow_comments_default ?? true);
      setReplyPermission('public');
      setAllowQuote(true);
      setSelectedCommunityId(defaultCommunityId || quotedPost?.community_id || '');
      setVisibility(student.is_private_profile ? 'followers' : 'public');
      setMediaItems([]);
      setAcademicChoice('none');
    }
  }, [isOpen, editingPost, quotedPost, defaultCommunityId, subjects, student]);

  if (!isOpen) return null;

  const academicOptions: Array<{
    key: string;
    kind: 'study' | 'exam' | 'goal' | 'league' | 'achievement';
    label: string;
    detail: string;
  }> = [];

  if (studyLogs[0]) {
    academicOptions.push({
      key: `study-${studyLogs[0].id}`,
      kind: 'study',
      label: 'Çalışma Tamamlandı',
      detail: `${studyLogs[0].subject} · ${studyLogs[0].duration_minutes} dk · ${studyLogs[0].solved_questions} soru`,
    });
  }
  if (exams[0]) {
    academicOptions.push({
      key: `exam-${exams[0].id}`,
      kind: 'exam',
      label: 'Deneme Sonucu Paylaşımı',
      detail: `${exams[0].exam_name} · ${exams[0].total_net} Net`,
    });
  }
  academicOptions.push({
    key: 'streak-goal',
    kind: 'goal',
    label: 'Günlük Seri & Hedef',
    detail: `${student.streak_days} günlük kesintisiz çalışma serisi`,
  });
  academicOptions.push({
    key: 'league-badge',
    kind: 'league',
    label: 'Lig Sıralaması',
    detail: `${student.league} Ligi · ${student.weekly_xp} Haftalık XP`,
  });

  const handleCloseModal = () => {
    if (submitting) return;
    const pendingUrls = Array.from(newlyUploadedUrlsRef.current);
    newlyUploadedUrlsRef.current.clear();
    localFilesByIdRef.current.clear();
    revokeAllObjectUrls();
    if (isLiveMode && pendingUrls.length > 0) {
      void cleanupUploadedStorageUrls(pendingUrls, 'Frekans İptal Edilen Gönderi Medyası');
    }
    onClose();
  };

  const handleFiles = async (files: FileList | File[]) => {
    setErrorMsg(null);
    const list = Array.from(files);
    if (mediaItems.length + list.length > 6) {
      setErrorMsg('Bir gönderide en fazla 6 medya öğesi paylaşabilirsiniz.');
      return;
    }

    setUploading(true);
    setUploadProgress(15);

    const added: FrekansMediaItem[] = [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const isVideoCandidate = f.type.toLowerCase() === 'video/mp4';
      const check = validateFrekansMediaFile(
        f,
        'image_or_mp4',
        isVideoCandidate ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
      );
      if (!check.ok || !check.kind) {
        setErrorMsg(check.error || 'Geçersiz medya dosyası.');
        continue;
      }

      setUploadProgress(Math.min(90, 25 + Math.round(((i + 1) / list.length) * 65)));
      const itemId = `m-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
      localFilesByIdRef.current.set(itemId, f);

      const uploadRes = await uploadValidatedFrekansFile({
        file: f,
        userId: student.id,
        folder: 'posts',
        scope: 'image_or_mp4',
        maxBytes: check.kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES,
        isLiveMode,
      });

      if (!uploadRes.ok || !uploadRes.url) {
        setErrorMsg(formatCategorizedMediaError(uploadRes.stage, uploadRes.error));
        continue;
      }

      if (uploadRes.uploadedStorageUrl) {
        newlyUploadedUrlsRef.current.add(uploadRes.uploadedStorageUrl);
      } else if (uploadRes.url.startsWith('blob:')) {
        objectUrlsRef.current.add(uploadRes.url);
      }

      added.push({
        id: itemId,
        url: uploadRes.url,
        type: check.kind,
        aspect_ratio: selectedAspect,
        alt_text: '',
      });
    }

    if (added.length > 0) {
      setMediaItems((prev) => [...prev, ...added]);
    }
    setUploadProgress(100);
    setUploading(false);
  };

  const openCropForItem = async (idx: number) => {
    const item = mediaItems[idx];
    if (!item || item.type !== 'image') return;
    const localFile = localFilesByIdRef.current.get(item.id);
    if (localFile) {
      setCropIndex(idx);
      setCropFile(localFile);
      return;
    }
    try {
      const res = await fetch(item.url);
      const blob = await res.blob();
      const file = new File([blob], `crop_${idx}.jpg`, { type: blob.type || 'image/jpeg' });
      setCropIndex(idx);
      setCropFile(file);
    } catch {
      setErrorMsg('Bu görsel tarayıcı güvenlik politikası nedeniyle yeniden kırpılamadı.');
    }
  };

  const handleConfirmCrop = async (croppedFile: File, previewUrl: string) => {
    if (cropIndex === null) return;
    const targetIdx = cropIndex;
    const targetItem = mediaItems[targetIdx];
    setCropIndex(null);
    setCropFile(null);
    setErrorMsg(null);
    setUploading(true);
    setUploadProgress(40);

    try {
      if (targetItem) {
        localFilesByIdRef.current.set(targetItem.id, croppedFile);
      }
      const uploadRes = await uploadValidatedFrekansFile({
        file: croppedFile,
        userId: student.id,
        folder: 'posts',
        scope: 'image_only',
        maxBytes: MAX_IMAGE_BYTES,
        isLiveMode,
      });
      setUploadProgress(90);

      if (isLiveMode && (!uploadRes.ok || !uploadRes.url)) {
        setErrorMsg(formatCategorizedMediaError(uploadRes.stage, uploadRes.error));
        return;
      }

      const finalUrl = uploadRes.ok && uploadRes.url ? uploadRes.url : previewUrl;
      if (uploadRes.uploadedStorageUrl) {
        if (targetItem && newlyUploadedUrlsRef.current.has(targetItem.url)) {
          newlyUploadedUrlsRef.current.delete(targetItem.url);
          void cleanupUploadedStorageUrls([targetItem.url], 'Frekans Kırpılan Eski Medya');
        }
        newlyUploadedUrlsRef.current.add(uploadRes.uploadedStorageUrl);
      } else if (finalUrl.startsWith('blob:')) {
        objectUrlsRef.current.add(finalUrl);
      }

      setMediaItems((prev) =>
        prev.map((m, i) => {
          if (i !== targetIdx) return m;
          setFailedMediaIds((fm) => {
            const copy = { ...fm };
            delete copy[m.id];
            return copy;
          });
          return { ...m, url: finalUrl, aspect_ratio: selectedAspect };
        })
      );
    } finally {
      setUploadProgress(100);
      setUploading(false);
    }
  };

  const moveMedia = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= mediaItems.length) return;
    setMediaItems((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return copy;
    });
  };

  const submitPostAttempt = async () => {
    if (uploading || submitting) return;
    if (!text.trim() && mediaItems.length === 0 && !quotedPost) {
      setErrorMsg('Gönderi için metin açıklaması yazın veya en az bir medya ekleyin.');
      return;
    }

    setErrorMsg(null);
    let workingItems = [...mediaItems];

    // If a previous DB error cleaned up newly uploaded URLs, seamlessly re-upload any local File backups
    if (isLiveMode) {
      const needsReupload = workingItems.some(
        (m) => isNonPersistentMediaUrl(m.url) && localFilesByIdRef.current.has(m.id)
      );
      if (needsReupload) {
        setUploading(true);
        try {
          const rebuilt: FrekansMediaItem[] = [];
          for (const item of workingItems) {
            if (!isNonPersistentMediaUrl(item.url)) {
              rebuilt.push(item);
              continue;
            }
            const backupFile = localFilesByIdRef.current.get(item.id);
            if (!backupFile) {
              setErrorMsg('Medya kalıcı depolamaya yeniden yüklenemedi. Lütfen dosyayı tekrar seçin.');
              return;
            }
            const up = await uploadValidatedFrekansFile({
              file: backupFile,
              userId: student.id,
              folder: 'posts',
              scope: item.type === 'video' ? 'video_mp4_only' : 'image_only',
              maxBytes: item.type === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES,
              isLiveMode: true,
            });
            if (!up.ok || !up.url) {
              setErrorMsg(formatCategorizedMediaError(up.stage, up.error));
              return;
            }
            if (up.uploadedStorageUrl) {
              newlyUploadedUrlsRef.current.add(up.uploadedStorageUrl);
            }
            rebuilt.push({ ...item, url: up.url });
          }
          workingItems = rebuilt;
          setMediaItems(rebuilt);
        } finally {
          setUploading(false);
        }
      }
    }

    const hashtags = hashtagsRaw
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean);

    const tagged_usernames = taggedRaw
      .split(',')
      .map((s) => s.trim().replace(/^@/, ''))
      .filter(Boolean);

    const chosenAcademic = academicOptions.find((a) => a.key === academicChoice);
    const chosenCommunity = communities.find((c) => c.id === selectedCommunityId);

    setSubmitting(true);
    try {
      const newlyUploadedList = Array.from(newlyUploadedUrlsRef.current);
      const result = await onPublish(
        {
          text: text.trim(),
          subject_tag: subjectTag,
          category,
          hashtags,
          tagged_usernames,
          location: location.trim(),
          allow_comments: allowComments,
          reply_permission: replyPermission,
          allow_quote: allowQuote,
          quoted_post_id: quotedPost?.id,
          community_id: chosenCommunity?.id || undefined,
          community_name: chosenCommunity?.name || undefined,
          visibility,
          media_items: workingItems,
          academic_share: chosenAcademic
            ? {
                kind: chosenAcademic.kind,
                label: chosenAcademic.label,
                detail: chosenAcademic.detail,
              }
            : undefined,
        },
        newlyUploadedList
      );

      if (result === false || (typeof result === 'object' && result !== null && !result.ok)) {
        // Restore local object URL previews for failed newly uploaded items so user can retry cleanly
        const cleanedSet = new Set(newlyUploadedList);
        newlyUploadedUrlsRef.current.clear();
        setMediaItems((prev) =>
          prev.map((m) => {
            if (cleanedSet.has(m.url) && localFilesByIdRef.current.has(m.id)) {
              const preview = URL.createObjectURL(localFilesByIdRef.current.get(m.id)!);
              objectUrlsRef.current.add(preview);
              return { ...m, url: preview };
            }
            return m;
          })
        );
        if (typeof result === 'object' && result !== null) {
          setErrorMsg(formatCategorizedMediaError(result.stage || 'database', result.error));
        } else {
          setErrorMsg('Veritabanı Kayıt Hatası: Gönderi kaydedilemedi. Lütfen tekrar deneyin.');
        }
        return;
      }

      newlyUploadedUrlsRef.current.clear();
      localFilesByIdRef.current.clear();
      revokeAllObjectUrls();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitPostAttempt();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white rounded-2xl w-full max-w-2xl border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
          <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
            <div>
              <h4 className="font-bold text-base">
                {editingPost
                  ? 'Gönderiyi Düzenle'
                  : quotedPost
                  ? 'Gönderiyi Alıntıla'
                  : 'Yeni Frekans Gönderisi'}
              </h4>
              <p className="text-[11px] text-white/70">
                Akademik düşünce, çalışma notu, JPEG/PNG/WebP fotoğraf veya MP4 video
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCloseModal}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="break-words">{errorMsg}</span>
                </div>
                <button
                  type="button"
                  disabled={uploading || submitting}
                  onClick={() => void submitPostAttempt()}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" /> Tekrar Dene
                </button>
              </div>
            )}

            {/* Drag & Drop / Multi-Photo & Video Picker */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) {
                  handleFiles(e.dataTransfer.files);
                }
              }}
              className={`p-4 rounded-2xl border-2 border-dashed transition ${
                dragActive ? 'border-[#0F766E] bg-[#F0FDFA]' : 'border-[#D1D5DB] bg-[#F9FAFB]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,video/mp4"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center text-[#0F766E]">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div className="text-xs">
                    <div className="font-bold text-[#111827]">
                      Fotoğraf / Çoklu Fotoğraf veya Video Ekle
                    </div>
                    <div className="text-[#6B7280]">
                      Sürükleyip bırakın veya cihaz galerisinden en fazla 6 medya seçin
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={selectedAspect}
                    onChange={(e) => setSelectedAspect(e.target.value as '1:1' | '4:5' | '16:9')}
                    aria-label="En boy oranı"
                    className="px-2.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827] focus:border-[#0F766E] focus:outline-none"
                  >
                    <option value="4:5">4:5 Dikey</option>
                    <option value="1:1">1:1 Kare</option>
                    <option value="16:9">16:9 Yatay</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
                  >
                    <Upload className="w-3.5 h-3.5" /> Medya Seç
                  </button>
                </div>
              </div>

              {uploading && (
                <div className="mt-3 space-y-1">
                  <div className="text-[11px] font-semibold text-[#0F766E]">
                    Medya hazırlanıyor... %{uploadProgress}
                  </div>
                  <div className="h-1.5 rounded-full bg-[#E5E7EB] overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {mediaItems.length > 0 && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {mediaItems.map((m, idx) => (
                    <div
                      key={m.id}
                      className="bg-white rounded-xl border border-[#E5E7EB] p-2.5 space-y-2"
                    >
                      <div className="relative h-32 rounded-lg overflow-hidden bg-[#111827] flex items-center justify-center">
                        {failedMediaIds[m.id] ? (
                          <div className="text-[11px] text-white/75 flex flex-col items-center gap-1 p-2 text-center">
                            <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                            <span>Medya önizlenemedi</span>
                          </div>
                        ) : m.type === 'video' ? (
                          <video
                            src={m.url}
                            preload="metadata"
                            onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                            onPause={(e) => releasePlayingVideo(e.currentTarget)}
                            onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                            onError={() =>
                              setFailedMediaIds((prev) => ({ ...prev, [m.id]: true }))
                            }
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <img
                            src={m.url}
                            alt={m.alt_text || 'Önizleme'}
                            onError={() =>
                              setFailedMediaIds((prev) => ({ ...prev, [m.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        )}
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-semibold">
                          #{idx + 1} · {m.type === 'video' ? 'Video' : m.aspect_ratio || '4:5'}
                        </span>
                      </div>

                      <input
                        type="text"
                        value={m.alt_text || ''}
                        onChange={(e) =>
                          setMediaItems((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, alt_text: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Alternatif metin (erişilebilirlik)..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[11px] text-[#111827] focus:border-[#0F766E] focus:outline-none"
                      />

                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveMedia(idx, -1)}
                            className="p-1.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] disabled:opacity-30"
                            title="Yukarı taşı"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= mediaItems.length - 1}
                            onClick={() => moveMedia(idx, 1)}
                            className="p-1.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] disabled:opacity-30"
                            title="Aşağı taşı"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {m.type === 'image' && (
                            <button
                              type="button"
                              onClick={() => openCropForItem(idx)}
                              className="px-2 py-1 rounded-lg bg-[#F0FDFA] text-[#0F766E] text-[11px] font-semibold flex items-center gap-1"
                            >
                              <Crop className="w-3 h-3" /> Kırp
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (isLiveMode && newlyUploadedUrlsRef.current.has(m.url)) {
                              newlyUploadedUrlsRef.current.delete(m.url);
                              void cleanupUploadedStorageUrls([m.url], 'Frekans Kaldırılan Medya');
                            }
                            localFilesByIdRef.current.delete(m.id);
                            setMediaItems((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626]"
                          title="Kaldır"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Caption with 500-char counter */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#111827]">
                  Açıklama
                </label>
                <span
                  className={`text-[11px] font-semibold tabular-nums ${
                    text.length >= 470 ? 'text-[#D97706]' : 'text-[#6B7280]'
                  }`}
                >
                  {text.length} / 500
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={500}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Bugünkü çalışma deneyimini, notunu veya düşünceni paylaş..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] focus:border-[#0F766E] focus:outline-none text-sm resize-none"
              />
            </div>

            {/* Quoted Post Preview */}
            {quotedPost && (
              <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1.5">
                <div className="text-[11px] font-semibold text-[#6B7280]">
                  Alıntılanan gönderi · @{quotedPost.author_username} · {quotedPost.subject_tag}
                </div>
                <p className="text-xs text-[#111827] line-clamp-3">{quotedPost.text}</p>
              </div>
            )}

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Ders / Konu Etiketi
                </label>
                <select
                  value={subjectTag}
                  onChange={(e) => setSubjectTag(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.name}>
                      {sub.name}
                    </option>
                  ))}
                  <option value="Genel Çalışma">Genel Çalışma</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Keşfet Kategorisi
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FrekansExploreCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  {EXPLORE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              {communities.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Topluluk Odası (isteğe bağlı)
                  </label>
                  <select
                    value={selectedCommunityId}
                    onChange={(e) => setSelectedCommunityId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                  >
                    <option value="">Genel Frekans Akışı (Topluluksuz)</option>
                    {communities.map((comm) => (
                      <option key={comm.id} value={comm.id}>
                        {comm.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Kimler Yanıtlayabilir?
                </label>
                <select
                  value={replyPermission}
                  onChange={(e) => setReplyPermission(e.target.value as FrekansReplyPermission)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="public">Herkes yanıtlayabilir</option>
                  <option value="followers">Yalnızca takipçilerim</option>
                  <option value="mentioned">Yalnızca bahsedilenler</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Hashtag’ler (virgülle)
                </label>
                <input
                  type="text"
                  value={hashtagsRaw}
                  onChange={(e) => setHashtagsRaw(e.target.value)}
                  placeholder="YKS2026, Odak, Kitap"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Kişi Etiketleme (@kullanıcıadı, virgülle)
                </label>
                <input
                  type="text"
                  value={taggedRaw}
                  onChange={(e) => setTaggedRaw(e.target.value)}
                  placeholder="denizarslan, kaanozdemir"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Konum (isteğe bağlı)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Örn: Atatürk Kitaplığı, İstanbul"
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Görünürlük
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'followers')}
                  className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="public">Herkese Açık</option>
                  <option value="followers">Yalnızca Takipçilerim</option>
                </select>
              </div>
            </div>

            {/* Opt-In Mahfaza Academic Share */}
            {!editingPost && (
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111827]">
                  <Award className="w-4 h-4 text-[#0F766E]" />
                  İsteğe Bağlı Mahfaza Akademik Başarısı Ekle (Otomatik Paylaşılmaz)
                </div>
                <select
                  value={academicChoice}
                  onChange={(e) => setAcademicChoice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="none">Akademik veri ekleme (yalnızca sosyal gönderi)</option>
                  {academicOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}: {opt.detail}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs cursor-pointer">
                <span className="font-semibold text-[#111827]">Bu gönderiye yorum yapılabilsin</span>
                <input
                  type="checkbox"
                  checked={allowComments}
                  onChange={(e) => setAllowComments(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs cursor-pointer">
                <span className="font-semibold text-[#111827]">Bu gönderi alıntılanabilsin</span>
                <input
                  type="checkbox"
                  checked={allowQuote}
                  onChange={(e) => setAllowQuote(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
              </label>
            </div>

            {/* Preview */}
            {showPreview && (
              <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2">
                <div className="text-xs font-bold text-[#111827]">
                  @{student.username} · {subjectTag} · {category}
                </div>
                <p className="text-xs text-[#111827]/85">{text || '(Metin girilmedi)'}</p>
                {mediaItems[0] && (
                  <div className="rounded-lg overflow-hidden max-h-44 bg-[#111827]">
                    {mediaItems[0].type === 'video' ? (
                      <video
                        src={mediaItems[0].url}
                        preload="metadata"
                        controls
                        onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                        onPause={(e) => releasePlayingVideo(e.currentTarget)}
                        onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                        className="w-full max-h-44"
                      />
                    ) : (
                      <img src={mediaItems[0].url} alt="Önizleme" className="w-full max-h-44 object-cover" />
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E7EB]">
              <button
                type="button"
                onClick={() => setShowPreview(!showPreview)}
                className="px-4 py-2.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Eye className="w-4 h-4" />
                {showPreview ? 'Önizlemeyi Gizle' : 'Önizleme'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCloseModal}
                  className="px-4 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition disabled:opacity-50"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={uploading || submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
                >
                  <Film className="w-3.5 h-3.5 hidden" />
                  {submitting
                    ? 'Kaydediliyor...'
                    : editingPost
                    ? 'Değişiklikleri Kaydet'
                    : 'Paylaş'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ImageCropModal
        isOpen={cropIndex !== null}
        file={cropFile}
        aspect={selectedAspect}
        onClose={() => {
          setCropIndex(null);
          setCropFile(null);
        }}
        onConfirmCrop={handleConfirmCrop}
      />
    </>
  );
}
