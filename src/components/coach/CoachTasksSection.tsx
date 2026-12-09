import { useState, useEffect } from 'react';
import {
  Plus,
  Clock,
  Flag,
  Eye,
  CheckCircle2,
  X,
  AlertTriangle,
  Award,
  ShieldCheck,
  Ban,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  GameWorldConfig,
  StudentProfile,
  StudyTask,
  StudyTaskStatus,
  XpEconomyConfig,
} from '../../types';
import { StudySubjectDefinition } from '../../config/exams';
import { getXpRuleByEventKey } from '../../config/leagueAndXpConfig';
import { SafeDeleteResult } from '../../services/supabasePersistence';

interface CoachTasksSectionProps {
  student: StudentProfile;
  coachName: string;
  tasks: StudyTask[];
  subjects: StudySubjectDefinition[];
  xpEconomyConfig?: XpEconomyConfig;
  gameWorldConfig?: GameWorldConfig;
  externalCreateModalTrigger?: boolean;
  onConsumeCreateTrigger?: () => void;
  onAddTask: (task: StudyTask) => void;
  onReviewTask: (
    taskId: string,
    status: StudyTaskStatus,
    coachNote: string
  ) => { ok: boolean; message?: string };
  onDeleteTask?: (taskId: string) => Promise<SafeDeleteResult>;
}

const STATUS_FILTER_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'ALL', label: 'Tümü' },
  { id: 'OPEN', label: 'Açık & Devam Eden' },
  { id: 'PENDING_REVIEW', label: 'İnceleme Bekleyen' },
  { id: 'APPROVED', label: 'Onaylanan / Tamamlanan' },
  { id: 'REVISION', label: 'Revizyon İstenen' },
  { id: 'CANCELLED', label: 'İptal Edilen' },
];

export function CoachTasksSection({
  student,
  coachName,
  tasks,
  subjects,
  xpEconomyConfig,
  gameWorldConfig,
  externalCreateModalTrigger,
  onConsumeCreateTrigger,
  onAddTask,
  onReviewTask,
  onDeleteTask,
}: CoachTasksSectionProps) {
  const taskCompletionRule = getXpRuleByEventKey(xpEconomyConfig, 'task_completion');
  const defaultTaskXp =
    taskCompletionRule && !taskCompletionRule.active
      ? 0
      : Math.max(0, taskCompletionRule?.xpAmount ?? 50);
  const maxActiveBossQuests = gameWorldConfig?.general?.coachMaxActiveBossQuests ?? 3;
  const activeBossQuestCount = tasks.filter(
    (t) =>
      !t.completed &&
      t.status !== 'Onaylandı' &&
      t.status !== 'İptal edildi' &&
      ((t.priority === 'Yüksek' && t.difficulty === 'Zor') ||
        (t.description || '').includes('[MHFZ_BOSS]'))
  ).length;

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showTaskModal, setShowTaskModal] = useState(Boolean(externalCreateModalTrigger));
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<StudyTask | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (externalCreateModalTrigger) {
      setXpReward(String(defaultTaskXp));
      setShowTaskModal(true);
      onConsumeCreateTrigger?.();
    }
  }, [externalCreateModalTrigger, onConsumeCreateTrigger, defaultTaskXp]);

  // Create form states (all required Sprint 1 / Section 5 fields)
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [subject, setSubject] = useState(subjects[0]?.name || 'Matematik');
  const [topic, setTopic] = useState('');
  const [questionCount, setQuestionCount] = useState('40');
  const [duration, setDuration] = useState('45');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [priority, setPriority] = useState<'Düşük' | 'Orta' | 'Yüksek'>('Orta');
  const [difficulty, setDifficulty] = useState<'Kolay' | 'Orta' | 'Zor'>('Orta');
  const [xpReward, setXpReward] = useState(() => String(defaultTaskXp));
  const [requiresProof, setRequiresProof] = useState(true);
  const [taskType, setTaskType] = useState<'soru' | 'konu' | 'deneme' | 'tekrar'>('soru');
  const [formError, setFormError] = useState<string | null>(null);

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [inspectProof, setInspectProof] = useState<{ title: string; url: string; note?: string } | null>(
    null
  );

  const filteredTasks = tasks.filter((t) => {
    const st = t.status || (t.completed ? 'Tamamlandı' : 'Atandı');
    if (statusFilter === 'OPEN') {
      return st === 'Bekliyor' || st === 'Atandı' || st === 'Başlandı';
    }
    if (statusFilter === 'PENDING_REVIEW') {
      return (
        st === 'Kanıt Gönderildi' ||
        st === 'Kanıt gönderildi' ||
        st === 'İnceleme bekliyor'
      );
    }
    if (statusFilter === 'APPROVED') {
      return st === 'Onaylandı' || st === 'Tamamlandı';
    }
    if (statusFilter === 'REVISION') {
      return st === 'Revizyon' || st === 'Revizyon istendi';
    }
    if (statusFilter === 'CANCELLED') {
      return st === 'İptal edildi';
    }
    return true;
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Görev başlığı zorunludur.');
      return;
    }
    if (startDate && dueDate && dueDate < startDate) {
      setFormError('Son teslim tarihi başlangıç tarihinden önce olamaz.');
      return;
    }
    const qNum = parseInt(questionCount, 10);
    const durNum = parseInt(duration, 10);
    const xpNum = parseInt(xpReward, 10);
    if (Number.isNaN(durNum) || durNum < 5) {
      setFormError('Tahmini çalışma süresi en az 5 dakika olmalıdır.');
      return;
    }
    if (
      priority === 'Yüksek' &&
      difficulty === 'Zor' &&
      activeBossQuestCount >= maxActiveBossQuests
    ) {
      setFormError(
        `Yönetici kuralına göre öğrenci başına en fazla ${maxActiveBossQuests} aktif Yüksek/Zor (Boss) görev atanabilir.`
      );
      return;
    }

    const newTask: StudyTask = {
      id: `task-${Date.now()}`,
      student_id: student.id,
      title: title.trim(),
      description: desc.trim() || undefined,
      subject,
      topic: topic.trim() || undefined,
      target_questions: Number.isNaN(qNum) || qNum <= 0 ? undefined : qNum,
      duration_minutes: durNum,
      start_date: startDate,
      due_date: dueDate,
      priority,
      difficulty,
      xp_reward: Number.isNaN(xpNum) || xpNum < 0 ? 50 : xpNum,
      requires_proof: requiresProof,
      type: taskType,
      completed: false,
      xpAwarded: false,
      assigned_by: coachName,
      status: 'Atandı',
    };

    onAddTask(newTask);
    setTitle('');
    setDesc('');
    setTopic('');
    setShowTaskModal(false);
    setActionFeedback({
      type: 'success',
      text: `"${newTask.title}" görevi ${student.full_name} için oluşturuldu.`,
    });
    setTimeout(() => setActionFeedback(null), 4500);
  };

  const triggerReview = (task: StudyTask, nextStatus: StudyTaskStatus, defaultNote: string) => {
    const res = onReviewTask(task.id, nextStatus, noteDrafts[task.id]?.trim() || defaultNote);
    setActionFeedback({
      type: res.ok ? 'success' : 'error',
      text:
        res.message ||
        (res.ok ? `Görev durumu "${nextStatus}" olarak güncellendi.` : 'İşlem uygulanamadı.'),
    });
    setTimeout(() => setActionFeedback(null), 5000);
  };

  const handleConfirmDeleteTask = async () => {
    if (!confirmDeleteTask || !onDeleteTask) return;
    setDeletingTaskId(confirmDeleteTask.id);
    const res = await onDeleteTask(confirmDeleteTask.id);
    setDeletingTaskId(null);
    if (!res.ok) {
      setActionFeedback({
        type: 'error',
        text: res.error || 'Görev kalıcı olarak silinemedi.',
      });
      setConfirmDeleteTask(null);
      return;
    }
    setActionFeedback({
      type: 'success',
      text: res.warning
        ? `"${confirmDeleteTask.title}" silindi (${res.warning})`
        : `"${confirmDeleteTask.title}" görevi kalıcı olarak silindi.`,
    });
    setConfirmDeleteTask(null);
    setTimeout(() => setActionFeedback(null), 5000);
  };

  const getStatusBadgeClass = (st: string) => {
    if (st === 'Onaylandı' || st === 'Tamamlandı') {
      return 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]';
    }
    if (st === 'Revizyon' || st === 'Revizyon istendi') {
      return 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]';
    }
    if (st === 'Kanıt Gönderildi' || st === 'Kanıt gönderildi' || st === 'İnceleme bekliyor') {
      return 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]';
    }
    if (st === 'İptal edildi') {
      return 'bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB]';
    }
    return 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]';
  };

  return (
    <div className="space-y-4">
      {actionFeedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{actionFeedback.text}</span>
          </div>
          <button type="button" onClick={() => setActionFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-5 border-b border-[#E5E7EB] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#0F766E]">
              Görev Yaşam Döngüsü ve Kanıt Doğrulama · {student.full_name}
            </div>
            <h4 className="font-bold text-base text-[#111827] mt-0.5">
              Gelişmiş Görev Yönetimi
            </h4>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Kanıt zorunlu görevler öğrenci kanıt yüklemeden onaylanamaz; her görev için XP yalnızca bir kez işlenir.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (subjects.length > 0) setSubject(subjects[0].name);
              setFormError(null);
              setShowTaskModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 self-start lg:self-auto whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Yeni Görev Ata
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-3 bg-[#F9FAFB] border-b border-[#E5E7EB] flex items-center gap-1.5 overflow-x-auto">
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                statusFilter === opt.id
                  ? 'bg-[#0F766E] text-white'
                  : 'bg-white text-[#6B7280] border border-[#E5E7EB] hover:border-[#0F766E]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Task List */}
        {filteredTasks.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6B7280]">
            Bu filtrede görev kaydı bulunmuyor.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {filteredTasks.map((t) => {
              const effStatus = t.status || (t.completed ? 'Tamamlandı' : 'Atandı');
              const hasProof = Boolean(t.proof_image_url);
              const isAlreadyApproved = effStatus === 'Onaylandı';
              const isCancelled = effStatus === 'İptal edildi';
              const canApprove =
                !isAlreadyApproved &&
                !isCancelled &&
                (hasProof ||
                  effStatus === 'Kanıt Gönderildi' ||
                  effStatus === 'Kanıt gönderildi' ||
                  effStatus === 'İnceleme bekliyor');

              return (
                <div
                  key={t.id}
                  className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-start justify-between gap-4 hover:bg-[#F9FAFB]/70 transition"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] tabular-nums">
                      <span className="font-bold text-[#0F766E]">{t.subject}</span>
                      {t.topic && (
                        <>
                          <span>·</span>
                          <span>{t.topic}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {t.duration_minutes} dk
                      </span>
                      {t.target_questions && (
                        <>
                          <span>·</span>
                          <span>{t.target_questions} soru</span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        {t.start_date ? `${t.start_date} → ${t.due_date}` : `Teslim: ${t.due_date}`}
                      </span>
                      {t.priority && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <Flag className="w-3 h-3" /> {t.priority}
                          </span>
                        </>
                      )}
                      {t.difficulty && (
                        <>
                          <span>·</span>
                          <span>Zorluk: {t.difficulty}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className="font-semibold text-[#D97706]">
                        +{t.xp_reward ?? 50} XP
                      </span>
                    </div>

                    <h5 className="font-bold text-sm sm:text-base text-[#111827]">{t.title}</h5>
                    {t.description && <p className="text-xs text-[#6B7280]">{t.description}</p>}

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {hasProof ? (
                        <button
                          type="button"
                          onClick={() =>
                            setInspectProof({
                              title: t.title,
                              url: t.proof_image_url!,
                              note: t.proof_note,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0FDFA] text-[#0F766E] font-semibold hover:bg-[#99F6E4]/60 transition"
                        >
                          <Eye className="w-3.5 h-3.5" /> Kanıtı Görüntüle
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#D97706] font-medium">
                          {t.requires_proof !== false
                            ? 'Henüz öğrenci kanıtı gönderilmedi (Onay için kanıt bekleniyor)'
                            : 'Kanıt yüklemesi henüz yapılmadı'}
                        </span>
                      )}

                      {t.xpAwarded && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
                          <ShieldCheck className="w-3.5 h-3.5" /> XP Ödülü İşlendi (Mükerrer korumalı)
                        </span>
                      )}
                    </div>

                    {!isCancelled && (
                      <input
                        type="text"
                        value={noteDrafts[t.id] ?? t.coach_note ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Öğrenciye inceleme / revizyon açıklaması ekleyin..."
                        className="w-full max-w-lg px-3 py-1.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] text-xs mt-1 block focus:border-[#0F766E] focus:outline-none"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${getStatusBadgeClass(effStatus)}`}>
                      {effStatus}
                    </span>

                    {!isCancelled && !isAlreadyApproved && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            triggerReview(t, 'Onaylandı', 'Görev ve kanıt koç tarafından onaylandı.')
                          }
                          title={
                            canApprove
                              ? 'Kanıtı onayla'
                              : 'Öğrenci kanıt göndermeden görev onaylanamaz'
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${
                            canApprove
                              ? 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                              : 'bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB] hover:bg-[#E5E7EB]'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Onayla
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            triggerReview(
                              t,
                              'Revizyon istendi',
                              'Eksik adımları tamamlayıp güncel kanıtı yükleyin.'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-semibold flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Revizyona Gönder
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            triggerReview(t, 'İptal edildi', 'Görev koç tarafından iptal edildi.')
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] text-xs font-semibold flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5" /> İptal
                        </button>
                      </>
                    )}

                    {onDeleteTask && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTask(t)}
                        title="Görevi Kalıcı Olarak Sil"
                        aria-label="Görevi Kalıcı Olarak Sil"
                        className="px-2.5 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] text-xs font-semibold flex items-center gap-1 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Sil
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Task Modal */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between shrink-0">
              <div>
                <div className="text-[11px] text-[#0F766E] font-semibold">
                  Hedef Öğrenci: {student.full_name} ({student.exam_type})
                </div>
                <h4 className="font-bold text-base">Yeni Görev Oluştur ve Ata</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowTaskModal(false)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 overflow-y-auto space-y-4 flex-1">
              {formError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Görev Başlığı *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn: AYT Fizik Optik 40 Soru Çözümü"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Açıklama / Koç Yönergesi
                </label>
                <textarea
                  rows={2}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Kaynak adı, çözüm stratejisi, dikkat edilecek noktalar..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] resize-none focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Ders ({student.exam_type})
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.name}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Konu
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Örn: Geometrik Optik, Türev"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Soru Sayısı (Opsiyonel)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Tahmini Çalışma Süresi (dk) *
                  </label>
                  <input
                    type="number"
                    min={5}
                    required
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Başlangıç Tarihi
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Son Teslim Tarihi *
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Öncelik
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'Düşük' | 'Orta' | 'Yüksek')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="Düşük">Düşük</option>
                    <option value="Orta">Orta</option>
                    <option value="Yüksek">Yüksek</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Zorluk
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'Kolay' | 'Orta' | 'Zor')}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="Kolay">Kolay</option>
                    <option value="Orta">Orta</option>
                    <option value="Zor">Zor</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Kazanılacak XP {taskCompletionRule && !taskCompletionRule.active ? '(Kural Pasif)' : ''}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={xpReward}
                    onChange={(e) => setXpReward(e.target.value)}
                    disabled={Boolean(taskCompletionRule && !taskCompletionRule.active)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E] disabled:bg-[#F3F4F6] disabled:text-[#6B7280]"
                  />
                </div>

                <div className="flex items-end">
                  <label className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] cursor-pointer text-xs font-semibold text-[#111827]">
                    <span>Kanıt Gerekliliği Zorunlu</span>
                    <input
                      type="checkbox"
                      checked={requiresProof}
                      onChange={(e) => setRequiresProof(e.target.checked)}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Görev Türü
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['soru', 'konu', 'deneme', 'tekrar'] as const).map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setTaskType(tp)}
                      className={`py-2 rounded-xl text-xs font-bold uppercase border transition ${
                        taskType === tp
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-[#F9FAFB] text-[#111827] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      {tp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setShowTaskModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] font-semibold text-xs transition"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs transition"
                >
                  Görevi Ata
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Proof Modal */}
      {inspectProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/85 p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl border border-[#E5E7EB]">
            <div className="px-5 py-3.5 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between">
              <span className="font-bold text-sm truncate">{inspectProof.title}</span>
              <button
                type="button"
                onClick={() => setInspectProof(null)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#111827] flex items-center justify-center max-h-[70vh]">
              <img
                src={inspectProof.url}
                alt={inspectProof.title}
                className="max-h-[60vh] object-contain rounded-lg"
              />
            </div>
            {inspectProof.note && (
              <div className="p-4 bg-[#F9FAFB] border-t border-[#E5E7EB] text-xs text-[#111827]">
                <span className="font-bold text-[#111827]">Öğrenci Notu: </span>
                {inspectProof.note}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Permanent Task Delete Confirmation Modal */}
      {confirmDeleteTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-coach-task-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="delete-coach-task-title">Görevi Kalıcı Olarak Sil</span>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingTaskId)}
                onClick={() => setConfirmDeleteTask(null)}
                className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
                <strong>&ldquo;{confirmDeleteTask.title}&rdquo;</strong> ({confirmDeleteTask.subject}) görevi ve başka yerde referansı olmayan ekli görev kanıtı veritabanından kalıcı olarak silinecektir. Devam etmek istiyor musunuz?
              </p>
              <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={Boolean(deletingTaskId)}
                  onClick={() => setConfirmDeleteTask(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingTaskId)}
                  onClick={() => void handleConfirmDeleteTask()}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {deletingTaskId ? 'Siliniyor...' : 'Evet, Kalıcı Sil'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
