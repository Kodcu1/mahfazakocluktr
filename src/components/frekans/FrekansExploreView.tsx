import { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Heart,
  MessageCircle,
  Film,
  Layers,
  Hash,
  BadgeCheck,
  X,
  Users,
} from 'lucide-react';
import {
  FrekansCommunity,
  FrekansExploreCategory,
  FrekansPost,
  FrekansReel,
  FrekansUser,
} from '../../types';
import { UserAvatar } from '../UserAvatar';

interface FrekansExploreViewProps {
  posts: FrekansPost[];
  reels: FrekansReel[];
  users: FrekansUser[];
  communities?: FrekansCommunity[];
  initialQuery?: string;
  onOpenPostDetail: (post: FrekansPost) => void;
  onOpenReel: (reelId: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenCommunity?: (communityId: string) => void;
}

const EXPLORE_FILTERS: Array<'Tümü' | 'Popüler' | 'Yeni' | FrekansExploreCategory> = [
  'Tümü',
  'Popüler',
  'Yeni',
  'Eğitim',
  'Sınav hazırlığı',
  'Bilim',
  'Tarih',
  'Teknoloji',
  'Psikoloji',
  'Kitaplar',
  'Öğrenci yaşamı',
];

export function FrekansExploreView({
  posts,
  reels,
  users,
  communities = [],
  initialQuery = '',
  onOpenPostDetail,
  onOpenReel,
  onOpenProfile,
  onOpenCommunity,
}: FrekansExploreViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [activeFilter, setActiveFilter] = useState<string>('Tümü');
  const [searchScope, setSearchScope] = useState<'all' | 'people' | 'hashtags' | 'posts' | 'reels'>('all');

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const trimmed = query.trim().toLowerCase().replace(/^[@#]/, '');

  const searchResults = useMemo(() => {
    if (!trimmed) {
      return { people: [], hashtags: [] as string[], posts: [], reels: [], communities: [] as FrekansCommunity[] };
    }
    const matchedPeople = users.filter(
      (u) =>
        u.username.toLowerCase().includes(trimmed) ||
        u.full_name.toLowerCase().includes(trimmed)
    );

    const matchedCommunities = communities.filter(
      (c) =>
        c.name.toLowerCase().includes(trimmed) ||
        c.description.toLowerCase().includes(trimmed) ||
        c.category.toLowerCase().includes(trimmed)
    );

    const allTags = Array.from(
      new Set([
        ...posts.flatMap((p) => p.hashtags),
        ...reels.flatMap((r) => r.hashtags),
      ])
    );
    const matchedTags = allTags.filter((t) => t.toLowerCase().includes(trimmed));

    const matchedPosts = posts.filter(
      (p) =>
        !p.archived &&
        (p.text.toLowerCase().includes(trimmed) ||
          p.subject_tag.toLowerCase().includes(trimmed) ||
          (p.category || '').toLowerCase().includes(trimmed) ||
          (p.community_name || '').toLowerCase().includes(trimmed) ||
          p.hashtags.some((h) => h.toLowerCase().includes(trimmed)) ||
          p.author_username.toLowerCase().includes(trimmed))
    );

    const matchedReels = reels.filter(
      (r) =>
        r.caption.toLowerCase().includes(trimmed) ||
        r.subject_tag.toLowerCase().includes(trimmed) ||
        r.hashtags.some((h) => h.toLowerCase().includes(trimmed))
    );

    return {
      people: matchedPeople,
      hashtags: matchedTags,
      posts: matchedPosts,
      reels: matchedReels,
      communities: matchedCommunities,
    };
  }, [trimmed, users, posts, reels, communities]);

  const exploreItems = useMemo(() => {
    const publicPosts = posts.filter((p) => !p.archived && p.visibility !== 'followers');
    const filteredPosts =
      activeFilter === 'Tümü' || activeFilter === 'Popüler' || activeFilter === 'Yeni'
        ? publicPosts
        : publicPosts.filter(
            (p) => p.category === activeFilter || p.subject_tag === activeFilter
          );

    const sortedPosts =
      activeFilter === 'Popüler'
        ? [...filteredPosts].sort((a, b) => b.likes_count - a.likes_count)
        : filteredPosts;

    const filteredReels =
      activeFilter === 'Tümü' || activeFilter === 'Popüler' || activeFilter === 'Yeni'
        ? reels
        : reels.filter((r) => r.category === activeFilter || r.subject_tag === activeFilter);

    return {
      posts: sortedPosts,
      reels: filteredReels,
    };
  }, [posts, reels, activeFilter]);

  return (
    <div className="space-y-5">
      {/* Search Bar */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kullanıcı adı, ad soyad, #hashtag, ders veya içerik ara..."
            className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Aramayı Temizle"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Filter Bar */}
        {!trimmed && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {EXPLORE_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  activeFilter === cat
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-[#F9FAFB] text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Categorized Search Results vs Explore Visual Grid */}
      {trimmed ? (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-xl border border-[#E5E7EB] overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'people', label: `Kişiler (${searchResults.people.length})` },
                { id: 'hashtags', label: `Hashtagler (${searchResults.hashtags.length})` },
                { id: 'posts', label: `Gönderiler (${searchResults.posts.length})` },
                { id: 'reels', label: `Reels (${searchResults.reels.length})` },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSearchScope(s.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  searchScope === s.id
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#6B7280] hover:bg-[#F9FAFB]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {searchScope === 'all' && searchResults.communities.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-2.5">
              <h4 className="font-bold text-xs text-[#6B7280]">Topluluklar</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {searchResults.communities.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onOpenCommunity?.(c.id)}
                    className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] flex items-center gap-3 text-left transition"
                  >
                    <div className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] text-[#0F766E] flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-[#111827] truncate">{c.name}</div>
                      <div className="text-[11px] text-[#6B7280] truncate">
                        {c.category} · {c.members_count} üye
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(searchScope === 'all' || searchScope === 'people') && searchResults.people.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-2.5">
              <h4 className="font-bold text-xs text-[#6B7280]">Kişiler</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {searchResults.people.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onOpenProfile(u.id)}
                    className="p-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] flex items-center gap-3 text-left transition"
                  >
                    <UserAvatar src={u.avatar_url} name={u.full_name} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-bold text-xs text-[#111827]">
                        <span className="truncate">{u.full_name}</span>
                        {u.verified && <BadgeCheck className="w-3.5 h-3.5 text-[#0F766E]" />}
                      </div>
                      <div className="text-[11px] text-[#6B7280] truncate">
                        @{u.username} · {u.exam_type}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(searchScope === 'all' || searchScope === 'hashtags') && searchResults.hashtags.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-2.5">
              <h4 className="font-bold text-xs text-[#6B7280]">Hashtagler</h4>
              <div className="flex flex-wrap gap-2">
                {searchResults.hashtags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setQuery(tag)}
                    className="px-3 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-xs font-semibold text-[#0F766E] flex items-center gap-1 transition"
                  >
                    <Hash className="w-3.5 h-3.5" />
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(searchScope === 'all' || searchScope === 'posts') && searchResults.posts.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3">
              <h4 className="font-bold text-xs text-[#6B7280]">Gönderiler</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {searchResults.posts.map((p) => {
                  const thumb = p.media_items?.[0]?.url || p.media_url;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenPostDetail(p)}
                      className="aspect-square rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#111827] relative group text-left"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={p.text}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition"
                        />
                      ) : (
                        <div className="p-3 text-white text-xs line-clamp-4">{p.text}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(searchScope === 'all' || searchScope === 'reels') && searchResults.reels.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3">
              <h4 className="font-bold text-xs text-[#6B7280]">Reels Videoları</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {searchResults.reels.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onOpenReel(r.id)}
                    className={`aspect-[9/14] rounded-xl overflow-hidden bg-gradient-to-br ${r.poster_gradient} relative text-white p-3 flex flex-col justify-end text-left`}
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
                    <div className="relative z-10 bg-black/55 rounded-lg p-2 text-[11px] line-clamp-2">
                      {r.caption}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {searchResults.people.length === 0 &&
            searchResults.hashtags.length === 0 &&
            searchResults.posts.length === 0 &&
            searchResults.reels.length === 0 &&
            searchResults.communities.length === 0 && (
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-10 text-center text-xs text-[#6B7280]">
                &quot;{query}&quot; aramasıyla eşleşen sonuç bulunamadı.
              </div>
            )}
        </div>
      ) : (
        <div className="space-y-4">
          {communities.length > 0 && onOpenCommunity && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-[#111827] flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#0F766E]" />
                  Resmî Çalışma Toplulukları
                </h4>
                <span className="text-[11px] text-[#6B7280] tabular-nums">{communities.length} oda</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {communities.map((comm) => (
                  <button
                    key={comm.id}
                    type="button"
                    onClick={() => onOpenCommunity(comm.id)}
                    className="px-3 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] text-left shrink-0 transition"
                  >
                    <div className="text-xs font-bold text-[#111827] whitespace-nowrap">{comm.name}</div>
                    <div className="text-[10px] text-[#6B7280] whitespace-nowrap tabular-nums">
                      {comm.members_count} üye · {comm.is_member ? 'Üyesin' : comm.category}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {exploreItems.posts.length === 0 && exploreItems.reels.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-10 text-center text-xs text-[#6B7280]">
              Bu kategoride henüz paylaşım bulunmuyor.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {exploreItems.posts.map((p) => {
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
                        <span className="text-[11px] font-semibold text-[#99F6E4]">
                          {p.subject_tag}
                        </span>
                        <p className="text-xs leading-relaxed line-clamp-4">{p.text}</p>
                        <span className="text-[11px] text-[#FDE68A]">@{p.author_username}</span>
                      </div>
                    )}

                    {multiCount > 1 && (
                      <div className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/60 text-white">
                        <Layers className="w-3.5 h-3.5" />
                      </div>
                    )}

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

              {exploreItems.reels.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenReel(r.id)}
                  className={`aspect-square rounded-2xl overflow-hidden border border-[#E5E7EB] bg-gradient-to-br ${r.poster_gradient} relative group text-left`}
                >
                  {r.cover_url && (
                    <img
                      src={r.cover_url}
                      alt={r.caption}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                    />
                  )}
                  <div className="absolute top-2.5 right-2.5 px-2 py-1 rounded-lg bg-black/65 text-white flex items-center gap-1 text-[10px] font-semibold">
                    <Film className="w-3 h-3" /> Reels
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent text-white">
                    <div className="text-[11px] font-semibold text-[#99F6E4]">@{r.author_username}</div>
                    <p className="text-xs line-clamp-2">{r.caption}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
