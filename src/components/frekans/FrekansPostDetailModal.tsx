import { useState } from 'react';
import {
  X,
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Edit3,
  Flag,
  EyeOff,
  CornerDownRight,
  BadgeCheck,
  MapPin,
  AlertTriangle,
  Repeat2,
  Quote,
} from 'lucide-react';
import { FrekansComment, FrekansPost, FrekansUser } from '../../types';
import { UserAvatar } from '../UserAvatar';
import { registerPlayingVideo, releasePlayingVideo } from './videoCoordinator';

interface FrekansPostDetailModalProps {
  post: FrekansPost | null;
  currentUserId: string;
  currentUsername?: string;
  isFollowingAuthor?: boolean;
  usersMap: Record<string, FrekansUser>;
  comments: FrekansComment[];
  onClose: () => void;
  onOpenProfile: (userId: string) => void;
  onToggleLikePost: (postId: string) => void;
  onToggleSavePost: (postId: string) => void;
  onSharePost: (post: FrekansPost) => void;
  onRepostPost?: (post: FrekansPost) => void;
  onQuotePost?: (post: FrekansPost) => void;
  onAddComment: (postId: string, text: string, parentId?: string) => void;
  onEditComment: (commentId: string, newText: string) => void;
  onDeleteComment: (commentId: string) => void;
  onToggleHideComment: (commentId: string) => void;
  onToggleLikeComment: (commentId: string) => void;
  onReportComment: (comment: FrekansComment) => void;
  onEditPost?: (post: FrekansPost) => void;
  onDeletePost?: (post: FrekansPost) => void;
}

export function FrekansPostDetailModal({
  post,
  currentUserId,
  currentUsername = '',
  isFollowingAuthor = false,
  usersMap,
  comments,
  onClose,
  onOpenProfile,
  onToggleLikePost,
  onToggleSavePost,
  onSharePost,
  onRepostPost,
  onQuotePost,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onToggleHideComment,
  onToggleLikeComment,
  onReportComment,
  onEditPost,
  onDeletePost,
}: FrekansPostDetailModalProps) {
  const [mediaIdx, setMediaIdx] = useState(0);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<FrekansComment | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});
  const [failedMediaKeys, setFailedMediaKeys] = useState<Record<string, boolean>>({});

  if (!post) return null;

  const isPostOwner = post.author_id === currentUserId;
  const author = usersMap[post.author_id];
  const replyPerm = post.reply_permission || 'public';
  const normalizedUsername = currentUsername.trim().toLowerCase();
  const isMentioned = Boolean(
    normalizedUsername &&
      ((post.tagged_usernames || []).some((u) => u.toLowerCase() === normalizedUsername) ||
        post.text.toLowerCase().includes(`@${normalizedUsername}`))
  );
  const canReplyByPerm =
    isPostOwner ||
    replyPerm === 'public' ||
    (replyPerm === 'followers' && isFollowingAuthor) ||
    (replyPerm === 'mentioned' && isMentioned);
  const canReply = post.allow_comments !== false && canReplyByPerm;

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

  const postComments = comments.filter(
    (c) => c.target_id === post.id && (!c.hidden_by_owner || isPostOwner)
  );
  const rootComments = postComments.filter((c) => !c.parent_id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !canReply) return;
    onAddComment(post.id, commentText.trim(), replyTarget?.id);
    if (replyTarget) {
      setExpandedReplies((prev) => ({ ...prev, [replyTarget.id]: true }));
    }
    setCommentText('');
    setReplyTarget(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#111827]/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xl w-full max-w-5xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 max-h-[92vh]">
        {/* Left Media Column */}
        <div className="lg:col-span-7 bg-[#111827] flex items-center justify-center relative min-h-[260px] max-h-[420px] lg:max-h-[88vh]">
          {mediaList.length > 0 ? (
            <>
              {(() => {
                const currentMedia = mediaList[mediaIdx];
                const mediaKey = currentMedia ? `${currentMedia.id}-${currentMedia.url}` : '';
                const isMediaBroken = Boolean(mediaKey && failedMediaKeys[mediaKey]);
                if (isMediaBroken) {
                  return (
                    <div className="flex flex-col items-center justify-center gap-2 text-white/80 text-xs p-6 text-center">
                      <AlertTriangle className="w-7 h-7 text-[#F59E0B]" />
                      <span>Medya yüklenemedi</span>
                    </div>
                  );
                }
                return currentMedia?.type === 'video' ? (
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
                    className="w-full h-full max-h-[85vh] object-contain"
                  />
                ) : (
                  <img
                    src={currentMedia?.url}
                    alt={currentMedia?.alt_text || 'Gönderi detayı'}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedMediaKeys((prev) => ({ ...prev, [mediaKey]: true }))
                    }
                    className="w-full h-full max-h-[85vh] object-contain"
                  />
                );
              })()}
              {mediaList.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={mediaIdx === 0}
                    onClick={() => setMediaIdx((i) => Math.max(0, i - 1))}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#111827]/65 text-white flex items-center justify-center disabled:opacity-30"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    disabled={mediaIdx >= mediaList.length - 1}
                    onClick={() => setMediaIdx((i) => Math.min(mediaList.length - 1, i + 1))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#111827]/65 text-white flex items-center justify-center disabled:opacity-30"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </>
          ) : (
            <div className="p-8 text-white max-w-md space-y-3 text-center">
              <div className="text-xs font-semibold text-[#D97706]">
                {post.subject_tag} · {post.created_at}
              </div>
              <p className="text-base leading-relaxed font-medium">{post.text}</p>
            </div>
          )}
        </div>

        {/* Right Details & Comments Column */}
        <div className="lg:col-span-5 flex flex-col max-h-[88vh] bg-white">
          <div className="px-4 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(post.author_id);
              }}
              className="flex items-center gap-2.5 text-left min-w-0"
            >
              <UserAvatar
                src={author?.avatar_url ?? post.author_avatar}
                name={author?.full_name ?? post.author_name}
                size="sm"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-bold text-sm text-[#111827] truncate">
                    {author?.full_name ?? post.author_name}
                  </span>
                  {(author?.verified ?? post.author_verified) && (
                    <BadgeCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
                  )}
                </div>
                <div className="text-[11px] text-[#6B7280] flex items-center gap-1 truncate">
                  <span>@{author?.username ?? post.author_username}</span>
                  {post.location && (
                    <>
                      <span>·</span>
                      <MapPin className="w-3 h-3" />
                      <span>{post.location}</span>
                    </>
                  )}
                </div>
              </div>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              {isPostOwner && onEditPost && (
                <button
                  type="button"
                  onClick={() => onEditPost(post)}
                  title="Gönderiyi Düzenle"
                  aria-label="Gönderiyi Düzenle"
                  className="p-2 rounded-xl hover:bg-[#F0FDFA] text-[#0F766E] transition"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              )}
              {isPostOwner && onDeletePost && (
                <button
                  type="button"
                  onClick={() => onDeletePost(post)}
                  title="Kalıcı Olarak Sil"
                  aria-label="Kalıcı Olarak Sil"
                  className="p-2 rounded-xl hover:bg-[#FEF2F2] text-[#DC2626] transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Kapat"
                className="p-2 rounded-xl hover:bg-[#F9FAFB] text-[#6B7280]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Caption & Scrollable Comments */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="pb-3 border-b border-[#E5E7EB] space-y-2">
              <div className="text-[11px] text-[#6B7280] flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#0F766E]">{post.subject_tag}</span>
                {post.community_name && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#111827]">{post.community_name}</span>
                  </>
                )}
                {replyPerm !== 'public' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {replyPerm === 'followers'
                        ? 'Yalnızca takipçiler yanıtlayabilir'
                        : 'Yalnızca bahsedilenler yanıtlayabilir'}
                    </span>
                  </>
                )}
              </div>
              <p className="text-sm text-[#111827] leading-relaxed">{post.text}</p>
              {post.quoted_post && (
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-1">
                  <div className="text-[11px] font-semibold text-[#6B7280]">
                    @{post.quoted_post.author_username} · {post.quoted_post.subject_tag}
                  </div>
                  <p className="text-xs text-[#111827]">{post.quoted_post.text}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2 text-xs text-[#0F766E]">
                {post.hashtags.map((h, i) => (
                  <span key={i}>#{h}</span>
                ))}
                {post.tagged_usernames?.map((u, i) => (
                  <span key={i} className="text-[#0F766E]">
                    @{u}
                  </span>
                ))}
              </div>
            </div>

            {rootComments.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#6B7280]">
                Henüz yorum yok. İlk yorumu sen yazabilirsin.
              </div>
            ) : (
              <div className="space-y-3.5">
                {rootComments.map((c) => {
                  const replies = postComments.filter((r) => r.parent_id === c.id);
                  const repliesOpen = expandedReplies[c.id] ?? replies.length <= 2;
                  const canEditOrDelete = c.author_id === currentUserId;
                  return (
                    <div
                      key={c.id}
                      className={`space-y-2 ${c.hidden_by_owner ? 'opacity-50' : ''}`}
                    >
                      <div className="flex items-start gap-2.5">
                        <UserAvatar
                          src={usersMap[c.author_id]?.avatar_url ?? c.author_avatar}
                          name={c.author_name}
                          size="xs"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          {editingCommentId === c.id ? (
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#0F766E] text-xs text-[#111827]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (editingText.trim()) {
                                    onEditComment(c.id, editingText.trim());
                                    setEditingCommentId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold"
                              >
                                Kaydet
                              </button>
                            </div>
                          ) : (
                            <p className="text-xs text-[#111827] leading-relaxed">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenProfile(c.author_id);
                                }}
                                className="font-bold mr-1.5 hover:text-[#0F766E]"
                              >
                                @{c.author_username}
                              </button>
                              <span>{c.text}</span>
                              {c.edited && (
                                <span className="text-[10px] text-[#6B7280] ml-1">(düzenlendi)</span>
                              )}
                              {c.hidden_by_owner && (
                                <span className="text-[10px] text-[#B45309] ml-1.5 font-semibold">
                                  [Gizlendi]
                                </span>
                              )}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280]">
                            <span>{c.created_at}</span>
                            <button
                              type="button"
                              onClick={() => onToggleLikeComment(c.id)}
                              className={`font-semibold ${
                                c.liked_by_me ? 'text-[#DC2626]' : 'hover:text-[#111827]'
                              }`}
                            >
                              Beğen {c.likes_count > 0 ? `(${c.likes_count})` : ''}
                            </button>
                            {canReply && (
                              <button
                                type="button"
                                onClick={() => setReplyTarget(c)}
                                className="font-semibold hover:text-[#0F766E]"
                              >
                                Yanıtla
                              </button>
                            )}
                            {canEditOrDelete && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(c.id);
                                    setEditingText(c.text);
                                  }}
                                  className="hover:text-[#0F766E] flex items-center gap-0.5"
                                >
                                  <Edit3 className="w-3 h-3" /> Düzenle
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteComment(c.id)}
                                  className="hover:text-[#DC2626] flex items-center gap-0.5"
                                >
                                  <Trash2 className="w-3 h-3" /> Sil
                                </button>
                              </>
                            )}
                            {isPostOwner && !canEditOrDelete && (
                              <button
                                type="button"
                                onClick={() => onToggleHideComment(c.id)}
                                className="hover:text-[#B45309] flex items-center gap-0.5"
                              >
                                <EyeOff className="w-3 h-3" />
                                {c.hidden_by_owner ? 'Göster' : 'Gizle'}
                              </button>
                            )}
                            {!canEditOrDelete && (
                              <button
                                type="button"
                                onClick={() => onReportComment(c)}
                                className="hover:text-[#B45309] flex items-center gap-0.5"
                              >
                                <Flag className="w-3 h-3" /> Şikâyet
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Nested Replies */}
                      {replies.length > 0 && (
                        <div className="pl-8 space-y-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedReplies((prev) => ({ ...prev, [c.id]: !repliesOpen }))
                            }
                            className="text-[11px] font-semibold text-[#6B7280] hover:text-[#0F766E] flex items-center gap-1"
                          >
                            <CornerDownRight className="w-3 h-3" />
                            {repliesOpen ? 'Yanıtları gizle' : `${replies.length} yanıtı gör`}
                          </button>

                          {repliesOpen &&
                            replies.map((rep) => (
                              <div key={rep.id} className="flex items-start gap-2">
                                <UserAvatar
                                  src={usersMap[rep.author_id]?.avatar_url ?? rep.author_avatar}
                                  name={rep.author_name}
                                  size="xs"
                                />
                                <div className="flex-1 min-w-0 space-y-0.5">
                                  <p className="text-xs text-[#111827]">
                                    <span className="font-bold mr-1">@{rep.author_username}</span>
                                    <span>{rep.text}</span>
                                  </p>
                                  <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
                                    <span>{rep.created_at}</span>
                                    <button
                                      type="button"
                                      onClick={() => onToggleLikeComment(rep.id)}
                                      className={rep.liked_by_me ? 'text-[#DC2626] font-semibold' : ''}
                                    >
                                      Beğen {rep.likes_count > 0 ? `(${rep.likes_count})` : ''}
                                    </button>
                                    {rep.author_id === currentUserId && (
                                      <button
                                        type="button"
                                        onClick={() => onDeleteComment(rep.id)}
                                        className="hover:text-[#DC2626]"
                                      >
                                        Sil
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Bar & Comment Input */}
          <div className="p-4 border-t border-[#E5E7EB] space-y-3 shrink-0 bg-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggleLikePost(post.id)}
                  className={`flex items-center gap-1.5 text-xs font-semibold ${
                    post.liked_by_me ? 'text-[#DC2626]' : 'text-[#111827]'
                  }`}
                >
                  <Heart className={`w-5 h-5 ${post.liked_by_me ? 'fill-current' : ''}`} />
                  <span className="tabular-nums">{post.likes_count}</span>
                </button>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                  <MessageCircle className="w-5 h-5" />
                  <span className="tabular-nums">{postComments.length}</span>
                </span>
                {onRepostPost && (
                  <button
                    type="button"
                    onClick={() => onRepostPost(post)}
                    className={`flex items-center gap-1 text-xs font-semibold ${
                      post.reposted_by_me ? 'text-[#0F766E]' : 'text-[#111827] hover:text-[#0F766E]'
                    }`}
                    title="Yeniden Paylaş (Repost)"
                  >
                    <Repeat2 className="w-5 h-5" />
                    {(post.reposts_count || 0) > 0 && (
                      <span className="tabular-nums">{post.reposts_count}</span>
                    )}
                  </button>
                )}
                {onQuotePost && (
                  <button
                    type="button"
                    disabled={post.allow_quote === false}
                    onClick={() => {
                      onClose();
                      onQuotePost(post);
                    }}
                    className="text-[#111827] hover:text-[#0F766E] disabled:opacity-40"
                    title="Alıntıla"
                  >
                    <Quote className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSharePost(post)}
                  className="text-[#111827] hover:text-[#0F766E]"
                  title="Paylaş"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => onToggleSavePost(post.id)}
                className={post.saved_by_me ? 'text-[#0F766E]' : 'text-[#111827]'}
                title="Kaydet"
              >
                <Bookmark className={`w-5 h-5 ${post.saved_by_me ? 'fill-current' : ''}`} />
              </button>
            </div>

            {replyTarget && (
              <div className="px-3 py-1.5 rounded-lg bg-[#F0FDFA] text-xs text-[#0F766E] flex items-center justify-between">
                <span>@{replyTarget.author_username} kullanıcısına yanıt veriliyor</span>
                <button type="button" onClick={() => setReplyTarget(null)}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!canReply ? (
              <p className="text-xs text-[#6B7280]">
                {post.allow_comments === false
                  ? 'Yorumlar bu gönderide kapalıdır.'
                  : replyPerm === 'followers'
                  ? 'Yalnızca yazarın takipçileri bu gönderiye yanıt verebilir.'
                  : 'Yalnızca gönderide bahsedilen kullanıcılar yanıt verebilir.'}
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={replyTarget ? 'Yanıtını yaz...' : 'Yorumunu yaz...'}
                  maxLength={300}
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  Gönder
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
