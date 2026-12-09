import { useState } from 'react';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  UserPlus,
  Share2,
  Film,
  AtSign,
  Eye,
  Check,
  X,
  Repeat2,
  Quote,
  Users,
} from 'lucide-react';
import { FrekansNotification, FrekansUser } from '../../types';
import { UserAvatar } from '../UserAvatar';

interface FrekansNotificationsViewProps {
  notifications: FrekansNotification[];
  pendingFollowers: FrekansUser[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClickNotification: (n: FrekansNotification) => void;
  onAcceptFollowRequest: (userId: string) => void;
  onRejectFollowRequest: (userId: string) => void;
}

function getTypeIcon(type: FrekansNotification['type']) {
  switch (type) {
    case 'like':
    case 'reaction':
      return <Heart className="w-3.5 h-3.5 text-[#DC2626]" />;
    case 'comment':
    case 'reply':
      return <MessageCircle className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'follow':
    case 'follow_request':
    case 'follow_accept':
      return <UserPlus className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'tag':
      return <AtSign className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'story':
      return <Eye className="w-3.5 h-3.5 text-[#D97706]" />;
    case 'share':
      return <Share2 className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'reel':
      return <Film className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'repost':
      return <Repeat2 className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'quote':
      return <Quote className="w-3.5 h-3.5 text-[#0F766E]" />;
    case 'community':
      return <Users className="w-3.5 h-3.5 text-[#0F766E]" />;
  }
}

export function FrekansNotificationsView({
  notifications,
  pendingFollowers,
  onMarkRead,
  onMarkAllRead,
  onClickNotification,
  onAcceptFollowRequest,
  onRejectFollowRequest,
}: FrekansNotificationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread' | 'interactions'>('all');
  const unreadCount = notifications.filter((n) => !n.read).length;

  const list =
    filter === 'unread'
      ? notifications.filter((n) => !n.read)
      : filter === 'interactions'
      ? notifications.filter((n) =>
          ['like', 'reaction', 'comment', 'reply', 'repost', 'quote', 'tag'].includes(n.type)
        )
      : notifications;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-[#111827]">Frekans Bildirimleri</h3>
            <p className="text-xs text-[#6B7280] tabular-nums">
              {unreadCount > 0 ? `${unreadCount} okunmamış bildirim` : 'Tüm bildirimler okundu'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filter === 'all' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Tümü
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filter === 'unread' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Okunmamış ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('interactions')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filter === 'interactions' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              Etkileşimler
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Tümünü Okundu İşaretle
            </button>
          )}
        </div>
      </div>

      {/* Follow Requests Inbox */}
      {pendingFollowers.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3">
          <h4 className="font-bold text-sm text-[#111827]">
            Takip İstekleri ({pendingFollowers.length})
          </h4>
          <div className="space-y-2.5">
            {pendingFollowers.map((u) => (
              <div
                key={u.id}
                className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <UserAvatar src={u.avatar_url} name={u.full_name} size="sm" />
                  <div className="text-xs">
                    <div className="font-bold text-[#111827]">{u.full_name}</div>
                    <div className="text-[#6B7280]">@{u.username} sizi takip etmek istiyor</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAcceptFollowRequest(u.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1 transition"
                  >
                    <Check className="w-3.5 h-3.5" /> Onayla
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectFollowRequest(u.id)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280] text-xs font-semibold flex items-center gap-1 transition"
                  >
                    <X className="w-3.5 h-3.5" /> Reddet
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Notifications List */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] divide-y divide-[#F3F4F6] overflow-hidden">
        {list.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#6B7280]">
            Gösterilecek bildirim bulunmuyor.
          </div>
        ) : (
          list.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                onMarkRead(n.id);
                onClickNotification(n);
              }}
              className={`p-4 flex items-center justify-between gap-3 cursor-pointer transition hover:bg-[#F9FAFB] ${
                !n.read ? 'bg-[#F0FDFA]/60' : 'bg-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar src={n.actor_avatar} name={n.actor_name} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs text-[#111827] leading-snug">
                    <span className="font-bold mr-1">{n.actor_name}</span>
                    <span>{n.text}</span>
                  </p>
                  <div className="flex items-center gap-2 text-[11px] text-[#6B7280] mt-0.5">
                    {getTypeIcon(n.type)}
                    <span>{n.created_at}</span>
                    {!n.read && <span className="text-[#0F766E] font-semibold">· Yeni</span>}
                  </div>
                </div>
              </div>

              {!n.read && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkRead(n.id);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] hover:text-[#0F766E] shrink-0 transition"
                >
                  Okundu
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
