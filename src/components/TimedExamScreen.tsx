import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  Flag,
  Loader2,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  CandidateAttemptMeta,
  CandidateQuestionItem,
  ExamResultSummary,
  formatExamTrackLabel,
  SavedAnswerEntry,
} from '../config/denemeSinaviConfig';
import {
  clearLocalExamDraft,
  loadLocalExamDraft,
  saveLocalExamDraft,
  saveProgressWithRetry,
  submitScholarshipExamAttempt,
} from '../services/denemeSinaviService';
import { MahfazaLogoMark } from './common/MahfazaLogoMark';

interface TimedExamScreenProps {
  attempt: CandidateAttemptMeta;
  accessPin: string;
  questions: CandidateQuestionItem[];
  initialSavedAnswers: Record<
    string,
    { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }
  >;
  onSubmitted: (result: ExamResultSummary) => void;
  onExit: () => void;
}

type SyncState = 'saved' | 'saving' | 'offline';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TimedExamScreen: React.FC<TimedExamScreenProps> = ({
  attempt,
  accessPin,
  questions,
  initialSavedAnswers,
  onSubmitted,
  onExit,
}) => {
  const [answers, setAnswers] = useState<
    Record<string, { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }>
  >(() => ({ ...initialSavedAnswers }));
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeSubjectTab, setActiveSubjectTab] = useState<string>('ALL');
  const [tabSwitchCount, setTabSwitchCount] = useState(attempt.tab_switch_count || 0);
  const [tabWarningVisible, setTabWarningVisible] = useState(false);

  const subjectTabs = useMemo(() => {
    const ordered: Array<{ name: string; firstIndex: number; total: number; answered: number }> = [];
    const lookup = new Map<string, number>();
    questions.forEach((q, idx) => {
      const subj = (q.subject || 'Genel').trim();
      const isAnswered = Boolean(answers[q.id]?.selected_option);
      const existingIdx = lookup.get(subj);
      if (existingIdx === undefined) {
        lookup.set(subj, ordered.length);
        ordered.push({ name: subj, firstIndex: idx, total: 1, answered: isAnswered ? 1 : 0 });
      } else {
        ordered[existingIdx].total += 1;
        if (isAnswered) ordered[existingIdx].answered += 1;
      }
    });
    return ordered;
  }, [questions, answers]);

  const paletteItems = useMemo(() => {
    return questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => activeSubjectTab === 'ALL' || (q.subject || 'Genel').trim() === activeSubjectTab);
  }, [questions, activeSubjectTab]);

  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [autoSubmitNotice, setAutoSubmitNotice] = useState(false);

  // Server-authoritative clock offset (immune to local clock tampering)
  const serverOffsetMsRef = useRef<number>(
    new Date(attempt.server_now).getTime() - Date.now()
  );
  const deadlineMs = useMemo(() => new Date(attempt.deadline_at).getTime(), [attempt.deadline_at]);

  const computeRemainingSeconds = useCallback(() => {
    const approxServerNow = Date.now() + serverOffsetMsRef.current;
    return Math.max(0, Math.ceil((deadlineMs - approxServerNow) / 1000));
  }, [deadlineMs]);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => computeRemainingSeconds());

  // Track dirty question IDs for batched sync (every 15s OR every 5 changes)
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const answersRef = useRef(answers);
  const tabSwitchRef = useRef(tabSwitchCount);
  const isFlushingRef = useRef(false);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    tabSwitchRef.current = tabSwitchCount;
  }, [tabSwitchCount]);

  // Recover any unsynced local IndexedDB/localStorage draft on mount/reload
  useEffect(() => {
    let active = true;
    loadLocalExamDraft(attempt.attempt_id).then((draft) => {
      if (!active || !draft) return;
      setAnswers((prev) => {
        const merged = { ...prev, ...draft.answers };
        answersRef.current = merged;
        return merged;
      });
      if (draft.tabSwitchCount > tabSwitchRef.current) {
        setTabSwitchCount(draft.tabSwitchCount);
        tabSwitchRef.current = draft.tabSwitchCount;
      }
      if (Array.isArray(draft.dirtyQuestionIds) && draft.dirtyQuestionIds.length > 0) {
        draft.dirtyQuestionIds.forEach((id) => dirtyIdsRef.current.add(id));
      }
    });
    return () => {
      active = false;
    };
  }, [attempt.attempt_id]);

  const persistLocalDraftNow = useCallback(
    (
      nextAnswers: Record<
        string,
        { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }
      >,
      nextTabSwitches: number
    ) => {
      void saveLocalExamDraft({
        attemptId: attempt.attempt_id,
        examCode: attempt.exam_code,
        answers: nextAnswers,
        tabSwitchCount: nextTabSwitches,
        dirtyQuestionIds: Array.from(dirtyIdsRef.current),
        updatedAt: new Date().toISOString(),
      });
    },
    [attempt.attempt_id, attempt.exam_code]
  );

  const flushDirtyBatch = useCallback(async () => {
    if (isFlushingRef.current || dirtyIdsRef.current.size === 0) return;
    isFlushingRef.current = true;
    setSyncState('saving');
    setSyncError(null);

    const idsToFlush = Array.from(dirtyIdsRef.current);
    const batchPayload: SavedAnswerEntry[] = idsToFlush.map((qid) => ({
      question_id: qid,
      selected_option: answersRef.current[qid]?.selected_option ?? null,
      is_flagged: Boolean(answersRef.current[qid]?.is_flagged),
    }));

    const res = await saveProgressWithRetry(
      attempt.exam_code,
      accessPin,
      batchPayload,
      tabSwitchRef.current,
      3
    );

    isFlushingRef.current = false;

    if (res.ok) {
      idsToFlush.forEach((id) => dirtyIdsRef.current.delete(id));
      setSyncState('saved');
      setLastSyncedAt(
        new Date().toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      persistLocalDraftNow(answersRef.current, tabSwitchRef.current);
    } else if (res.expired || res.already_submitted) {
      setSyncState('saved');
    } else {
      setSyncState('offline');
      setSyncError(res.error || 'Bağlantı bekleniyor — yanıtlarınız cihazda güvenle saklandı.');
    }
  }, [accessPin, attempt.exam_code, persistLocalDraftNow]);

  // Periodic batched flush every 15 seconds + on network reconnect
  useEffect(() => {
    const interval = window.setInterval(() => {
      void flushDirtyBatch();
    }, 15_000);

    const handleOnline = () => {
      void flushDirtyBatch();
    };

    window.addEventListener('online', handleOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', handleOnline);
    };
  }, [flushDirtyBatch]);

  // Tab-switch / window blur detection
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        setTabSwitchCount((prev) => {
          const next = prev + 1;
          tabSwitchRef.current = next;
          persistLocalDraftNow(answersRef.current, next);
          return next;
        });
        setTabWarningVisible(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [persistLocalDraftNow]);

  const handleFinalizeSubmit = useCallback(
    async (triggeredByTimer = false) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      setSubmitError(null);
      if (triggeredByTimer) setAutoSubmitNotice(true);

      const allAnswersPayload: SavedAnswerEntry[] = questions.map((q) => ({
        question_id: q.id,
        selected_option: answersRef.current[q.id]?.selected_option ?? null,
        is_flagged: Boolean(answersRef.current[q.id]?.is_flagged),
      }));

      const res = await submitScholarshipExamAttempt(
        attempt.exam_code,
        accessPin,
        allAnswersPayload,
        tabSwitchRef.current
      );

      setIsSubmitting(false);

      if (!res.ok || !res.result) {
        setSubmitError(
          res.error ||
            'Sınav teslim edilirken bağlantı sorunu oluştu. Yanıtlarınız cihazınızda saklıdır; tekrar deneyiniz.'
        );
        setShowSubmitModal(true);
        return;
      }

      await clearLocalExamDraft(attempt.attempt_id);
      onSubmitted(res.result);
    },
    [accessPin, attempt.attempt_id, attempt.exam_code, isSubmitting, onSubmitted, questions]
  );

  // Authoritative server-deadline countdown tick & auto-submit at 00:00
  useEffect(() => {
    const tick = window.setInterval(() => {
      const rem = computeRemainingSeconds();
      setRemainingSeconds(rem);
      if (rem <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleFinalizeSubmit(true);
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [computeRemainingSeconds, handleFinalizeSubmit]);

  const currentQuestion = questions[currentIndex];

  const handleSelectOption = (
    questionId: string,
    optionLabel: 'A' | 'B' | 'C' | 'D' | 'E' | null
  ) => {
    setAnswers((prev) => {
      const prevEntry = prev[questionId] || { selected_option: null, is_flagged: false };
      const nextSelected = prevEntry.selected_option === optionLabel ? null : optionLabel;
      const next = {
        ...prev,
        [questionId]: {
          selected_option: nextSelected,
          is_flagged: prevEntry.is_flagged,
        },
      };
      answersRef.current = next;
      dirtyIdsRef.current.add(questionId);
      persistLocalDraftNow(next, tabSwitchRef.current);
      if (dirtyIdsRef.current.size >= 5) {
        void flushDirtyBatch();
      }
      return next;
    });
  };

  const handleToggleFlag = (questionId: string) => {
    setAnswers((prev) => {
      const prevEntry = prev[questionId] || { selected_option: null, is_flagged: false };
      const next = {
        ...prev,
        [questionId]: {
          selected_option: prevEntry.selected_option,
          is_flagged: !prevEntry.is_flagged,
        },
      };
      answersRef.current = next;
      dirtyIdsRef.current.add(questionId);
      persistLocalDraftNow(next, tabSwitchRef.current);
      if (dirtyIdsRef.current.size >= 5) {
        void flushDirtyBatch();
      }
      return next;
    });
  };

  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id]?.selected_option)).length,
    [answers, questions]
  );
  const flaggedCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id]?.is_flagged)).length,
    [answers, questions]
  );
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const isTimeCritical = remainingSeconds <= 300;

  if (!currentQuestion) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Soru Seti Bulunamadı</h2>
          <p className="text-sm text-slate-600">
            Bu sınav oturumu için yayımlanmış soru bulunamadı. Lütfen yönetici ile iletişime geçiniz.
          </p>
          <button
            type="button"
            onClick={onExit}
            className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
          >
            Portala Dön
          </button>
        </div>
      </div>
    );
  }

  const currentAnswer = answers[currentQuestion.id] || {
    selected_option: null,
    is_flagged: false,
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Sticky Exam Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <MahfazaLogoMark size={34} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm sm:text-base text-slate-900 truncate">
                  {attempt.exam_title}
                </span>
                {attempt.is_test && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">
                    ERKEN TEST
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate">
                {attempt.full_name} · {formatExamTrackLabel(attempt.exam_track)} · Kod:{' '}
                <span className="font-mono font-semibold text-teal-700">{attempt.exam_code}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-4">
            {/* Sync Status Indicator */}
            <div
              className={`hidden sm:flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border ${
                syncState === 'offline'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : syncState === 'saving'
                  ? 'bg-sky-50 border-sky-200 text-sky-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
              title={syncError || `Son eşitleme: ${lastSyncedAt}`}
            >
              {syncState === 'offline' ? (
                <>
                  <CloudOff className="w-3.5 h-3.5" />
                  <span>Bağlantı bekleniyor</span>
                </>
              ) : syncState === 'saving' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Kaydediliyor...</span>
                </>
              ) : (
                <>
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Kaydedildi · {lastSyncedAt}</span>
                </>
              )}
            </div>

            {/* Authoritative Countdown Clock */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-sm sm:text-base font-extrabold border ${
                isTimeCritical
                  ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                  : 'bg-slate-900 border-slate-900 text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="px-3.5 sm:px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Sınavı Bitir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Tab-Switch / Offline Banners */}
      {tabWarningVisible && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Sınav sekmesinden ayrıldığınız tespit edildi (Toplam sekme değişikliği:{' '}
                <strong>{tabSwitchCount}</strong>). Lütfen sınav süresince bu pencerede kalınız.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTabWarningVisible(false)}
              className="text-amber-700 hover:text-amber-900 font-semibold shrink-0"
            >
              Anladım
            </button>
          </div>
        </div>
      )}

      {syncState === 'offline' && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 text-xs text-amber-900">
            <span>
              {syncError ||
                'Bağlantı geçici olarak kesildi. İşaretlediğiniz yanıtlar cihazınızda saklanıyor ve bağlantı geldiğinde otomatik gönderilecek.'}
            </span>
            <button
              type="button"
              onClick={() => void flushDirtyBatch()}
              className="underline font-bold shrink-0"
            >
              Şimdi Dene
            </button>
          </div>
        </div>
      )}

      {/* Main Focused Exam Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left/Center: Active Question Card */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-7 flex-1 flex flex-col">
            {/* Question Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-teal-700 text-white font-bold text-sm">
                  {currentQuestion.question_order}
                </span>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    {currentQuestion.subject}
                  </div>
                  {currentQuestion.topic && (
                    <div className="text-xs text-slate-500">{currentQuestion.topic}</div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {currentAnswer.selected_option && (
                  <button
                    type="button"
                    onClick={() => handleSelectOption(currentQuestion.id, null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Seçimi Temizle
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleFlag(currentQuestion.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition ${
                    currentAnswer.is_flagged
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>{currentAnswer.is_flagged ? 'İşaretli' : 'Kontrol Et'}</span>
                </button>
              </div>
            </div>

            {/* Question Image / Diagram (if provided via signed URL) */}
            {currentQuestion.asset_metadata?.image_signed_url && (
              <div className="my-5 bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col items-center">
                <img
                  src={currentQuestion.asset_metadata.image_signed_url}
                  alt={
                    currentQuestion.asset_metadata.image_alt ||
                    `Soru ${currentQuestion.question_order} görseli`
                  }
                  className="max-h-[420px] w-auto object-contain rounded-lg"
                />
                {currentQuestion.asset_metadata.diagram_caption && (
                  <p className="text-xs text-slate-500 mt-2">
                    {currentQuestion.asset_metadata.diagram_caption}
                  </p>
                )}
              </div>
            )}

            {/* Question Stem */}
            {currentQuestion.question_text && (
              <div className="my-5 text-[15px] sm:text-base leading-relaxed text-slate-900 whitespace-pre-line font-medium">
                {currentQuestion.question_text}
              </div>
            )}

            {/* Answer Options */}
            <div className="mt-2 space-y-2.5">
              {currentQuestion.options.map((opt) => {
                const isSelected = currentAnswer.selected_option === opt.option_label;
                return (
                  <button
                    key={opt.option_label}
                    type="button"
                    onClick={() => handleSelectOption(currentQuestion.id, opt.option_label)}
                    className={`w-full text-left p-3.5 sm:p-4 rounded-xl border-2 transition flex items-start gap-3.5 ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 transition ${
                        isSelected
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {opt.option_label}
                    </span>
                    <div className="flex-1 space-y-2">
                      {opt.option_text && (
                        <div className="text-sm sm:text-[15px] text-slate-800 leading-snug pt-0.5">
                          {opt.option_text}
                        </div>
                      )}
                      {opt.option_signed_url && (
                        <img
                          src={opt.option_signed_url}
                          alt={`${opt.option_label} seçeneği görseli`}
                          className="max-h-40 w-auto object-contain rounded-lg border border-slate-200 bg-white p-1"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Bottom Prev / Next Bar */}
            <div className="mt-auto pt-6 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-sm flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Önceki</span>
              </button>

              <span className="text-xs font-semibold text-slate-500">
                Soru {currentIndex + 1} / {questions.length}
              </span>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center gap-1.5"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Sınavı Tamamla</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right: Question Navigator Palette */}
        <aside className="lg:col-span-4 xl:col-span-3">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 sm:p-5 sticky top-20 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Soru Haritası</h3>
              <span className="text-xs font-semibold text-teal-700">
                {answeredCount}/{questions.length} Yanıtlandı
              </span>
            </div>

            {/* Subject-Tab Quick Filter & Direct Jump (Essential for 90–120 Question Exams) */}
            {subjectTabs.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSubjectTab('ALL')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    activeSubjectTab === 'ALL'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Tümü ({questions.length})
                </button>
                {subjectTabs.map((st) => {
                  const isActive = activeSubjectTab === st.name;
                  return (
                    <button
                      key={st.name}
                      type="button"
                      onClick={() => {
                        setActiveSubjectTab(st.name);
                        setCurrentIndex(st.firstIndex);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        isActive
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-teal-50 hover:border-teal-300'
                      }`}
                    >
                      {st.name} ({st.answered}/{st.total})
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-5 gap-2 max-h-[420px] overflow-y-auto pr-0.5">
              {paletteItems.map(({ q, idx }) => {
                const entry = answers[q.id];
                const isCurrent = idx === currentIndex;
                const isAnswered = Boolean(entry?.selected_option);
                const isFlagged = Boolean(entry?.is_flagged);

                let style = 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100';
                if (isCurrent) {
                  style = 'bg-slate-900 border-slate-900 text-white ring-2 ring-teal-500/40';
                } else if (isFlagged) {
                  style = 'bg-amber-50 border-amber-400 text-amber-900';
                } else if (isAnswered) {
                  style = 'bg-teal-50 border-teal-500 text-teal-900';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-10 rounded-lg border text-xs font-bold flex flex-col items-center justify-center leading-none transition ${style}`}
                  >
                    <span>{q.question_order}</span>
                    {entry?.selected_option && (
                      <span className="text-[10px] opacity-80 mt-0.5">{entry.selected_option}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Compact Legend */}
            <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px] text-slate-600">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-teal-50 border border-teal-500" />
                <span>Dolu ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-50 border border-slate-300" />
                <span>Boş ({unansweredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-50 border border-amber-400" />
                <span>Kontrol ({flaggedCount})</span>
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* Submission Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-slate-900">
                {autoSubmitNotice ? 'Sınav Süresi Doldu' : 'Sınavı Bitirmek İstiyor musunuz?'}
              </h3>
              <p className="text-sm text-slate-600">
                {autoSubmitNotice
                  ? 'Süreniz tamamlandı. İşaretlediğiniz yanıtlar değerlendirme için gönderiliyor.'
                  : 'Sınavı onayladıktan sonra yanıtlarınız sunucuda puanlanacak ve 360° analiz raporunuz oluşturulacaktır.'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-100">
                <div className="text-xl font-extrabold text-teal-800">{answeredCount}</div>
                <div className="text-xs font-semibold text-teal-700">İşaretli</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xl font-extrabold text-slate-800">{unansweredCount}</div>
                <div className="text-xs font-semibold text-slate-600">Boş</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-xl font-extrabold text-amber-800">{flaggedCount}</div>
                <div className="text-xs font-semibold text-amber-700">Kontrol</div>
              </div>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {submitError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              {!autoSubmitNotice && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  Sınava Dön
                </button>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleFinalizeSubmit(false)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Evet, Sınavı Teslim Et</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
