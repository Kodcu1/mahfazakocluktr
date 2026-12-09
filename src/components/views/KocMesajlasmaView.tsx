import { useState, useEffect, useRef, useMemo, KeyboardEvent } from 'react';
import {
  Send,
  Database,
  Check,
  CheckCheck,
  Search,
  Trash2,
  AlertTriangle,
  X,
  RefreshCw,
  ArrowLeft,
  MessageSquare,
  Loader2,
} from 'lucide-react';
import { CoachMessage, CoachProfile, StudentProfile, UserRole } from '../../types';
import { UserAvatar } from '../UserAvatar';
import {
  isIncomingUnreadMessage,
  PersistResult,
  SafeDeleteResult,
  sortCoachConversations,
} from '../../services/supabasePersistence';
import { getExamProfileSummaryLabel } from '../../config/exams';

interface KocMesajlasmaViewProps {
  student: StudentProfile;
  coachProfile?: CoachProfile;
  coachStudents?: Partial<StudentProfile>[];
  selectedThreadId?: string | null;
  onSelectStudent?: (studentId: string) => void;
  threadSummaries?: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
  currentUserId?: string;
  isDemoSession?: boolean;
  activeRole: UserRole;
  messages: CoachMessage[];
  loadingMessages?: boolean;
  schemaAvailable?: boolean;
  syncError?: string | null;
  onSendMessage: (text: string) => Promise<PersistResult> | void;
  onMarkMessagesRead?: (threadStudentId?: string) => void;
  onDeleteMessage?: (messageId: string) => Promise<SafeDeleteResult>;
  onClearMessages?: () => Promise<SafeDeleteResult>;
  onRetrySync?: () => void;
}

function getStudentProfileLabel(item?: Partial<StudentProfile> | null): string {
  if (!item) return 'Öğrenci';
  const examLabel = item.exam_type
    ? getExamProfileSummaryLabel(item.exam_type, item.ayt_field)
    : 'Öğrenci';
  return item.grade_level ? `${item.grade_level} · ${examLabel}` : examLabel;
}

function formatDayGroupLabel(iso?: string): string {
  if (!iso) return 'Bugün';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Bugün';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);
  if (diffDays === 0) return 'Bugün';
  if (diffDays === 1) return 'Dün';
  return d.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatMessageTimeOnly(msg: CoachMessage): string {
  if (msg.created_at_iso) {
    const d = new Date(msg.created_at_iso);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    }
  }
  return msg.created_at || '';
}

function formatThreadListTime(msg?: CoachMessage): string {
  if (!msg) return '';
  if (!msg.created_at_iso) return msg.created_at || '';
  const d = new Date(msg.created_at_iso);
  if (Number.isNaN(d.getTime())) return msg.created_at || '';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);
  if (diffDays === 0) {
    return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) return 'Dün';
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
}

export function KocMesajlasmaView({
  student,
  coachProfile,
  coachStudents = [],
  selectedThreadId,
  onSelectStudent,
  threadSummaries,
  currentUserId,
  isDemoSession = false,
  activeRole,
  messages,
  loadingMessages = false,
  schemaAvailable = false,
  syncError = null,
  onSendMessage,
  onMarkMessagesRead,
  onDeleteMessage,
  onClearMessages,
  onRetrySync,
}: KocMesajlasmaViewProps) {
  const [inputMsg, setInputMsg] = useState('');
  const [partnerQuery, setPartnerQuery] = useState('');
  const [threadFilter, setThreadFilter] = useState<'all' | 'unread'>('all');
  const [mobileView, setMobileView] = useState<'list' | 'chat'>(
    activeRole === 'student' ? 'chat' : 'list'
  );
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 768px)').matches;
  });
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<
    { type: 'single'; message: CoachMessage } | { type: 'clear' } | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const handleChange = () => setIsDesktopViewport(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const effectiveSelectedId =
    activeRole === 'coach'
      ? selectedThreadId !== undefined
        ? selectedThreadId
        : student.id || null
      : student.id || null;

  const selectedCoachStudent = useMemo(() => {
    if (activeRole !== 'coach' || !effectiveSelectedId) return null;
    return (
      coachStudents.find((s) => s.id === effectiveSelectedId) ||
      (student.id === effectiveSelectedId ? student : null)
    );
  }, [activeRole, coachStudents, effectiveSelectedId, student]);

  const isOwnMessage = (m: CoachMessage) => {
    if (currentUserId && m.sender_id) {
      return m.sender_id === currentUserId;
    }
    return m.sender_role === activeRole;
  };

  const unreadIncoming = useMemo(
    () =>
      messages.filter((m) => isIncomingUnreadMessage(m, activeRole, currentUserId)).length,
    [messages, activeRole, currentUserId]
  );

  // Mark incoming messages read ONLY when the conversation is actually loaded and visible on screen
  useEffect(() => {
    const isThreadVisible = isDesktopViewport || mobileView === 'chat';
    if (
      !loadingMessages &&
      unreadIncoming > 0 &&
      onMarkMessagesRead &&
      effectiveSelectedId &&
      isThreadVisible
    ) {
      onMarkMessagesRead(effectiveSelectedId);
    }
  }, [
    loadingMessages,
    unreadIncoming,
    onMarkMessagesRead,
    effectiveSelectedId,
    isDesktopViewport,
    mobileView,
  ]);

  useEffect(() => {
    setSendError(null);
    setDeleteError(null);
    setConfirmTarget(null);
  }, [effectiveSelectedId]);

  useEffect(() => {
    if (!loadingMessages && effectiveSelectedId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, effectiveSelectedId, loadingMessages]);

  // Auto-resize composer textarea cleanly up to ~128px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [inputMsg]);

  const handleConfirmDelete = async () => {
    if (!confirmTarget) return;
    setDeleting(true);
    setDeleteError(null);
    const res =
      confirmTarget.type === 'single'
        ? await onDeleteMessage?.(confirmTarget.message.id)
        : await onClearMessages?.();
    setDeleting(false);
    if (res && !res.ok) {
      setDeleteError(res.error || 'Mesaj silme işlemi tamamlanamadı.');
      return;
    }
    setConfirmTarget(null);
  };

  const hasActiveStudent = Boolean(effectiveSelectedId);
  const hasAssignedCoach = Boolean(
    coachProfile?.id || student.coach_id || isDemoSession || student.id === 'student-01'
  );
  const isSelfMessaging = Boolean(
    activeRole === 'coach' && coachProfile?.id && coachProfile.id === effectiveSelectedId
  );
  const canSendMessage =
    (activeRole === 'coach' ? hasActiveStudent : hasAssignedCoach) && !isSelfMessaging;

  const submitMessageText = async (rawText: string) => {
    const text = rawText.trim();
    if (!canSendMessage || !text || sending) return;
    setSendError(null);
    setInputMsg('');
    setSending(true);
    try {
      const res = await onSendMessage(text);
      if (res && !res.ok) {
        setSendError(res.error || 'Mesaj gönderilemedi. Lütfen bağlantınızı kontrol edin.');
        setInputMsg(text);
      }
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessageText(inputMsg);
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submitMessageText(inputMsg);
    }
  };

  const partnerName =
    activeRole === 'coach'
      ? selectedCoachStudent
        ? selectedCoachStudent.full_name || 'Öğrenci'
        : 'Konuşma Seçilmedi'
      : coachProfile?.full_name || student.coach_name || 'Atanmış Koç Yok';

  const partnerSubtitle =
    activeRole === 'coach'
      ? selectedCoachStudent
        ? getStudentProfileLabel(selectedCoachStudent)
        : 'Soldaki listeden bir öğrenci seçin'
      : hasAssignedCoach
      ? coachProfile?.title || student.coach_title || 'Akademik Koç'
      : 'Henüz bir koç ile eşleşmediniz';

  const partnerAvatar =
    activeRole === 'coach'
      ? selectedCoachStudent?.avatar_url
      : coachProfile?.avatar_url || student.coach_avatar;

  const lastMessage = messages[messages.length - 1];

  // Unread conversations on top (newest first), then read conversations by latest activity
  const coachPartnerRows = useMemo(() => {
    if (activeRole !== 'coach') return [];
    const baseList =
      coachStudents.length > 0 ? coachStudents : student.id ? [student] : [];

    const enriched = baseList.map((item) => {
      const itemId = item.id || '';
      const isSelected = Boolean(itemId && itemId === effectiveSelectedId);
      const summary = itemId ? threadSummaries?.[itemId] : undefined;
      const itemUnread =
        isSelected && !loadingMessages ? unreadIncoming : summary?.unreadCount ?? 0;
      const itemLastMessage =
        isSelected && !loadingMessages && messages.length > 0
          ? lastMessage
          : summary?.lastMessage;
      const parsedTs = itemLastMessage?.created_at_iso
        ? Date.parse(itemLastMessage.created_at_iso)
        : 0;
      return {
        item,
        itemId,
        name: item.full_name || 'Öğrenci',
        isSelected,
        unreadCount: itemUnread,
        itemLastMessage,
        lastMessageTs: Number.isNaN(parsedTs) ? 0 : parsedTs,
      };
    });

    const q = partnerQuery.trim().toLowerCase();
    const filtered = enriched.filter(({ item, unreadCount, itemLastMessage }) => {
      if (threadFilter === 'unread' && unreadCount === 0) return false;
      if (!q) return true;
      return (
        (item.full_name || '').toLowerCase().includes(q) ||
        (item.exam_type || '').toLowerCase().includes(q) ||
        (item.ayt_field || '').toLowerCase().includes(q) ||
        (item.grade_level || '').toLowerCase().includes(q) ||
        (itemLastMessage?.message || '').toLowerCase().includes(q)
      );
    });

    return sortCoachConversations(filtered);
  }, [
    activeRole,
    coachStudents,
    student,
    effectiveSelectedId,
    threadSummaries,
    loadingMessages,
    unreadIncoming,
    messages.length,
    lastMessage,
    threadFilter,
    partnerQuery,
  ]);

  const totalCoachUnreadCount = useMemo(() => {
    if (activeRole !== 'coach') return unreadIncoming;
    const baseList = coachStudents.length > 0 ? coachStudents : student.id ? [student] : [];
    return baseList.reduce((sum, item) => {
      const id = item.id || '';
      const isSel = Boolean(id && id === effectiveSelectedId && !loadingMessages);
      return sum + (isSel ? unreadIncoming : threadSummaries?.[id]?.unreadCount ?? 0);
    }, 0);
  }, [
    activeRole,
    coachStudents,
    student,
    effectiveSelectedId,
    loadingMessages,
    unreadIncoming,
    threadSummaries,
  ]);

  const matchesStudentPartner = useMemo(() => {
    const q = partnerQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      partnerName.toLowerCase().includes(q) ||
      partnerSubtitle.toLowerCase().includes(q) ||
      messages.some((m) => m.message.toLowerCase().includes(q))
    );
  }, [partnerQuery, partnerName, partnerSubtitle, messages]);

  const handleSelectPartner = (itemId: string) => {
    if (!itemId) return;
    if (itemId !== effectiveSelectedId) {
      onSelectStudent?.(itemId);
    }
    setMobileView('chat');
  };

  return (
    <div className="w-full space-y-3 overflow-x-hidden">
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-[#D97706]">
          <Database className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Mesajlaşma Senkronizasyonu:</span>{' '}
            {isDemoSession
              ? 'Demo oturumunda mesajlar tarayıcıda önizleme olarak çalışır.'
              : 'Mesajlaşma servisine geçici olarak ulaşılamadı; lütfen bağlantınızı kontrol edin.'}
          </div>
        </div>
      )}

      {/* Two-Panel Crisp Nordic Messaging Workspace */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E2E8F0] student-dark:border-slate-700/60 overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-14.5rem)] min-h-[540px] max-h-[760px]">
        {/* LEFT PANEL: Conversation List */}
        <aside
          className={`md:col-span-5 lg:col-span-4 border-b md:border-b-0 md:border-r border-[#E2E8F0] student-dark:border-slate-700/60 bg-[#FFFFFF] student-dark:bg-[#131B2E] flex-col min-h-0 ${
            mobileView === 'chat' ? 'hidden md:flex' : 'flex'
          }`}
          aria-label="Sohbet Listesi"
        >
          {/* List Header & Search */}
          <div className="px-4 py-3.5 border-b border-[#E2E8F0] student-dark:border-slate-700/60 space-y-2.5 bg-[#FFFFFF] student-dark:bg-[#131B2E] shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-bold text-sm text-[#111827] student-dark:text-white truncate">
                  {activeRole === 'coach' ? 'Sohbetler' : 'Mesajlarım'}
                </h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {totalCoachUnreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] student-dark:bg-sky-500/15 border border-[#99F6E4] student-dark:border-sky-500/30 text-[#0F766E] student-dark:text-sky-300 text-[11px] font-bold tabular-nums">
                    {totalCoachUnreadCount} okunmamış
                  </span>
                )}
                <span className="text-[11px] font-medium text-[#64748B] student-dark:text-slate-400 tabular-nums">
                  {activeRole === 'coach'
                    ? `${coachPartnerRows.length} kişi`
                    : `${messages.length} mesaj`}
                </span>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] student-dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={partnerQuery}
                onChange={(e) => setPartnerQuery(e.target.value)}
                placeholder={
                  activeRole === 'coach'
                    ? 'Kişi veya mesaj ara...'
                    : 'Koç veya mesaj içeriği ara...'
                }
                className="w-full pl-8 pr-8 py-2 rounded-xl bg-[#F8FAFC] student-dark:bg-[#1D2742] border border-[#E2E8F0] student-dark:border-slate-700/70 text-xs text-[#111827] student-dark:text-white placeholder:text-[#94A3B8] student-dark:placeholder:text-slate-400 focus:bg-white student-dark:focus:bg-[#1D2742] focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/20 transition"
              />
              {partnerQuery && (
                <button
                  type="button"
                  onClick={() => setPartnerQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#64748B] hover:text-[#111827]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {activeRole === 'coach' && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setThreadFilter('all')}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/30 ${
                    threadFilter === 'all'
                      ? 'bg-white text-[#111827] border border-[#E2E8F0] shadow-2xs'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  Tümü
                </button>
                <button
                  type="button"
                  onClick={() => setThreadFilter('unread')}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/30 ${
                    threadFilter === 'unread'
                      ? 'bg-white text-[#0F766E] border border-[#E2E8F0] shadow-2xs'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  <span>Okunmamış</span>
                  {totalCoachUnreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#0F766E] text-white text-[10px] font-bold tabular-nums">
                      {totalCoachUnreadCount}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Conversation Rows */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#F1F5F9]">
            {activeRole === 'coach' ? (
              coachPartnerRows.length > 0 ? (
                coachPartnerRows.map(
                  ({ item, itemId, name, isSelected, unreadCount, itemLastMessage }) => {
                    const itemSubtitle = getStudentProfileLabel(item);
                    const hasHistory = Boolean(itemLastMessage);
                    const lastIsMine = itemLastMessage ? isOwnMessage(itemLastMessage) : false;

                    return (
                      <button
                        key={itemId || name}
                        type="button"
                        onClick={() => handleSelectPartner(itemId)}
                        className={`w-full text-left px-3.5 py-3 transition flex items-center gap-3 min-h-[68px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E] ${
                          isSelected
                            ? 'bg-[#F0FDFA]'
                            : unreadCount > 0
                            ? 'bg-[#FFFFFF] hover:bg-[#F8FAFC]'
                            : 'bg-[#FFFFFF] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <UserAvatar
                          src={item.avatar_url}
                          name={name}
                          size="md"
                          ringClassName={
                            isSelected
                              ? 'border-2 border-[#0F766E]'
                              : unreadCount > 0
                              ? 'border border-[#0F766E]/50'
                              : 'border border-[#E2E8F0]'
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[13px] truncate ${
                                unreadCount > 0 || isSelected
                                  ? 'font-bold text-[#111827]'
                                  : hasHistory
                                  ? 'font-semibold text-[#111827]'
                                  : 'font-medium text-[#475569]'
                              }`}
                            >
                              {name}
                            </span>
                            {itemLastMessage && (
                              <span
                                className={`text-[11px] tabular-nums shrink-0 ${
                                  unreadCount > 0
                                    ? 'font-bold text-[#0F766E]'
                                    : 'font-medium text-[#64748B]'
                                }`}
                              >
                                {formatThreadListTime(itemLastMessage)}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                            {itemSubtitle}
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-1">
                            <span
                              className={`text-xs truncate flex-1 ${
                                unreadCount > 0
                                  ? 'font-semibold text-[#111827]'
                                  : hasHistory
                                  ? 'text-[#64748B]'
                                  : 'text-[#94A3B8] italic'
                              }`}
                            >
                              {itemLastMessage ? (
                                <>
                                  {lastIsMine && (
                                    <span className="text-[#0F766E] font-medium">Siz: </span>
                                  )}
                                  {itemLastMessage.message}
                                </>
                              ) : (
                                'Henüz mesaj yok'
                              )}
                            </span>
                            {unreadCount > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0F766E] text-white text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                                {unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  }
                )
              ) : (
                <div className="p-6 text-center text-xs text-[#64748B] space-y-1.5">
                  <p className="font-semibold text-[#111827]">
                    {threadFilter === 'unread'
                      ? 'Okunmamış mesaj yok'
                      : partnerQuery.trim()
                      ? 'Eşleşen sohbet bulunamadı'
                      : 'Henüz bağlı öğrenci bulunmuyor'}
                  </p>
                  <p>
                    {threadFilter === 'unread'
                      ? 'Tüm öğrenci görüşmeleri okundu.'
                      : partnerQuery.trim()
                      ? 'Farklı bir isim veya kelimeyle aramayı deneyin.'
                      : 'Öğrencileriniz davet kodunuzla katıldığında burada listelenir.'}
                  </p>
                </div>
              )
            ) : matchesStudentPartner ? (
              <button
                type="button"
                onClick={() => setMobileView('chat')}
                className="w-full text-left px-3.5 py-3.5 bg-[#F0FDFA] student-dark:bg-[#1D2742] flex items-center gap-3 min-h-[72px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E]"
              >
                <UserAvatar
                  src={partnerAvatar}
                  name={partnerName}
                  size="md"
                  ringClassName="border-2 border-[#0F766E] student-dark:border-sky-400"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[13px] text-[#111827] student-dark:text-white truncate">
                      {partnerName}
                    </span>
                    {lastMessage && (
                      <span className="text-[11px] font-medium text-[#64748B] student-dark:text-slate-400 tabular-nums shrink-0">
                        {formatThreadListTime(lastMessage)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#0F766E] student-dark:text-sky-400 font-medium truncate mt-0.5">
                    {partnerSubtitle}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="text-xs text-[#64748B] student-dark:text-slate-300 truncate flex-1">
                      {lastMessage ? (
                        <>
                          {isOwnMessage(lastMessage) && (
                            <span className="text-[#0F766E] student-dark:text-sky-400 font-medium">Siz: </span>
                          )}
                          {lastMessage.message}
                        </>
                      ) : (
                        'Henüz mesaj yok'
                      )}
                    </span>
                    {unreadIncoming > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                        {unreadIncoming}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ) : (
              <div className="p-6 text-center text-xs text-[#64748B] student-dark:text-slate-400">
                Aramanızla eşleşen konuşma bulunamadı.
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: Active Conversation */}
        <section
          className={`md:col-span-7 lg:col-span-8 flex-col min-h-0 bg-[#F8FAFC] student-dark:bg-[#0E1528] ${
            mobileView === 'list' ? 'hidden md:flex' : 'flex'
          }`}
          aria-label="Aktif Konuşma"
        >
          {/* Chat Header */}
          <div className="px-4 py-3 bg-white student-dark:bg-[#131B2E] border-b border-[#E2E8F0] student-dark:border-slate-700/60 text-[#111827] student-dark:text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileView('list')}
                className="md:hidden min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] student-dark:border-slate-700/70 bg-[#F8FAFC] student-dark:bg-[#1D2742] hover:bg-[#F1F5F9] student-dark:hover:bg-slate-800 text-xs font-semibold text-[#111827] student-dark:text-white inline-flex items-center gap-1 shrink-0"
                aria-label="Sohbet listesine dön"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Sohbetler</span>
              </button>
              <UserAvatar
                src={partnerAvatar}
                name={partnerName}
                size="md"
                ringClassName={
                  hasActiveStudent || (activeRole === 'student' && hasAssignedCoach)
                    ? 'border-2 border-[#0F766E] student-dark:border-sky-400'
                    : 'border border-[#E2E8F0] student-dark:border-slate-700'
                }
              />
              <div className="min-w-0">
                <h4 className="font-bold text-sm sm:text-[15px] text-[#111827] student-dark:text-white truncate">
                  {partnerName}
                </h4>
                <p className="text-xs text-[#64748B] student-dark:text-slate-400 truncate">
                  {partnerSubtitle}
                  {hasActiveStudent && !loadingMessages && messages.length > 0 && (
                    <span className="hidden sm:inline text-[#94A3B8] student-dark:text-slate-500 tabular-nums">
                      {' '}
                      · {messages.length} mesaj
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeRole === 'coach' &&
                hasActiveStudent &&
                messages.length > 0 &&
                onClearMessages && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmTarget({ type: 'clear' });
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sohbeti Temizle</span>
                  </button>
                )}
            </div>
          </div>

          {/* Messages Viewport */}
          <div className="flex-1 px-4 sm:px-6 py-4 overflow-y-auto space-y-1.5">
            {activeRole === 'coach' && !hasActiveStudent ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-white border border-[#E2E8F0] flex items-center justify-center text-[#0F766E]">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#111827]">
                    Mesajlaşmak için soldan bir kişi seçin
                  </p>
                  <p className="text-xs text-[#64748B] max-w-sm">
                    {coachStudents.length > 0
                      ? 'Listeden bir öğrenciye tıkladığınızda konuşma geçmişi yüklenir ve doğrudan yanıt yazabilirsiniz.'
                      : 'Henüz bağlı öğrenciniz yoksa davet kodunuzu paylaşarak öğrenci ekleyebilirsiniz.'}
                  </p>
                </div>
              </div>
            ) : loadingMessages ? (
              <div className="space-y-3 py-3" aria-label="Mesajlar yükleniyor">
                <div className="flex justify-start">
                  <div className="w-2/3 max-w-xs h-14 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
                </div>
                <div className="flex justify-end">
                  <div className="w-1/2 max-w-xs h-12 rounded-2xl bg-[#CCFBF1]/70 animate-pulse" />
                </div>
                <div className="flex justify-start">
                  <div className="w-3/5 max-w-sm h-16 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
                </div>
              </div>
            ) : syncError && messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#DC2626]">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#111827]">Mesajlar Yüklenemedi</p>
                  <p className="text-xs text-[#DC2626] max-w-md">{syncError}</p>
                </div>
                {onRetrySync && (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#0F766E] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#0F766E]" />
                    Tekrar Dene
                  </button>
                )}
              </div>
            ) : !canSendMessage ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2 text-xs text-[#64748B]">
                <MessageSquare className="w-6 h-6 text-[#94A3B8]" />
                <p className="font-semibold text-[#111827]">
                  {activeRole === 'coach'
                    ? 'Mesajlaşmak için soldan bir kişi seçin'
                    : 'Henüz bir akademik koç ile eşleşmediniz'}
                </p>
                {activeRole !== 'coach' && (
                  <p className="max-w-sm">
                    Koçunuzla eşleştiğinizde bu alandan doğrudan mesajlaşabilirsiniz.
                  </p>
                )}
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-white student-dark:bg-[#131B2E] border border-[#E2E8F0] student-dark:border-slate-700/60 flex items-center justify-center text-[#0F766E] student-dark:text-sky-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#111827] student-dark:text-white">
                  Henüz mesaj yok, ilk mesajı gönder
                </p>
                <p className="text-xs text-[#64748B] student-dark:text-slate-400">
                  Aşağıdaki alana mesajınızı yazıp Enter veya Gönder tuşuna basabilirsiniz.
                </p>
              </div>
            ) : (
              messages.map((m, idx) => {
                const isMine = isOwnMessage(m);
                const prev = idx > 0 ? messages[idx - 1] : null;
                const currentDayLabel = formatDayGroupLabel(m.created_at_iso);
                const prevDayLabel = prev ? formatDayGroupLabel(prev.created_at_iso) : null;
                const showDateDivider = idx === 0 || currentDayLabel !== prevDayLabel;
                const sameSenderAsPrev =
                  !showDateDivider && prev && isOwnMessage(prev) === isMine;

                return (
                  <div key={m.id}>
                    {showDateDivider && (
                      <div className="flex justify-center my-3">
                        <span className="px-3 py-1 rounded-lg bg-white student-dark:bg-[#131B2E] border border-[#E2E8F0] student-dark:border-slate-700/60 text-[11px] font-semibold text-[#64748B] student-dark:text-slate-400">
                          {currentDayLabel}
                        </span>
                      </div>
                    )}

                    <div
                      className={`group flex items-end gap-1.5 ${
                        isMine ? 'justify-end' : 'justify-start'
                      } ${sameSenderAsPrev ? 'mt-1' : 'mt-2.5'}`}
                    >
                      {isMine && activeRole === 'coach' && onDeleteMessage && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmTarget({ type: 'single', message: m });
                          }}
                          title="Mesajı Kalıcı Olarak Sil"
                          aria-label="Mesajı Kalıcı Olarak Sil"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEE2E2] transition shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <div
                        className={`max-w-[84%] sm:max-w-[72%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isMine
                            ? 'bg-[#0F766E] student-dark:bg-sky-500 text-white student-dark:text-slate-950 rounded-br-sm'
                            : 'bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white border border-[#E2E8F0] student-dark:border-slate-700/60 rounded-bl-sm'
                        }`}
                      >
                        <div>{m.message}</div>
                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums select-none ${
                            isMine ? 'text-white/80 student-dark:text-slate-900/75' : 'text-[#64748B] student-dark:text-slate-400'
                          }`}
                        >
                          <span>{formatMessageTimeOnly(m)}</span>
                          {isMine &&
                            (m.read ? (
                              <CheckCheck
                                className="w-3.5 h-3.5 text-[#99F6E4] student-dark:text-slate-950"
                                aria-label="Okundu"
                              />
                            ) : (
                              <Check
                                className="w-3.5 h-3.5 text-white/75 student-dark:text-slate-900/70"
                                aria-label="İletildi"
                              />
                            ))}
                        </div>
                      </div>

                      {!isMine && activeRole === 'coach' && onDeleteMessage && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmTarget({ type: 'single', message: m });
                          }}
                          title="Mesajı Kalıcı Olarak Sil"
                          aria-label="Mesajı Kalıcı Olarak Sil"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEE2E2] transition shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {(sendError || (syncError && messages.length > 0)) && (
            <div className="px-4 py-2.5 bg-[#FEF2F2] border-t border-[#FECACA] text-xs text-[#DC2626] flex items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium break-words">{sendError || syncError}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {sendError && inputMsg.trim() && canSendMessage && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void submitMessageText(inputMsg)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] font-semibold flex items-center gap-1 transition disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" /> Tekrar Dene
                  </button>
                )}
                {!sendError && syncError && onRetrySync && (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#FECACA] hover:bg-[#FEE2E2] text-[#DC2626] font-semibold flex items-center gap-1 transition"
                  >
                    <RefreshCw className="w-3 h-3" /> Tekrar Dene
                  </button>
                )}
                {sendError && (
                  <button
                    type="button"
                    onClick={() => setSendError(null)}
                    aria-label="Hata mesajını kapat"
                    className="p-1 rounded-lg hover:bg-[#FEE2E2]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Compose Input Bar (Enter = Send, Shift+Enter = Newline) */}
          <form
            onSubmit={handleSend}
            className="px-3.5 sm:px-4 py-3 bg-white student-dark:bg-[#131B2E] border-t border-[#E2E8F0] student-dark:border-slate-700/60 flex items-end gap-2.5 shrink-0"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              disabled={!canSendMessage || sending || loadingMessages}
              value={inputMsg}
              onChange={(e) => setInputMsg(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder={
                isSelfMessaging
                  ? 'Kendi hesabınıza mesaj gönderemezsiniz.'
                  : activeRole === 'coach' && !hasActiveStudent
                  ? 'Mesajlaşmak için soldan bir kişi seçin...'
                  : !canSendMessage
                  ? 'Mesajlaşma için eşleşme bekleniyor...'
                  : activeRole === 'coach'
                  ? `${partnerName} için mesaj yazın... (Enter ile gönder)`
                  : 'Koçunuza mesajınızı yazın... (Enter ile gönder)'
              }
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] student-dark:bg-[#1D2742] border border-[#E2E8F0] student-dark:border-slate-700/70 focus:bg-white student-dark:focus:bg-[#1D2742] focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/20 text-sm text-[#111827] student-dark:text-white placeholder:text-[#94A3B8] student-dark:placeholder:text-slate-400 resize-none leading-snug max-h-32 overflow-y-auto disabled:bg-[#F8FAFC] student-dark:disabled:bg-[#0E1528] disabled:text-[#64748B]"
            />
            <button
              type="submit"
              disabled={!canSendMessage || !inputMsg.trim() || sending || loadingMessages}
              className="min-h-[42px] px-4 sm:px-5 py-2.5 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#0D5E58] student-dark:hover:bg-sky-400 disabled:opacity-50 text-white student-dark:text-slate-950 font-semibold text-sm transition flex items-center gap-1.5 shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{sending ? 'Gönderiliyor...' : 'Gönder'}</span>
            </button>
          </form>
        </section>
      </div>

      {/* Permanent Message / Thread Delete Confirmation Modal */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-message-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E2E8F0] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="delete-message-title">
                  {confirmTarget.type === 'clear'
                    ? 'Sohbet Geçmişini Kalıcı Temizle'
                    : 'Mesajı Kalıcı Olarak Sil'}
                </span>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmTarget(null)}
                className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
                {confirmTarget.type === 'clear'
                  ? `${partnerName} ile olan tüm mesaj geçmişi (${messages.length} mesaj) veritabanından kalıcı olarak silinecektir. Bu işlem geri alınamaz.`
                  : `"${confirmTarget.message.message.slice(0, 80)}${
                      confirmTarget.message.message.length > 80 ? '...' : ''
                    }" mesajı veritabanından kalıcı olarak silinecektir. Devam etmek istiyor musunuz?`}
              </p>
              {deleteError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium">
                  {deleteError}
                </div>
              )}
              <div className="flex items-center gap-3 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmTarget(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#111827] text-xs font-semibold transition border border-[#E2E8F0]"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {deleting ? 'Siliniyor...' : 'Evet, Kalıcı Sil'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
