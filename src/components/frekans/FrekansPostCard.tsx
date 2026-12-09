import { useState } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  MapPin,
  BadgeCheck,
  Pin,
  Archive,
  Edit3,
  Trash2,
  Flag,
  Ban,
  UserPlus,
  UserCheck,
  Clock,
  FolderPlus,
  Award,
  Check,
  AlertTriangle,
  Repeat2,
  Quote,
} from 'lucide-react';
import {
  FrekansCollection,
  FrekansComment,
  FrekansPost,
  FrekansUser,
} from '../../types';
import { UserAvatar } from '../UserAvatar';
import { registerPlayingVideo, releasePlayingVideo } from './videoCoordinator';

interface FrekansPostCardProps {
  post: FrekansPost;
  currentUserId: string;
  currentUsername?: string;
  authorUser?: FrekansUser;
  comments: FrekansComment[];
  collections: FrekansCollection[];
  isFollowing: boolean;
  isPendingRequest: boolean;
  isReported: boolean;
  onOpenProfile: (userId: string) => void;
  onOpenDetail: (post: FrekansPost) => void;
  onToggleLike: (postId: string) => void;
  onEmojiReact: (postId: string, emoji: string) => void;
  onToggleSaveToCollection: (postId: string, collectionId?: string) => void;
  onSharePost: (post: FrekansPost) => void;
  onRepostPost?: (post: FrekansPost) => void;
  onQuotePost?: (post: FrekansPost) => void;
  onOpenCommunity?: (communityId: string) => void;
  onFilterSubject?: (subject: string) => void;
  onToggleFollow: (authorId: string) => void;
  onEditPost: (post: FrekansPost) => void;
  onDeletePost: (postId: string) => void;
  onToggleArchive: (postId: string) => void;
  onTogglePin: (postId: string) => void;
  onReportPost: (post: FrekansPost) => void;
  onBlockUser: (userId: string, name: string) => void;
  onQuickComment: (postId: string, text: string) => void;
  onSearchHashtag: (tag: string) => void;
}

const EMOJI_OPTIONS = ['👏', '🔥', '💡', '🎯'];

export function FrekansPostCard({
  post,
  currentUserId,
  currentUsername = '',
  authorUser,
  comments,
  collections,
  isFollowing,
  isPendingRequest,
  isReported,
  onOpenProfile,
  onOpenDetail,
  onToggleLike,
  onEmojiReact,
  onToggleSaveToCollection,
  onSharePost,
  onRepostPost,
  onQuotePost,
  onOpenCommunity,
  onFilterSubject,
  onToggleFollow,
  onEditPost,
  onDeletePost,
  onToggleArchive,
  onTogglePin,
  onReportPost,
  onBlockUser,
  onQuickComment,
  onSearchHashtag,
}: FrekansPostCardProps) {
  const [mediaIdx, setMediaIdx] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [quickComment, setQuickComment] = useState('');
  const [failedMediaKeys, setFailedMediaKeys] = useState<Record<string, boolean>>({});

  const isMine = post.author_id === currentUserId;
  const mediaList =
    post.media_items && post.media_items.length > 0
      ? post.media_items
      : post.media_url
      ? [
          {
            id: `${post.id}-m0`,
            url: post.media_url,
            type: (post.media_type || 'image') as 'image' | 'video',
          },
        ]
      : [];

  const visibleComments = comments.filter((c) => !c.hidden_by_owner);
  const topComments = visibleComments.filter((c) => !c.parent_id).slice(0, 2);

  const savedInAny =
    post.saved_by_me || collections.some((col) => col.post_ids.includes(post.id));

  const replyPerm = post.reply_permission || 'public';
  const normalizedUsername = currentUsername.trim().toLowerCase();
  const isMentioned = Boolean(
    normalizedUsername &&
      ((post.tagged_usernames || []).some((u) => u.toLowerCase() === normalizedUsername) ||
        post.text.toLowerCase().includes(`@${normalizedUsername}`))
  );
  const canReplyByPerm =
    isMine ||
    replyPerm === 'public' ||
    (replyPerm === 'followers' && isFollowing) ||
    (replyPerm === 'mentioned' && isMentioned);
  const canReply = post.allow_comments !== false && canReplyByPerm;
  const replyRestrictionMessage =
    post.allow_comments === false
      ? 'Bu gönderi için yorumlar kapatıldı.'
      : replyPerm === 'followers'
      ? 'Yalnızca yazarın takipçileri bu gönderiye yanıt verebilir.'
      : replyPerm === 'mentioned'
      ? 'Yalnızca gönderide bahsedilen kullanıcılar yanıt verebilir.'
      : null;

  const submitQuickComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickComment.trim() || !canReply) return;
    onQuickComment(post.id, quickComment.trim());
    setQuickComment('');
  };

  return (
    <article className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenProfile(post.author_id)}
            className="shrink-0 group"
          >
            <UserAvatar
              src={authorUser?.avatar_url ?? post.author_avatar}
              name={authorUser?.full_name ?? post.author_name}
              size="sm"
              ringClassName="border border-[#E5E7EB] group-hover:border-[#0F766E] transition"
            />
          </button>
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenProfile(post.author_id)}
              className="flex items-center gap-1.5 text-left group"
            >
              <span className="font-bold text-sm text-[#111827] truncate group-hover:text-[#0F766E] transition">
                {authorUser?.full_name ?? post.author_name}
              </span>
              {(authorUser?.verified ?? post.author_verified) && (
                <BadgeCheck className="w-4 h-4 text-[#0F766E] shrink-0" aria-label="Doğrulanmış" />
              )}
              {post.pinned && (
                <Pin className="w-3.5 h-3.5 text-[#D97706] shrink-0" aria-label="Sabitlenmiş" />
              )}
            </button>
            <div className="text-xs text-[#6B7280] flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenProfile(post.author_id)}
                className="hover:text-[#111827] transition"
              >
                @{authorUser?.username ?? post.author_username}
              </button>
              <span aria-hidden="true">·</span>
              <span>{post.created_at}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() =>
                  onFilterSubject ? onFilterSubject(post.subject_tag) : onSearchHashtag(post.subject_tag)
                }
                className="text-[#0F766E] hover:underline font-medium"
              >
                {post.subject_tag}
              </button>
              {post.community_name && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => post.community_id && onOpenCommunity?.(post.community_id)}
                    className="text-[#111827] hover:text-[#0F766E] font-semibold transition"
                  >
                    {post.community_name}
                  </button>
                </>
              )}
              {post.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 text-[#6B7280]">
                    <MapPin className="w-3 h-3" />
                    {post.location}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {!isMine && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.author_id)}
              className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold transition flex items-center gap-1 whitespace-nowrap ${
                isFollowing
                  ? 'bg-[#F9FAFB] text-[#111827] border border-[#E5E7EB] hover:bg-[#F3F4F6]'
                  : isPendingRequest
                  ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                  : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
              }`}
            >
              {isFollowing ? (
                <>
                  <UserCheck className="w-3.5 h-3.5" /> Takip Ediliyor
                </>
              ) : isPendingRequest ? (
                <>
                  <Clock className="w-3.5 h-3.5" /> İstek Gönderildi
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" /> Takip Et
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Gönderi seçenekleri"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#111827] transition"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              onMouseLeave={() => setMenuOpen(false)}
              className="absolute right-0 top-10 z-30 w-52 bg-white rounded-xl border border-[#E5E7EB] shadow-xl py-1.5 text-xs font-medium"
            >
              {isMine ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onEditPost(post);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F9FAFB] flex items-center gap-2 text-[#111827]"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#0F766E]" /> Gönderiyi Düzenle
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onTogglePin(post.id);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F9FAFB] flex items-center gap-2 text-[#111827]"
                  >
                    <Pin className="w-3.5 h-3.5 text-[#D97706]" />
                    {post.pinned ? 'Sabitlemeyi Kaldır' : 'Profile Sabitle'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleArchive(post.id);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F9FAFB] flex items-center gap-2 text-[#111827]"
                  >
                    <Archive className="w-3.5 h-3.5 text-[#6B7280]" />
                    {post.archived ? 'Arşivden Çıkar' : 'Arşivle'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onDeletePost(post.id);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#FEF2F2] flex items-center gap-2 text-[#DC2626]"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Kalıcı Olarak Sil
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onReportPost(post);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#FFFBEB] flex items-center gap-2 text-[#B45309]"
                  >
                    <Flag className="w-3.5 h-3.5" /> Gönderiyi Şikâyet Et
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onBlockUser(post.author_id, post.author_name);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#FEF2F2] flex items-center gap-2 text-[#DC2626]"
                  >
                    <Ban className="w-3.5 h-3.5" /> Kullanıcıyı Engelle
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media Carousel / Video */}
      {mediaList.length > 0 && (() => {
        const currentMedia = mediaList[mediaIdx];
        const mediaKey = currentMedia ? `${currentMedia.id}-${currentMedia.url}` : '';
        const isMediaBroken = Boolean(mediaKey && failedMediaKeys[mediaKey]);
        return (
          <div className="relative bg-[#111827] border-y border-[#E5E7EB]">
            {isMediaBroken ? (
              <div className="w-full h-56 flex flex-col items-center justify-center gap-2 text-white/80 text-xs p-4 text-center">
                <AlertTriangle className="w-6 h-6 text-[#F59E0B]" />
                <span>Medya yüklenemedi</span>
              </div>
            ) : currentMedia?.type === 'video' ? (
              <video
                src={currentMedia.url}
                preload="metadata"
                controls
                playsInline
                onPlay={(e) => registerPlayingVideo(e.currentTarget)}
                onPause={(e) => releasePlayingVideo(e.currentTarget)}
                onEnded={(e) => releasePlayingVideo(e.currentTarget)}
                onError={() =>
                  setFailedMediaKeys((prev) => ({ ...prev, [mediaKey]: true }))
                }
                className="w-full max-h-[520px] object-contain mx-auto"
              />
            ) : (
              <img
                src={currentMedia?.url}
                alt={currentMedia?.alt_text || `${post.author_name} paylaşımı`}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedMediaKeys((prev) => ({ ...prev, [mediaKey]: true }))
                }
                onClick={() => onOpenDetail(post)}
                className="w-full max-h-[520px] object-cover cursor-pointer"
              />
            )}

          {mediaList.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Önceki fotoğraf"
                disabled={mediaIdx === 0}
                onClick={() => setMediaIdx((i) => Math.max(0, i - 1))}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#111827]/70 text-white flex items-center justify-center disabled:opacity-30 hover:bg-[#111827]/90 transition"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Sonraki fotoğraf"
                disabled={mediaIdx >= mediaList.length - 1}
                onClick={() => setMediaIdx((i) => Math.min(mediaList.length - 1, i + 1))}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#111827]/70 text-white flex items-center justify-center disabled:opacity-30 hover:bg-[#111827]/90 transition"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#111827]/75 text-white text-[11px] font-semibold tabular-nums">
                {mediaIdx + 1} / {mediaList.length}
              </div>
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
                {mediaList.map((m, i) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`Görsel ${i + 1}`}
                    onClick={() => setMediaIdx(i)}
                    className={`h-1.5 rounded-full transition-all ${
                      i === mediaIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/50'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
          </div>
        );
      })()}

      {/* Body & Interactions */}
      <div className="p-4 sm:p-5 space-y-3">
        {/* Opt-in Academic Share Banner */}
        {post.academic_share && (
          <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#0F766E]">
                  {post.academic_share.label}
                </div>
                <div className="text-xs font-bold text-[#111827] truncate">
                  {post.academic_share.detail}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Embedded Quoted Post (Hairline Surface, No Accent Bar) */}
        {post.quoted_post && (
          <button
            type="button"
            onClick={() => onOpenDetail(post.quoted_post!)}
            className="w-full text-left p-3.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] space-y-1.5 transition"
          >
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-bold text-[#111827] truncate">
                {post.quoted_post.author_name}
              </span>
              <span className="text-[#6B7280]">@{post.quoted_post.author_username}</span>
              <span aria-hidden="true" className="text-[#6B7280]">·</span>
              <span className="text-[#0F766E] font-medium">{post.quoted_post.subject_tag}</span>
            </div>
            <p className="text-xs text-[#111827] leading-relaxed line-clamp-3">
              {post.quoted_post.text}
            </p>
          </button>
        )}

        {/* Action Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => onToggleLike(post.id)}
              className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                post.liked_by_me
                  ? 'bg-[#FEF2F2] text-[#DC2626]'
                  : 'bg-[#F9FAFB] text-[#111827] hover:bg-[#F3F4F6]'
              }`}
            >
              <Heart className={`w-4 h-4 ${post.liked_by_me ? 'fill-current' : ''}`} />
              <span className="tabular-nums">{post.likes_count}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDetail(post)}
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#111827] text-xs font-semibold transition flex items-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="tabular-nums">{visibleComments.length}</span>
            </button>

            {onRepostPost && (
              <button
                type="button"
                onClick={() => onRepostPost(post)}
                title={post.reposted_by_me ? 'Repostu geri al' : 'Yeniden paylaş (Repost)'}
                className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                  post.reposted_by_me
                    ? 'bg-[#F0FDFA] text-[#0F766E]'
                    : 'bg-[#F9FAFB] text-[#111827] hover:bg-[#F3F4F6]'
                }`}
              >
                <Repeat2 className="w-4 h-4" />
                {(post.reposts_count || 0) > 0 && (
                  <span className="tabular-nums">{post.reposts_count}</span>
                )}
              </button>
            )}

            {onQuotePost && (
              <button
                type="button"
                disabled={post.allow_quote === false}
                onClick={() => onQuotePost(post)}
                title={
                  post.allow_quote === false
                    ? 'Yazar bu gönderinin alıntılanmasına izin vermiyor'
                    : 'Alıntıla'
                }
                className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#111827] text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-40"
              >
                <Quote className="w-4 h-4" />
                <span className="hidden sm:inline">Alıntıla</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSharePost(post)}
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#111827] text-xs font-semibold transition flex items-center gap-1.5"
              title="Gönderi bağlantısını paylaş"
            >
              <Share2 className="w-4 h-4" />
              {(post.shares_count || 0) > 0 && (
                <span className="tabular-nums">{post.shares_count}</span>
              )}
            </button>
          </div>

          <div className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleSaveToCollection(post.id)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                savedInAny
                  ? 'bg-[#F0FDFA] text-[#0F766E]'
                  : 'bg-[#F9FAFB] text-[#111827] hover:bg-[#F3F4F6]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${savedInAny ? 'fill-current' : ''}`} />
              <span className="hidden sm:inline">{savedInAny ? 'Kaydedildi' : 'Kaydet'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSaveMenuOpen(!saveMenuOpen)}
              title="Koleksiyona ekle"
              aria-label="Koleksiyon seç"
              className="min-h-[40px] w-9 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#111827] flex items-center justify-center transition"
            >
              <FolderPlus className="w-4 h-4" />
            </button>

            {saveMenuOpen && (
              <div
                onMouseLeave={() => setSaveMenuOpen(false)}
                className="absolute right-0 bottom-11 z-30 w-52 bg-white rounded-xl border border-[#E5E7EB] shadow-xl p-2 space-y-1 text-xs"
              >
                <div className="px-2 py-1 font-bold text-[#111827] border-b border-[#E5E7EB]">
                  Koleksiyona Kaydet
                </div>
                {collections.map((col) => {
                  const inCol = col.post_ids.includes(post.id);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        onToggleSaveToCollection(post.id, col.id);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-[#F9FAFB] flex items-center justify-between text-left text-[#111827]"
                    >
                      <span className="truncate">{col.name}</span>
                      {inCol && <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Emoji Reactions */}
        <div className="flex flex-wrap items-center gap-1.5">
          {EMOJI_OPTIONS.map((emoji) => {
            const count = post.reaction_counts[emoji] || 0;
            const active = post.my_reaction === emoji;
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => onEmojiReact(post.id, emoji)}
                className={`px-2.5 py-1 rounded-lg text-xs transition flex items-center gap-1 border ${
                  active
                    ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E] font-semibold'
                    : 'bg-[#F9FAFB] border-transparent text-[#6B7280] hover:border-[#E5E7EB]'
                }`}
              >
                <span>{emoji}</span>
                {count > 0 && <span className="tabular-nums">{count}</span>}
              </button>
            );
          })}
        </div>

        {/* Caption & Tags */}
        <div className="text-sm text-[#111827] leading-relaxed">
          <button
            type="button"
            onClick={() => onOpenProfile(post.author_id)}
            className="font-bold mr-1.5 hover:text-[#0F766E]"
          >
            @{authorUser?.username ?? post.author_username}
          </button>
          <span>{post.text}</span>
        </div>

        {(post.hashtags.length > 0 || (post.tagged_usernames && post.tagged_usernames.length > 0)) && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            {post.hashtags.map((h, i) => (
              <button
                key={`${h}-${i}`}
                type="button"
                onClick={() => onSearchHashtag(h)}
                className="text-[#0F766E] hover:underline font-medium"
              >
                #{h}
              </button>
            ))}
            {post.tagged_usernames?.map((u, i) => (
              <span key={`${u}-${i}`} className="text-[#0F766E] font-medium">
                @{u}
              </span>
            ))}
          </div>
        )}

        {isReported && (
          <div className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 rounded-xl">
            Bu gönderi moderasyon incelemesine bildirildi.
          </div>
        )}

        {/* Top Comments Preview */}
        {visibleComments.length > 0 && (
          <div className="pt-2 border-t border-[#E5E7EB] space-y-1.5">
            {topComments.map((c) => (
              <div key={c.id} className="text-xs text-[#111827] flex items-start justify-between gap-2">
                <p className="min-w-0">
                  <span className="font-bold mr-1.5">@{c.author_username}</span>
                  <span className="text-[#111827]">{c.text}</span>
                </p>
                {c.likes_count > 0 && (
                  <span className="text-[11px] text-[#6B7280] tabular-nums shrink-0">
                    {c.likes_count} beğeni
                  </span>
                )}
              </div>
            ))}
            {visibleComments.length > 2 && (
              <button
                type="button"
                onClick={() => onOpenDetail(post)}
                className="text-xs font-semibold text-[#6B7280] hover:text-[#0F766E]"
              >
                Tüm {visibleComments.length} yorumu görüntüle
              </button>
            )}
          </div>
        )}

        {/* Quick Comment Form (or reply_permission / disabled notice) */}
        {!canReply ? (
          <div className="text-xs text-[#6B7280] pt-1">
            {replyRestrictionMessage || 'Bu gönderiye yanıt verilemez.'}
          </div>
        ) : (
          <form onSubmit={submitQuickComment} className="flex items-center gap-2 pt-2 border-t border-[#E5E7EB]">
            <input
              type="text"
              value={quickComment}
              onChange={(e) => setQuickComment(e.target.value)}
              placeholder="Yanıt ekle..."
              maxLength={300}
              className="flex-1 min-w-0 bg-[#F9FAFB] border border-[#E5E7EB] px-3 py-2 rounded-xl text-xs text-[#111827] focus:outline-none focus:ring-1 focus:ring-[#0F766E]"
            />
            <button
              type="submit"
              disabled={!quickComment.trim()}
              className="px-3.5 py-2 rounded-xl bg-[#111827] text-white text-xs font-semibold disabled:opacity-40 hover:bg-[#111827]/90 transition whitespace-nowrap"
            >
              Yanıtla
            </button>
          </form>
        )}
      </div>
    </article>
  );
}
