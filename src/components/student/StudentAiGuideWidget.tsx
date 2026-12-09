import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Lock,
  Send,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ExamResult,
  StudentProfile,
  StudyLog,
  StudyTask,
  SubscriptionPlan,
  UserSubscription,
} from '../../types';
import {
  AI_QUOTA_EXCEEDED_MESSAGE,
  AiQuotaStatus,
  consumeAiDailyQuota,
  getAiDailyQuotaStatus,
} from '../../services/featureGate';
import {
  AI_UNCONFIGURED_BANNER,
  AiChatTurn,
  AiEngineMode,
  AiServerStatus,
  fetchAiServerStatus,
  sendStudentChatWithAi,
} from '../../services/aiAssistantService';

interface StudentAiGuideWidgetProps {
  userId: string;
  isSuperAdmin: boolean;
  subscription: UserSubscription | null | undefined;
  plans: SubscriptionPlan[];
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  onGoToPackages: () => void;
}

const STUDENT_QUICK_PROMPTS = [
  '🔥 Bugün neye odaklanayım?',
  '📊 Son denememi yorumla',
  '⚡ 25 Dk Pomodoro Meydan Okuması',
  '🔋 Enerjim düştü, taktik ver',
];

export function StudentAiGuideWidget({
  userId,
  isSuperAdmin,
  subscription,
  plans,
  student,
  tasks,
  exams,
  studyLogs,
  onGoToPackages,
}: StudentAiGuideWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [serverStatus, setServerStatus] = useState<AiServerStatus | null>(null);
  const [lastMode, setLastMode] = useState<AiEngineMode>('rule_based');
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaStatus>(() =>
    getAiDailyQuotaStatus({ userId, role: 'student', subscription, plans, isSuperAdmin })
  );
  const [turns, setTurns] = useState<AiChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const openTasksCount = useMemo(
    () =>
      tasks.filter(
        (t) => !t.completed && t.status !== 'Onaylandı' && t.status !== 'İptal edildi'
      ).length,
    [tasks]
  );

  // Sync quota & server status when opened
  useEffect(() => {
    setQuota(
      getAiDailyQuotaStatus({ userId, role: 'student', subscription, plans, isSuperAdmin })
    );
    if (!isOpen) return;
    let active = true;
    void fetchAiServerStatus().then((st) => {
      if (!active) return;
      setServerStatus(st);
      setLastMode(st.configured ? 'gemini' : 'rule_based');
    });
    return () => {
      active = false;
    };
  }, [isOpen, userId, subscription, plans, isSuperAdmin]);

  // Reset conversation when active student profile changes
  useEffect(() => {
    setBannerNotice(null);
    setTurns([
      {
        id: `student-init-${student.id || 'guest'}`,
        role: 'assistant',
        text: `Merhaba ${student.full_name || 'Öğrenci'}! Ben Mahfaza KoçBot. Şu an ${openTasksCount} açık görevin ve ${student.streak_days} günlük bir çalışma serin görünüyor. Bugün nereden başlamak istersin?`,
        createdAt: new Date().toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ]);
  }, [student.id]);

  useEffect(() => {
    if (isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [turns, loading, isOpen]);

  const handleSendPrompt = async (overridePrompt?: string) => {
    const clean = (overridePrompt ?? input).trim();
    if (!clean || loading) return;

    const currentQuota = getAiDailyQuotaStatus({
      userId,
      role: 'student',
      subscription,
      plans,
      isSuperAdmin,
    });
    if (!currentQuota.allowed) {
      setQuota(currentQuota);
      setBannerNotice(AI_QUOTA_EXCEEDED_MESSAGE);
      return;
    }

    const afterConsume = consumeAiDailyQuota({
      userId,
      role: 'student',
      subscription,
      plans,
      isSuperAdmin,
    });
    setQuota(afterConsume);

    if (!overridePrompt) setInput('');
    setBannerNotice(null);

    const userTurn: AiChatTurn = {
      id: `su-${Date.now()}`,
      role: 'user',
      text: clean,
      createdAt: new Date().toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setLoading(true);

    try {
      const res = await sendStudentChatWithAi({
        userId,
        planDailyLimit: currentQuota.dailyLimit,
        prompt: clean,
        history: nextHistory,
        student,
        tasks,
        exams,
        studyLogs,
      });

      if (res.quotaExceeded) {
        setBannerNotice(res.notice || AI_QUOTA_EXCEEDED_MESSAGE);
        setQuota(
          getAiDailyQuotaStatus({
            userId,
            role: 'student',
            subscription,
            plans,
            isSuperAdmin,
          })
        );
        return;
      }

      setLastMode(res.mode);
      if (res.notice) setBannerNotice(res.notice);

      setTurns((prev) => [
        ...prev,
        {
          id: `sa-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          mode: res.mode,
          createdAt: new Date().toLocaleTimeString('tr-TR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const effectiveMode: AiEngineMode =
    serverStatus?.configured && lastMode === 'gemini' ? 'gemini' : 'rule_based';

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Mahfaza AI KoçBot Rehberini Aç"
        className="fixed bottom-5 right-5 z-40 print-hidden px-4 py-2.5 min-h-[44px] rounded-2xl bg-[#0F766E] hover:bg-[#0D5E58] text-white text-xs font-bold shadow-lg border border-[#0F766E] inline-flex items-center gap-2 whitespace-nowrap transition"
      >
        <Sparkles className="w-4 h-4 shrink-0" />
        <span>✨ Mahfaza AI</span>
      </button>
    );
  }

  return (
    <div
      className="fixed inset-3 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[400px] sm:h-[min(600px,82vh)] z-50 bg-white rounded-3xl border border-[#E5E7EB] shadow-2xl flex flex-col overflow-hidden print-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mahfaza KoçBot Öğrenci Rehberi"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-[#E5E7EB] bg-white flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#111827]">
              <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0" />
              Mahfaza KoçBot
            </span>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap ${
                effectiveMode === 'gemini'
                  ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]'
                  : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB]'
              }`}
            >
              {effectiveMode === 'gemini' ? 'Canlı Gemini AI' : 'Akıllı Kural-Tabanlı Rehber'}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-[#6B7280] tabular-nums">
            <span>
              {quota.dailyLimit === null
                ? 'Günlük Hak: Sınırsız'
                : `Kalan: ${quota.remaining} / ${quota.dailyLimit}`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{quota.planName}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Mahfaza KoçBot Penceresini Kapat"
          className="p-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#6B7280] hover:text-[#111827] transition shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Read-only Guard Note */}
      <div className="px-4 py-2 bg-[#F9FAFB] border-b border-[#E5E7EB] flex items-center gap-1.5 text-[11px] text-[#6B7280] shrink-0">
        <Shield className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
        <span>
          Salt-okunur rehber: Görev tamamlama, deneme veya XP değerlerini değiştirmez.
        </span>
      </div>

      {/* Fallback or Quota Notice */}
      {!quota.allowed ? (
        <div className="mx-3 mt-3 p-3 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2 text-xs shrink-0">
          <div className="flex items-start gap-2 text-[#92400E]">
            <Lock className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <span className="font-semibold text-[#111827]">{AI_QUOTA_EXCEEDED_MESSAGE}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onGoToPackages();
            }}
            className="w-full py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] text-white font-semibold transition"
          >
            Paket Özelliklerini İncele
          </button>
        </div>
      ) : bannerNotice || (serverStatus && !serverStatus.configured) ? (
        <div className="mx-3 mt-3 p-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-start gap-2 text-[11px] text-[#6B7280] shrink-0">
          <AlertCircle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
          <span>{bannerNotice || AI_UNCONFIGURED_BANNER}</span>
        </div>
      ) : null}

      {/* Quick Prompts */}
      <div className="px-3 pt-3 pb-2 border-b border-[#E5E7EB] flex flex-wrap gap-1.5 shrink-0">
        {STUDENT_QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading || !quota.allowed}
            onClick={() => void handleSendPrompt(q)}
            className="px-2.5 py-1.5 rounded-xl bg-[#F9FAFB] hover:bg-[#F0FDFA] border border-[#E5E7EB] hover:border-[#99F6E4] text-[11px] font-semibold text-[#111827] transition text-left disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F9FAFB]">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                turn.role === 'user'
                  ? 'bg-[#0F766E] text-white'
                  : 'bg-white border border-[#E5E7EB] text-[#111827]'
              }`}
            >
              {turn.text}
              <div
                className={`mt-1 text-[10px] ${
                  turn.role === 'user' ? 'text-white/75' : 'text-[#6B7280]'
                }`}
              >
                {turn.createdAt}
                {turn.mode
                  ? ` · ${turn.mode === 'gemini' ? 'Gemini AI' : 'Kural-Tabanlı'}`
                  : ''}
              </div>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="px-3.5 py-2 rounded-2xl bg-white border border-[#E5E7EB] text-xs text-[#6B7280]">
              KoçBot yanıtlıyor...
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendPrompt();
        }}
        className="p-3 border-t border-[#E5E7EB] bg-white flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading || !quota.allowed}
          placeholder={
            quota.allowed ? 'Hedefin veya çalışma planınla ilgili sor...' : AI_QUOTA_EXCEEDED_MESSAGE
          }
          className="flex-1 px-3 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || !quota.allowed}
          aria-label="Mesaj Gönder"
          className="px-3.5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D5E58] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition min-h-[40px]"
        >
          <Send className="w-3.5 h-3.5" />
          Gönder
        </button>
      </form>
    </div>
  );
}
