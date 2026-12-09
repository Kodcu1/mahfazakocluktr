import { useState, useRef } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Lock,
  MapPin,
  Globe,
  Calendar,
  Edit3,
  Plus,
  Bookmark,
  Shield,
  UserPlus,
  UserCheck,
  Clock,
  Ban,
  Flag,
  Grid3X3,
  Film,
  Sparkles,
  AtSign,
  Pin,
  Archive,
  Layers,
  Heart,
  MessageCircle,
  Camera,
  Trash2,
  X,
  Upload,
  Check,
  Search,
  FolderPlus,
  AlertTriangle,
  Repeat2,
  Image as ImageIcon,
} from 'lucide-react';
import {
  FrekansCollection,
  FrekansComment,
  FrekansHighlight,
  FrekansPost,
  FrekansReel,
  FrekansStory,
  FrekansUser,
  StudentProfile,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import { ImageCropModal } from '../ImageCropModal';
import {
  syncAuthProfileMetadata,
  uploadImageToSupabaseBucket,
} from '../../services/supabaseCapabilities';
import {
  compressImageForUpload,
  getExtensionForMime,
} from '../../services/imageCompression';
import { isUuid, updateUserFrekansProfile } from '../../services/supabasePersistence';

interface FrekansProfileViewProps {
  profileUser: FrekansUser;
  currentUserId: string;
  student: StudentProfile;
  isDemoSession: boolean;
  allUsers: FrekansUser[];
  posts: FrekansPost[];
  comments?: FrekansComment[];
  reels: FrekansReel[];
  stories: FrekansStory[];
  highlights: FrekansHighlight[];
  collections: FrekansCollection[];
  canGoBack: boolean;
  onGoBack: () => void;
  onOpenProfile: (userId: string) => void;
  onOpenPostDetail: (post: FrekansPost) => void;
  onOpenReel: (reelId: string) => void;
  onOpenComposer: () => void;
  onOpenPrivacyModal: () => void;
  onToggleFollow: (userId: string) => void;
  onAcceptFollowRequest: (userId: string) => void;
  onRejectFollowRequest: (userId: string) => void;
  onBlockUser: (userId: string, fullName: string) => void;
  onReportUser: (user: FrekansUser) => void;
  onUpdateSocialProfile: (patch: Partial<FrekansUser>) => void;
  onUpdateStudent: (patch: Partial<StudentProfile>) => void;
  onCreateCollection: (name: string) => void;
  onRemoveFromCollection: (collectionId: string, postId: string) => void;
  onCreateHighlight: (title: string, category: FrekansHighlight['category'], storyIds: string[]) => void;
}

type ProfileTab = 'posts' | 'replies' | 'media' | 'reposts' | 'reels' | 'highlights' | 'tagged' | 'saved';

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function FrekansProfileView({
  profileUser,
  currentUserId,
  student,
  isDemoSession,
  allUsers,
  posts,
  comments = [],
  reels,
  stories,
  highlights,
  collections,
  canGoBack,
  onGoBack,
  onOpenProfile,
  onOpenPostDetail,
  onOpenReel,
  onOpenComposer,
  onOpenPrivacyModal,
  onToggleFollow,
  onAcceptFollowRequest,
  onRejectFollowRequest,
  onBlockUser,
  onReportUser,
  onUpdateSocialProfile,
  onUpdateStudent,
  onCreateCollection,
  onRemoveFromCollection,
  onCreateHighlight,
}: FrekansProfileViewProps) {
  const isOwn = profileUser.id === currentUserId;
  const isFollowing = profileUser.followers_ids.includes(currentUserId);
  const isPending = profileUser.pending_request_ids.includes(currentUserId);
  const canViewPrivateContent = isOwn || !profileUser.is_private || isFollowing;

  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [showArchived, setShowArchived] = useState(false);

  // Follow lists modal
  const [followModal, setFollowModal] = useState<'followers' | 'following' | 'requests' | null>(null);
  const [followSearch, setFollowSearch] = useState('');

  // Saved collections state (owner only)
  const [activeCollectionId, setActiveCollectionId] = useState<string>(collections[0]?.id || 'all');
  const [newCollectionName, setNewCollectionName] = useState('');

  // Highlight creation/viewer state
  const [highlightModalOpen, setHighlightModalOpen] = useState(false);
  const [hlTitle, setHlTitle] = useState('');
  const [hlCategory, setHlCategory] = useState<FrekansHighlight['category']>('Eğitim');
  const [hlStoryIds, setHlStoryIds] = useState<string[]>([]);
  const [viewingHighlight, setViewingHighlight] = useState<FrekansHighlight | null>(null);

  // Edit profile modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editFullName, setEditFullName] = useState(profileUser.full_name);
  const [editUsername, setEditUsername] = useState(profileUser.username);
  const [editBio, setEditBio] = useState(profileUser.bio);
  const [editWebsite, setEditWebsite] = useState(profileUser.website || '');
  const [editLocation, setEditLocation] = useState(profileUser.location || '');
  const [editPrivate, setEditPrivate] = useState(profileUser.is_private);
  const [editAllowTag, setEditAllowTag] = useState(profileUser.allow_tagging);
  const [editAllowComments, setEditAllowComments] = useState(profileUser.allow_comments);
  const [editError, setEditError] = useState<string | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadingTarget, setUploadingTarget] = useState<'avatar' | 'cover' | null>(null);

  const [cropTarget, setCropTarget] = useState<'avatar' | 'cover'>('avatar');
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const userPosts = posts
    .filter((p) => p.author_id === profileUser.id)
    .filter((p) => (isOwn && showArchived ? Boolean(p.archived) : !p.archived))
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const userReels = reels.filter((r) => r.author_id === profileUser.id);
  const userHighlights = highlights.filter((h) => h.owner_id === profileUser.id);
  const userReplies = comments.filter(
    (c) => c.author_id === profileUser.id && !c.hidden_by_owner
  );
  const userMediaPosts = posts.filter(
    (p) =>
      p.author_id === profileUser.id &&
      !p.archived &&
      Boolean(p.media_url || (p.media_items && p.media_items.length > 0))
  );
  const userRepostPosts = posts.filter(
    (p) =>
      !p.archived &&
      ((p.author_id === profileUser.id && (Boolean(p.repost_of_id) || Boolean(p.quoted_post_id))) ||
        (isOwn && Boolean(p.reposted_by_me)))
  );
  const taggedPosts = posts.filter(
    (p) =>
      !p.archived &&
      p.tagged_usernames?.some(
        (u) => u.toLowerCase() === profileUser.username.toLowerCase()
      )
  );
  const ownStories = stories.filter((s) => s.author_id === profileUser.id);

  const openEditModal = () => {
    setEditFullName(profileUser.full_name);
    setEditUsername(profileUser.username);
    setEditBio(profileUser.bio);
    setEditWebsite(profileUser.website || '');
    setEditLocation(profileUser.location || '');
    setEditPrivate(profileUser.is_private);
    setEditAllowTag(profileUser.allow_tagging);
    setEditAllowComments(profileUser.allow_comments);
    setEditError(null);
    setEditNotice(null);
    setEditOpen(true);
  };

  const handleSelectImage = (target: 'avatar' | 'cover', file: File | undefined) => {
    if (!file) return;
    setEditError(null);
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setEditError('Yalnızca PNG, JPG veya WebP formatı yüklenebilir.');
      return;
    }
    const maxBytes = target === 'avatar' ? 5 * 1024 * 1024 : 8 * 1024 * 1024;
    if (file.size > maxBytes) {
      setEditError(`Dosya boyutu en fazla ${target === 'avatar' ? '5 MB' : '8 MB'} olmalıdır.`);
      return;
    }
    setCropTarget(target);
    setCropFile(file);
    setCropOpen(true);
  };

  const handleConfirmCrop = async (croppedFile: File, previewUrl: string) => {
    setCropOpen(false);
    setCropFile(null);
    setUploadingTarget(cropTarget);
    setUploadProgress(25);
    setEditError(null);

    try {
      const uploadFile = await compressImageForUpload(croppedFile);
      const ext = getExtensionForMime(uploadFile.type);
      const bucket = cropTarget === 'avatar' ? 'avatars' : 'covers';
      const res = await uploadImageToSupabaseBucket(
        bucket,
        `${student.id}/frekans_${cropTarget}_${Date.now()}.${ext}`,
        uploadFile
      );
      setUploadProgress(85);

      if (!isDemoSession && (!res.ok || !res.publicUrl)) {
        setEditError(
          res.error ||
            `${cropTarget === 'avatar' ? 'Profil fotoğrafı' : 'Kapak fotoğrafı'} kalıcı depolamaya yüklenemedi. Lütfen tekrar deneyin.`
        );
        return;
      }

      const finalUrl = res.ok && res.publicUrl ? res.publicUrl : previewUrl;
      const socialPatch =
        cropTarget === 'avatar' ? { avatar_url: finalUrl } : { cover_url: finalUrl };

      if (!isDemoSession && isUuid(profileUser.id)) {
        const dbRes = await updateUserFrekansProfile(profileUser.id, {
          full_name: profileUser.full_name,
          username: profileUser.username,
          ...(cropTarget === 'avatar' ? { avatar_url: finalUrl } : { cover_url: finalUrl }),
        });
        if (!dbRes.ok) {
          setEditError(dbRes.error || 'Görsel bağlantısı veritabanına kaydedilemedi.');
          return;
        }
      }

      onUpdateSocialProfile(socialPatch);
      onUpdateStudent(socialPatch);
      await syncAuthProfileMetadata(socialPatch, isDemoSession);
      setUploadProgress(100);

      setEditNotice(
        res.ok
          ? `${cropTarget === 'avatar' ? 'Profil fotoğrafı' : 'Kapak fotoğrafı'} kalıcı olarak güncellendi.`
          : `${cropTarget === 'avatar' ? 'Profil fotoğrafı' : 'Kapak fotoğrafı'} demo oturumunda güncellendi.`
      );
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    const cleanedUsername = editUsername
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9_]/g, '');

    if (!/^[a-z0-9_]{3,24}$/.test(cleanedUsername)) {
      setEditError(
        'Kullanıcı adı 3–24 karakter olmalı ve yalnızca küçük harf (a-z), rakam (0-9) veya alt çizgi (_) içermelidir.'
      );
      return;
    }

    const taken = allUsers.some(
      (u) => u.id !== profileUser.id && u.username.toLowerCase() === cleanedUsername
    );
    if (taken) {
      setEditError('Bu kullanıcı adı zaten alınmış.');
      return;
    }

    const nextFullName = editFullName.trim() || profileUser.full_name;
    const nextBio = editBio.trim();

    setSavingEdit(true);
    if (!isDemoSession && isUuid(profileUser.id)) {
      const dbRes = await updateUserFrekansProfile(profileUser.id, {
        full_name: nextFullName,
        username: cleanedUsername,
        bio: nextBio,
      });
      if (!dbRes.ok) {
        setEditError(dbRes.error || 'Profil veritabanına kaydedilemedi.');
        setSavingEdit(false);
        return;
      }
    }

    const socialPatch: Partial<FrekansUser> = {
      full_name: nextFullName,
      username: cleanedUsername,
      bio: nextBio,
      website: editWebsite.trim(),
      location: editLocation.trim(),
      is_private: editPrivate,
      allow_tagging: editAllowTag,
      allow_comments: editAllowComments,
    };

    onUpdateSocialProfile(socialPatch);
    const studentPatch: Partial<StudentProfile> = {
      full_name: socialPatch.full_name,
      username: cleanedUsername,
      bio: socialPatch.bio,
      website: socialPatch.website,
      location: socialPatch.location,
      is_private_profile: editPrivate,
      allow_tagging: editAllowTag,
      allow_comments_default: editAllowComments,
    };
    onUpdateStudent(studentPatch);
    await syncAuthProfileMetadata(studentPatch, isDemoSession);

    setSavingEdit(false);
    setEditOpen(false);
  };

  const modalUserList = (() => {
    const ids =
      followModal === 'followers'
        ? profileUser.followers_ids
        : followModal === 'following'
        ? profileUser.following_ids
        : followModal === 'requests'
        ? profileUser.pending_request_ids
        : [];
    const list = allUsers.filter((u) => ids.includes(u.id));
    if (!followSearch.trim()) return list;
    const q = followSearch.toLowerCase();
    return list.filter(
      (u) => u.full_name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
    );
  })();

  const activeSavedPosts = (() => {
    if (!isOwn) return [];
    const savedIds =
      activeCollectionId === 'all'
        ? Array.from(
            new Set([
              ...posts.filter((p) => p.saved_by_me).map((p) => p.id),
              ...collections.flatMap((c) => c.post_ids),
            ])
          )
        : collections.find((c) => c.id === activeCollectionId)?.post_ids || [];
    return posts.filter((p) => savedIds.includes(p.id));
  })();

  return (
    <div className="space-y-5">
      {/* Internal Profile Route Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {canGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="p-2 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F9FAFB]"
              aria-label="Geri Dön"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="text-xs font-mono text-[#6B7280] truncate">
            frekans.co/@{profileUser.username}
          </div>
        </div>

        {isOwn && profileUser.pending_request_ids.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setFollowSearch('');
              setFollowModal('requests');
            }}
            className="px-3 py-1.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-xs font-semibold tabular-nums"
          >
            {profileUser.pending_request_ids.length} Takip İsteği Bekliyor
          </button>
        )}
      </div>

      {/* Main Profile Hero Card */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        {/* Cover Image */}
        <div className="relative h-40 sm:h-52 bg-gradient-to-r from-[#111827] via-[#115E59] to-[#0F766E]">
          {profileUser.cover_url && (
            <img
              src={profileUser.cover_url}
              alt={`${profileUser.full_name} kapak görseli`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/60 via-transparent to-transparent" />
          {isOwn && (
            <button
              type="button"
              onClick={openEditModal}
              className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-[#111827]/75 hover:bg-[#111827]/90 text-white text-xs font-semibold backdrop-blur-xs flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" /> Kapağı Düzenle
            </button>
          )}
        </div>

        <div className="px-5 sm:px-7 pb-6">
          {/* Avatar & Action Buttons Row */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 -mt-12 relative z-10">
            <div className="flex items-end gap-4">
              <UserAvatar
                src={profileUser.avatar_url}
                name={profileUser.full_name}
                size="xl"
                ringClassName="border-4 border-white shadow-lg"
              />
              <div className="pt-14 md:pt-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="text-xl font-bold text-[#111827]">{profileUser.full_name}</h2>
                  {profileUser.verified && (
                    <BadgeCheck className="w-5 h-5 text-[#0F766E]" aria-label="Doğrulanmış Hesap" />
                  )}
                  {profileUser.is_private && (
                    <Lock className="w-4 h-4 text-[#6B7280]" aria-label="Gizli Profil" />
                  )}
                </div>
                <div className="text-xs text-[#6B7280] flex items-center gap-2 flex-wrap">
                  <span>@{profileUser.username}</span>
                  <span>·</span>
                  <span>{profileUser.exam_type} Hazırlık</span>
                </div>
              </div>
            </div>

            {/* Owner vs Visitor Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {isOwn ? (
                <>
                  <button
                    type="button"
                    onClick={openEditModal}
                    className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#111827] hover:bg-[#111827]/90 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Profili Düzenle
                  </button>
                  <button
                    type="button"
                    onClick={onOpenComposer}
                    className="px-3.5 py-2 min-h-[40px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Gönderi Oluştur
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('saved')}
                    className="px-3 py-2 min-h-[40px] rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#111827] flex items-center gap-1.5"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[#0F766E]" /> Kaydedilenler
                  </button>
                  <button
                    type="button"
                    onClick={onOpenPrivacyModal}
                    className="px-3 py-2 min-h-[40px] rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#111827] flex items-center gap-1.5"
                  >
                    <Shield className="w-3.5 h-3.5 text-[#0F766E]" /> Gizlilik
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleFollow(profileUser.id)}
                    className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      isFollowing
                        ? 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] hover:bg-[#FEF2F2] hover:text-[#DC2626]'
                        : isPending
                        ? 'bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]'
                        : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="w-4 h-4" /> Takip Ediliyor
                      </>
                    ) : isPending ? (
                      <>
                        <Clock className="w-4 h-4" /> İstek Gönderildi
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        {profileUser.is_private ? 'Takip İsteği Gönder' : 'Takip Et'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onReportUser(profileUser)}
                    className="px-3 py-2 min-h-[40px] rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:text-[#B45309] flex items-center gap-1.5"
                  >
                    <Flag className="w-3.5 h-3.5" /> Şikâyet Et
                  </button>
                  <button
                    type="button"
                    onClick={() => onBlockUser(profileUser.id, profileUser.full_name)}
                    className="px-3 py-2 min-h-[40px] rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2] flex items-center gap-1.5"
                  >
                    <Ban className="w-3.5 h-3.5" /> Engelle
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Bio & Profile Metadata */}
          <div className="mt-4 space-y-2.5">
            <p className="text-sm text-[#111827] leading-relaxed max-w-2xl">
              {profileUser.bio || 'Henüz biyografi eklenmedi.'}
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#6B7280]">
              {profileUser.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#6B7280]" />
                  {profileUser.location}
                </span>
              )}
              {profileUser.website && (
                <a
                  href={
                    profileUser.website.startsWith('http')
                      ? profileUser.website
                      : `https://${profileUser.website}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0F766E] hover:underline font-medium"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {profileUser.website.replace(/^https?:\/\//, '')}
                </a>
              )}
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
                Katılım: {profileUser.joined_at}
              </span>
            </div>
          </div>

          {/* Stats Strip (Clickable Followers / Following) */}
          <div className="mt-5 pt-4 border-t border-[#E5E7EB] grid grid-cols-3 gap-3 max-w-md">
            <div className="text-center sm:text-left">
              <div className="text-lg font-extrabold text-[#111827] tabular-nums">
                {posts.filter((p) => p.author_id === profileUser.id && !p.archived).length}
              </div>
              <div className="text-xs text-[#6B7280]">Gönderi</div>
            </div>
            <button
              type="button"
              disabled={!canViewPrivateContent}
              onClick={() => {
                setFollowSearch('');
                setFollowModal('followers');
              }}
              className="text-center sm:text-left hover:text-[#0F766E] transition disabled:opacity-60"
            >
              <div className="text-lg font-extrabold text-[#111827] tabular-nums">
                {profileUser.followers_ids.length}
              </div>
              <div className="text-xs text-[#6B7280]">Takipçi</div>
            </button>
            <button
              type="button"
              disabled={!canViewPrivateContent}
              onClick={() => {
                setFollowSearch('');
                setFollowModal('following');
              }}
              className="text-center sm:text-left hover:text-[#0F766E] transition disabled:opacity-60"
            >
              <div className="text-lg font-extrabold text-[#111827] tabular-nums">
                {profileUser.following_ids.length}
              </div>
              <div className="text-xs text-[#6B7280]">Takip Edilen</div>
            </button>
          </div>
        </div>
      </div>

      {/* Private Account Gate vs Full Tabs */}
      {!canViewPrivateContent ? (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h4 className="font-bold text-base text-[#111827]">Bu Hesap Gizli</h4>
          <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
            @{profileUser.username} kullanıcısının gönderilerini, hikâyelerini ve Reels içeriklerini görmek için takip isteği gönder.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Profile Sub-Tabs (Gönderiler, Yanıtlar, Medya, Repostlar, Reels, Öne Çıkanlar, Etiketlenenler, Kaydedilenler) */}
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-1.5 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'posts', label: 'Gönderiler', icon: Grid3X3 },
                { id: 'replies', label: 'Yanıtlar', icon: MessageCircle },
                { id: 'media', label: 'Medya', icon: ImageIcon },
                { id: 'reposts', label: 'Repostlar', icon: Repeat2 },
                { id: 'reels', label: 'Reels', icon: Film },
                { id: 'highlights', label: 'Öne Çıkanlar', icon: Sparkles },
                { id: 'tagged', label: 'Etiketlenenler', icon: AtSign },
                ...(isOwn
                  ? [{ id: 'saved' as const, label: 'Kaydedilenler', icon: Bookmark }]
                  : []),
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition shrink-0 ${
                    activeTab === t.id
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab 1: Posts Gallery */}
          {activeTab === 'posts' && (
            <div className="space-y-3">
              {isOwn && (
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs text-[#6B7280]">
                    {showArchived ? 'Arşivlenmiş gönderilerin (yalnızca sen görebilirsin)' : 'Profil galerisi'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowArchived(!showArchived)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                      showArchived
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-white text-[#111827] border-[#E5E7EB]'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {showArchived ? 'Aktif Gönderilere Dön' : 'Arşivlenenler'}
                  </button>
                </div>
              )}

              {userPosts.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#111827]">
                    {showArchived ? 'Arşivlenmiş gönderi yok.' : 'Henüz gönderi paylaşılmamış.'}
                  </p>
                  {isOwn && !showArchived && (
                    <button
                      type="button"
                      onClick={onOpenComposer}
                      className="mt-2 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold"
                    >
                      İlk Gönderini Paylaş
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  {userPosts.map((p) => {
                    const thumb = p.media_items?.[0]?.url || p.media_url;
                    const multiCount = p.media_items?.length || 0;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenPostDetail(p)}
                        className="aspect-square rounded-2xl overflow-hidden border border-[#E5E7EB] bg-gradient-to-br from-[#111827] to-[#0F766E] relative group text-left"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={p.text}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                          />
                        ) : (
                          <div className="p-4 h-full flex flex-col justify-between text-white">
                            <span className="text-[11px] font-semibold text-[#D97706]">
                              {p.subject_tag}
                            </span>
                            <p className="text-xs line-clamp-4">{p.text}</p>
                            <span className="text-[10px] text-white/75">{p.created_at}</span>
                          </div>
                        )}

                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                          {p.pinned && (
                            <span className="p-1.5 rounded-lg bg-[#D97706] text-white">
                              <Pin className="w-3 h-3" />
                            </span>
                          )}
                          {multiCount > 1 && (
                            <span className="p-1.5 rounded-lg bg-[#111827]/70 text-white">
                              <Layers className="w-3 h-3" />
                            </span>
                          )}
                        </div>

                        <div className="absolute inset-0 bg-[#111827]/55 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-4 text-white text-xs font-bold">
                          <span className="flex items-center gap-1 tabular-nums">
                            <Heart className="w-4 h-4 fill-current" /> {p.likes_count}
                          </span>
                          <span className="flex items-center gap-1 tabular-nums">
                            <MessageCircle className="w-4 h-4 fill-current" /> {p.comments_count || 0}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab: Replies */}
          {activeTab === 'replies' && (
            userReplies.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-xs text-[#6B7280]">
                Henüz yanıt veya yorum paylaşılmamış.
              </div>
            ) : (
              <div className="space-y-2.5">
                {userReplies.map((c) => {
                  const targetPost = posts.find((p) => p.id === c.target_id);
                  return (
                    <div
                      key={c.id}
                      className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] text-[#6B7280]">
                          @{c.author_username} · {c.created_at}
                          {targetPost && ` · @${targetPost.author_username} gönderisine`}
                        </div>
                        <p className="text-xs text-[#111827] leading-relaxed">{c.text}</p>
                      </div>
                      {targetPost && (
                        <button
                          type="button"
                          onClick={() => onOpenPostDetail(targetPost)}
                          className="px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-xs font-semibold text-[#0F766E] shrink-0 transition"
                        >
                          Gönderiyi Aç
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* Tab: Media Only */}
          {activeTab === 'media' && (
            userMediaPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-xs text-[#6B7280]">
                Bu profilde fotoğraflı veya videolu gönderi bulunmuyor.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {userMediaPosts.map((p) => {
                  const thumb = p.media_items?.[0]?.url || p.media_url;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenPostDetail(p)}
                      className="aspect-square rounded-2xl overflow-hidden border border-[#E5E7EB] bg-[#111827] relative group text-left"
                    >
                      {thumb && (
                        <img
                          src={thumb}
                          alt={p.text}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )
          )}

          {/* Tab: Reposts & Quotes */}
          {activeTab === 'reposts' && (
            userRepostPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-xs text-[#6B7280]">
                Henüz yeniden paylaşım veya alıntı bulunmuyor.
              </div>
            ) : (
              <div className="space-y-2.5">
                {userRepostPosts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenPostDetail(p)}
                    className="w-full text-left bg-white rounded-2xl border border-[#E5E7EB] p-4 hover:bg-[#F9FAFB] space-y-1.5 transition"
                  >
                    <div className="text-[11px] font-semibold text-[#0F766E] flex items-center gap-1.5">
                      <Repeat2 className="w-3.5 h-3.5" />
                      <span>@{p.author_username}</span>
                      <span className="text-[#6B7280]">· {p.subject_tag} · {p.created_at}</span>
                    </div>
                    <p className="text-xs text-[#111827] line-clamp-3">{p.text}</p>
                  </button>
                ))}
              </div>
            )
          )}

          {/* Tab 2: Reels */}
          {activeTab === 'reels' && (
            userReels.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-xs text-[#6B7280]">
                Bu profilde henüz Reels videosu bulunmuyor.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {userReels.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onOpenReel(r.id)}
                    className={`aspect-[9/14] rounded-2xl overflow-hidden bg-gradient-to-br ${r.poster_gradient} relative text-white p-3 flex flex-col justify-end text-left border border-[#E5E7EB]`}
                  >
                    {r.cover_url && (
                      <img
                        src={r.cover_url}
                        alt={r.caption}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    <div className="relative z-10 bg-[#111827]/70 rounded-xl p-2.5 text-xs space-y-1">
                      <div className="text-[10px] text-[#D97706] font-semibold">
                        {r.duration_label} · {r.subject_tag}
                      </div>
                      <p className="line-clamp-2">{r.caption}</p>
                    </div>
                  </button>
                ))}
              </div>
            )
          )}

          {/* Tab 3: Story Highlights */}
          {activeTab === 'highlights' && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-sm text-[#111827]">Hikâye Öne Çıkanlar</h4>
                  <p className="text-xs text-[#6B7280]">
                    Kategorilere ayrılmış kalıcı hikâye koleksiyonları
                  </p>
                </div>
                {isOwn && (
                  <button
                    type="button"
                    onClick={() => {
                      setHlTitle('');
                      setHlStoryIds([]);
                      setHighlightModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Öne Çıkan Oluştur
                  </button>
                )}
              </div>

              {userHighlights.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-8 text-center">
                  Henüz hikâye öne çıkarılmamış.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {userHighlights.map((hl) => (
                    <button
                      key={hl.id}
                      type="button"
                      onClick={() => setViewingHighlight(hl)}
                      className="p-4 rounded-2xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] flex flex-col items-center text-center gap-2 transition"
                    >
                      <div
                        className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${hl.cover_gradient} text-white flex items-center justify-center font-bold text-lg shadow-sm`}
                      >
                        {hl.title.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-xs text-[#111827]">{hl.title}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {hl.category} · {hl.story_ids.length} hikâye
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Tagged Posts */}
          {activeTab === 'tagged' && (
            taggedPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center text-xs text-[#6B7280]">
                @{profileUser.username} henüz bir gönderide etiketlenmedi.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {taggedPosts.map((p) => {
                  const thumb = p.media_items?.[0]?.url || p.media_url;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenPostDetail(p)}
                      className="aspect-square rounded-2xl overflow-hidden border border-[#E5E7EB] bg-[#111827] relative text-left"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={p.text}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="p-4 text-white text-xs">{p.text}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            )
          )}

          {/* Tab 5: Saved Collections (Strictly Owner-Only) */}
          {activeTab === 'saved' && isOwn && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
                <div>
                  <h4 className="font-bold text-sm text-[#111827] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#0F766E]" />
                    Kaydedilenler ve Özel Koleksiyonlar
                  </h4>
                  <p className="text-xs text-[#6B7280]">
                    Koleksiyonların yalnızca sana özeldir; diğer kullanıcılar göremez.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    placeholder="Yeni koleksiyon adı..."
                    className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-xs text-[#111827]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCollectionName.trim()) return;
                      onCreateCollection(newCollectionName.trim());
                      setNewCollectionName('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5" /> Oluştur
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setActiveCollectionId('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                    activeCollectionId === 'all'
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#F9FAFB] text-[#6B7280]'
                  }`}
                >
                  Tüm Kaydedilenler
                </button>
                {collections.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveCollectionId(c.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap ${
                      activeCollectionId === c.id
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-[#F9FAFB] text-[#6B7280]'
                    }`}
                  >
                    {c.name} ({c.post_ids.length})
                  </button>
                ))}
              </div>

              {activeSavedPosts.length === 0 ? (
                <p className="text-xs text-[#6B7280] text-center py-8">
                  Bu koleksiyonda henüz kaydedilmiş gönderi yok.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {activeSavedPosts.map((p) => {
                    const thumb = p.media_items?.[0]?.url || p.media_url;
                    return (
                      <div
                        key={p.id}
                        className="aspect-square rounded-2xl overflow-hidden border border-[#E5E7EB] bg-[#111827] relative group"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenPostDetail(p)}
                          className="w-full h-full text-left"
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={p.text}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="p-3 text-white text-xs line-clamp-4">{p.text}</div>
                          )}
                        </button>
                        {activeCollectionId !== 'all' && (
                          <button
                            type="button"
                            onClick={() => onRemoveFromCollection(activeCollectionId, p.id)}
                            title="Koleksiyondan çıkar"
                            className="absolute top-2 right-2 p-1.5 rounded-lg bg-[#DC2626] text-white opacity-0 group-hover:opacity-100 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Followers / Following / Requests Modal */}
      {followModal && (
        <div className="fixed inset-0 z-50 bg-[#111827]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <h4 className="font-bold text-sm">
                {followModal === 'followers'
                  ? 'Takipçiler'
                  : followModal === 'following'
                  ? 'Takip Edilenler'
                  : 'Bekleyen Takip İstekleri'}
              </h4>
              <button
                type="button"
                onClick={() => setFollowModal(null)}
                className="p-1.5 rounded-lg bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={followSearch}
                  onChange={(e) => setFollowSearch(e.target.value)}
                  placeholder="Takipçi veya kullanıcı ara..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827]"
                />
              </div>

              <div className="max-h-72 overflow-y-auto space-y-2">
                {modalUserList.length === 0 ? (
                  <p className="text-xs text-[#6B7280] text-center py-6">Liste boş.</p>
                ) : (
                  modalUserList.map((u) => (
                    <div
                      key={u.id}
                      className="p-2.5 rounded-xl bg-[#F9FAFB] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setFollowModal(null);
                          onOpenProfile(u.id);
                        }}
                        className="flex items-center gap-2.5 text-left min-w-0"
                      >
                        <UserAvatar src={u.avatar_url} name={u.full_name} size="sm" />
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-[#111827] truncate">
                            {u.full_name}
                          </div>
                          <div className="text-[11px] text-[#6B7280] truncate">@{u.username}</div>
                        </div>
                      </button>

                      {followModal === 'requests' ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onAcceptFollowRequest(u.id)}
                            className="p-1.5 rounded-lg bg-[#0F766E] text-white"
                            title="Onayla"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRejectFollowRequest(u.id)}
                            className="p-1.5 rounded-lg bg-white border border-[#E5E7EB] text-[#6B7280]"
                            title="Reddet"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        u.id !== currentUserId && (
                          <button
                            type="button"
                            onClick={() => onToggleFollow(u.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#111827]"
                          >
                            {u.followers_ids.includes(currentUserId) ? 'Takiptesin' : 'Takip Et'}
                          </button>
                        )
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Highlight Creator Modal */}
      {highlightModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <h4 className="font-bold text-sm">Yeni Hikâye Öne Çıkanı</h4>
              <button
                type="button"
                onClick={() => setHighlightModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!hlTitle.trim()) return;
                onCreateHighlight(hlTitle.trim(), hlCategory, hlStoryIds);
                setHighlightModalOpen(false);
              }}
              className="p-5 space-y-4"
            >
              <input
                type="text"
                required
                value={hlTitle}
                onChange={(e) => setHlTitle(e.target.value)}
                placeholder="Öne çıkan başlığı (Örn: AYT Fizik Notlarım)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827]"
              />
              <select
                value={hlCategory}
                onChange={(e) =>
                  setHlCategory(e.target.value as FrekansHighlight['category'])
                }
                className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm bg-white text-[#111827]"
              >
                <option value="Eğitim">Eğitim</option>
                <option value="Başarılar">Başarılar</option>
                <option value="Günlük">Günlük</option>
                <option value="Kitaplar">Kitaplar</option>
                <option value="Özel">Özel</option>
              </select>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#111827]">
                  Hikâyelerinden Seç ({ownStories.length})
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5 bg-[#F9FAFB] p-2.5 rounded-xl border border-[#E5E7EB]">
                  {ownStories.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">Önce en az bir hikâye oluşturmalısın.</p>
                  ) : (
                    ownStories.map((st) => (
                      <label key={st.id} className="flex items-center gap-2 text-xs text-[#111827] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hlStoryIds.includes(st.id)}
                          onChange={(e) =>
                            setHlStoryIds((prev) =>
                              e.target.checked
                                ? [...prev, st.id]
                                : prev.filter((id) => id !== st.id)
                            )
                          }
                        />
                        <span className="truncate">{st.caption || st.created_at}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setHighlightModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] text-[#111827] text-xs font-semibold"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold"
                >
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Highlight Preview Viewer */}
      {viewingHighlight && (
        <div className="fixed inset-0 z-50 bg-[#111827]/90 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-[#111827] text-white flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">{viewingHighlight.title}</div>
                <div className="text-[11px] text-white/75">{viewingHighlight.category}</div>
              </div>
              <button
                type="button"
                onClick={() => setViewingHighlight(null)}
                className="p-1.5 rounded-lg bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 max-h-96 overflow-y-auto">
              {stories
                .filter((s) => viewingHighlight.story_ids.includes(s.id))
                .map((st) => (
                  <div
                    key={st.id}
                    className={`p-4 rounded-xl bg-gradient-to-br ${
                      st.bg_gradient || viewingHighlight.cover_gradient
                    } text-white text-xs space-y-2`}
                  >
                    {st.media_url && (
                      <img
                        src={st.media_url}
                        alt={st.caption || 'Öne çıkan'}
                        loading="lazy"
                        className="w-full h-36 object-cover rounded-lg"
                      />
                    )}
                    <p className="font-semibold">{st.caption}</p>
                    <div className="text-[10px] text-white/75">{st.created_at}</div>
                  </div>
                ))}
              {viewingHighlight.story_ids.length === 0 && (
                <p className="text-xs text-[#6B7280] text-center py-6">
                  Bu koleksiyonda henüz hikâye bulunmuyor.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal (with Avatar/Cover Upload + Crop + Privacy) */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-xl border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <h4 className="font-bold text-base">Frekans Profilini Düzenle</h4>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-1.5 rounded-lg bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {editError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}
              {editNotice && (
                <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs text-[#0F766E]">
                  {editNotice}
                </div>
              )}

              {/* Avatar & Cover Media Controls */}
              <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      src={profileUser.avatar_url}
                      name={profileUser.full_name}
                      size="md"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-[#111827]">Profil Fotoğrafı</div>
                      <div className="text-[#6B7280]">PNG, JPG, WebP · Maks 5 MB</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleSelectImage('avatar', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827]"
                    >
                      {uploadingTarget === 'avatar' ? 'Yükleniyor...' : 'Yükle & Kırp'}
                    </button>
                    {profileUser.avatar_url && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSocialProfile({ avatar_url: '' });
                          onUpdateStudent({ avatar_url: '' });
                        }}
                        className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626]"
                        title="Kaldır"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[#E5E7EB]">
                  <div className="text-xs">
                    <div className="font-bold text-[#111827]">Kapak Fotoğrafı</div>
                    <div className="text-[#6B7280]">16:9 geniş kapak · Maks 8 MB</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleSelectImage('cover', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827]"
                    >
                      {uploadingTarget === 'cover' ? 'Yükleniyor...' : 'Kapak Seç'}
                    </button>
                    {profileUser.cover_url && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSocialProfile({ cover_url: '' });
                          onUpdateStudent({ cover_url: '' });
                        }}
                        className="p-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626]"
                        title="Kaldır"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {uploadingTarget && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#0F766E]">
                      Fotoğraf işleniyor... %{uploadProgress}
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E5E7EB] overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Ad Soyad</label>
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Kullanıcı Adı
                  </label>
                  <div className="flex items-center rounded-xl border border-[#E5E7EB] focus-within:border-[#0F766E] bg-white overflow-hidden">
                    <span className="pl-3 pr-1 text-xs font-bold text-[#6B7280] select-none">@</span>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      value={editUsername}
                      onChange={(e) =>
                        setEditUsername(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9_]/g, '')
                            .slice(0, 24)
                        )
                      }
                      placeholder="kullanici_adi"
                      className="w-full pr-3 py-2 text-sm text-[#111827] focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B7280]">
                    Sadece küçük harf, rakam ve alt çizgi (_); 3–24 karakter
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">Biyografi</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Web Sitesi Bağlantısı
                  </label>
                  <input
                    type="text"
                    value={editWebsite}
                    onChange={(e) => setEditWebsite(e.target.value)}
                    placeholder="ornek.com"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Konum</label>
                  <input
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    placeholder="İstanbul, Türkiye"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827]"
                  />
                </div>
              </div>

              {/* Privacy Switches */}
              <div className="space-y-2 pt-2 border-t border-[#E5E7EB] text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] cursor-pointer">
                  <div>
                    <div className="font-bold text-[#111827]">Gizli Profil</div>
                    <div className="text-[#6B7280]">
                      Yalnızca onayladığın takipçiler gönderilerini ve hikâyelerini görebilir.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={editPrivate}
                    onChange={(e) => setEditPrivate(e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] cursor-pointer">
                  <span className="font-semibold text-[#111827]">
                    Diğer kullanıcılar beni etiketleyebilsin
                  </span>
                  <input
                    type="checkbox"
                    checked={editAllowTag}
                    onChange={(e) => setEditAllowTag(e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F9FAFB] cursor-pointer">
                  <span className="font-semibold text-[#111827]">
                    Gönderilerimde yorumlar varsayılan açık olsun
                  </span>
                  <input
                    type="checkbox"
                    checked={editAllowComments}
                    onChange={(e) => setEditAllowComments(e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                </label>
              </div>

              <div className="flex gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] text-[#111827] text-xs font-semibold"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 hidden" />
                  {savingEdit ? 'Kaydediliyor...' : 'Profili Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageCropModal
        isOpen={cropOpen}
        file={cropFile}
        aspect={cropTarget}
        onClose={() => {
          setCropOpen(false);
          setCropFile(null);
        }}
        onConfirmCrop={handleConfirmCrop}
      />
    </div>
  );
}
