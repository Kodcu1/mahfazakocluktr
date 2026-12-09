import { useState, useMemo, useRef } from 'react';
import {
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Upload,
  X,
  AlertTriangle,
  Award,
  Eye,
  Flag,
  Compass,
} from 'lucide-react';
import { GlobalQuestTemplate, StudentProfile, StudyTask } from '../../types';
import { ActiveTab } from '../Sidebar';
import { uploadImageToSupabaseBucket } from '../../services/supabaseCapabilities';
import {
  compressImageForUpload,
  replaceExtensionForMime,
} from '../../services/imageCompression';
import { decodeQuestTagMeta } from '../../config/leagueAndXpConfig';
import { PEDAGOGICAL_TYPE_LABELS } from '../../services/aiAssistantService';

interface GorevlerimViewProps {
  student: StudentProfile;
  tasks: StudyTask[];
  globalQuests?: GlobalQuestTemplate[];
  onToggleTask: (id: string) => void;
  onSubmitTaskProof: (taskId: string, proofUrl: string, note: string) => void;
  onNavigate?: (tab: ActiveTab) => void;
}

const GLOBAL_KIND_LABELS: Record<GlobalQuestTemplate['kind'], string> = {
  daily: 'Günlük Görev',
  weekly: 'Haftalık Görev',
  mastery: 'Ustalık Görevi',
  boss: 'Boss Görevi',
  seasonal: 'Sezonluk Etkinlik',
  group: 'Grup Görevi',
  challenge: 'Meydan Okuma',
};

export function GorevlerimView({
  student,
  tasks,
  globalQuests = [],
  onToggleTask,
  onSubmitTaskProof,
  onNavigate,
}: GorevlerimViewProps) {
  const [statusFilter, setStatusFilter] = useState<'Tümü' | 'Bekliyor' | 'Tamamlanan' | 'Revizyon'>('Tümü');
  const [proofModalTask, setProofModalTask] = useState<StudyTask | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [inspectUrl, setInspectUrl] = useState<{ title: string; url: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeGlobalQuests = useMemo(
    () =>
      globalQuests.filter(
        (q) => q.active && q.examTypes.includes(student.exam_type)
      ),
    [globalQuests, student.exam_type]
  );

  const publishedTasks = useMemo(
    () => tasks.filter((t) => t.published_to_student !== false),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    return publishedTasks.filter((t) => {
      const effectiveStatus = t.status || (t.completed ? 'Tamamlandı' : 'Bekliyor');
      if (statusFilter === 'Bekliyor') {
        return (
          effectiveStatus === 'Bekliyor' ||
          effectiveStatus === 'Atandı' ||
          effectiveStatus === 'Başlandı' ||
          effectiveStatus === 'Ertelendi' ||
          effectiveStatus === 'Yardım istendi' ||
          effectiveStatus === 'Kanıt Gönderildi' ||
          effectiveStatus === 'Kanıt gönderildi' ||
          effectiveStatus === 'İnceleme bekliyor'
        );
      }
      if (statusFilter === 'Tamamlanan') {
        return effectiveStatus === 'Tamamlandı' || effectiveStatus === 'Onaylandı';
      }
      if (statusFilter === 'Revizyon') {
        return effectiveStatus === 'Revizyon' || effectiveStatus === 'Revizyon istendi';
      }
      return true;
    });
  }, [publishedTasks, statusFilter]);

  const completedCount = publishedTasks.filter(
    (t) => t.completed || t.status === 'Tamamlandı' || t.status === 'Onaylandı'
  ).length;

  const handleSelectFile = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setBanner({ type: 'error', text: 'Yalnızca PNG, JPG veya WebP görseli seçebilirsiniz.' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setBanner({ type: 'error', text: 'Kanıt görseli maksimum 10 MB olabilir.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProofFile(file);
      setProofPreview(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  const handleSendProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofModalTask || !proofPreview) return;

    setUploading(true);
    let finalUrl = proofPreview;
    let storageNotice = '';

    if (proofFile) {
      const uploadFile = await compressImageForUpload(proofFile);
      const normalizedName = replaceExtensionForMime(uploadFile.name, uploadFile.type);
      const safeName = normalizedName.replace(/[^a-zA-Z0-9._-]/g, '');
      const uploadRes = await uploadImageToSupabaseBucket(
        'study-proofs',
        `${student.id}/task_${proofModalTask.id}_${Date.now()}_${safeName}`,
        uploadFile
      );
      if (uploadRes.ok && uploadRes.publicUrl) {
        finalUrl = uploadRes.publicUrl;
      } else {
        storageNotice =
          ' (Storage bucket henüz oluşturulmadığından kanıt aktif oturumda koça iletildi.)';
      }
    }

    onSubmitTaskProof(proofModalTask.id, finalUrl, proofNote.trim());
    setUploading(false);
    setProofModalTask(null);
    setProofFile(null);
    setProofPreview('');
    setProofNote('');

    setBanner({
      type: storageNotice ? 'warning' : 'success',
      text: `Görev tamamlama kanıtın koçun ${student.coach_name} incelemesine gönderildi. Koç onayladığında XP hesabına tanımlanır.${storageNotice}`,
    });
    setTimeout(() => setBanner(null), 6000);
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {banner && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-start justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 border-[#99F6E4] student-dark:border-emerald-500/35 text-[#0F766E] student-dark:text-emerald-300'
              : banner.type === 'warning'
              ? 'bg-[#FFFBEB] student-dark:bg-amber-500/15 border-[#FDE68A] student-dark:border-amber-400/35 text-[#D97706] student-dark:text-amber-300'
              : 'bg-[#FEF2F2] student-dark:bg-rose-500/15 border-[#FECACA] student-dark:border-rose-500/35 text-[#DC2626] student-dark:text-rose-300'
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header — strictly coach-assigned tasks */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 sm:p-6 border border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
            Koç Atamalı Görev Sistemi · {student.coach_name}
          </div>
          <h3 className="text-xl font-bold text-[#111827] student-dark:text-white mt-1">
            Görevlerim
          </h3>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-1">
            Görevler yalnızca akademik koçun tarafından atanır. Kanıt gerektiren görevlerde XP koç onayından sonra tanımlanır.
          </p>
        </div>

        <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] px-4 py-3 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 text-center shrink-0 tabular-nums">
          <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">Tamamlanan</div>
          <div className="text-lg font-extrabold text-[#111827] student-dark:text-white">
            {completedCount} / {publishedTasks.length}
          </div>
        </div>
      </div>

      {/* Global Academy Quests */}
      {activeGlobalQuests.length > 0 && (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0F766E] student-dark:text-sky-400">
              <Compass className="w-4 h-4" />
              Akademi Dünya Görevleri ({student.exam_type})
            </div>
            <span className="text-[11px] font-semibold text-[#6B7280] student-dark:text-slate-400 tabular-nums">
              {activeGlobalQuests.length} aktif etkinlik
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {activeGlobalQuests.map((gq) => (
              <div
                key={gq.id}
                className="p-3.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/70 space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#F0FDFA] student-dark:bg-sky-500/20 text-[#0F766E] student-dark:text-sky-300 text-[10px] font-extrabold uppercase">
                      {GLOBAL_KIND_LABELS[gq.kind]}
                    </span>
                    <span className="text-[11px] font-extrabold text-[#D97706] student-dark:text-amber-300 tabular-nums">
                      +{gq.xpReward} XP · +{gq.seasonPointsReward} Sezon
                    </span>
                  </div>
                  <div className="text-xs font-extrabold text-[#111827] student-dark:text-white">
                    {gq.title}
                  </div>
                  <p className="text-[11px] text-[#6B7280] student-dark:text-slate-300 leading-snug">
                    {gq.description}
                  </p>
                  <div className="text-[11px] font-semibold text-[#0F766E] student-dark:text-sky-300">
                    Ölçüt: {gq.completionCriteria}
                  </div>
                </div>
                <div className="pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/60 flex items-center justify-between gap-2 text-[10px] tabular-nums">
                  <span className="text-[#6B7280] student-dark:text-slate-400 font-semibold">
                    {gq.subject} · {gq.durationMinutes} dk
                    {gq.targetQuestions > 0 ? ` · ${gq.targetQuestions} soru` : ''}
                  </span>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(gq.requiresProof ? 'calisma-kaydi' : 'odak-odasi')}
                      className="font-bold text-[#0F766E] student-dark:text-sky-400 hover:underline"
                    >
                      {gq.requiresProof ? 'Kanıt Ekle' : 'Odağa Başla'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status Filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(['Tümü', 'Bekliyor', 'Tamamlanan', 'Revizyon'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition min-h-[40px] ${
              statusFilter === tab
                ? 'mhfz-accent-bg mhfz-accent-border student-dark:bg-sky-500 text-white student-dark:text-slate-950 student-dark:border-sky-500'
                : 'bg-white student-dark:bg-[#131B2E] text-[#6B7280] student-dark:text-slate-300 border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#0F766E] student-dark:hover:border-sky-400 hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Coach-assigned Task Cards */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-10 text-center space-y-2">
          <ClipboardCheck className="w-10 h-10 text-[#99F6E4] student-dark:text-sky-400/60 mx-auto" />
          <p className="text-sm font-semibold text-[#111827] student-dark:text-white">
            Bu kategoride atanmış görev bulunmuyor.
          </p>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Koçun yeni bir görev atadığında burada otomatik olarak listelenir.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const meta = decodeQuestTagMeta(task);
            const effectiveStatus = task.status || (task.completed ? 'Tamamlandı' : 'Bekliyor');
            const isCancelled = effectiveStatus === 'İptal edildi';
            const isRevision = effectiveStatus === 'Revizyon' || effectiveStatus === 'Revizyon istendi';
            const isProofPending =
              effectiveStatus === 'Kanıt Gönderildi' ||
              effectiveStatus === 'Kanıt gönderildi' ||
              effectiveStatus === 'İnceleme bekliyor';
            const isDone =
              task.completed || effectiveStatus === 'Tamamlandı' || effectiveStatus === 'Onaylandı';
            const xpValue = task.xp_reward ?? 50;
            const needsProof = Boolean(task.requires_proof) && !task.proof_image_url;
            const pedLabel = task.pedagogical_type
              ? PEDAGOGICAL_TYPE_LABELS[task.pedagogical_type]
              : null;

            const handleStudentCompleteClick = () => {
              if (isCancelled || effectiveStatus === 'Onaylandı') return;
              if (needsProof && !isDone) {
                setProofModalTask(task);
                setProofPreview(task.proof_image_url || '');
                setProofNote(task.proof_note || '');
                setBanner({
                  type: 'warning',
                  text: 'Bu görev için kanıt fotoğrafı zorunludur. Kanıtı yükledikten sonra koçun onayladığında XP kazanırsın.',
                });
                return;
              }
              onToggleTask(task.id);
            };

            const displayStatus =
              effectiveStatus === 'Onaylandı'
                ? 'Koç Onaylı'
                : isProofPending
                ? 'Kanıt Onay Bekliyor'
                : effectiveStatus;

            return (
              <div
                key={task.id}
                className={`rounded-2xl border p-4 sm:p-5 transition space-y-3 ${
                  isCancelled
                    ? 'bg-[#F3F4F6] student-dark:bg-[#0E1528] border-[#E5E7EB] student-dark:border-slate-800 opacity-75'
                    : effectiveStatus === 'Onaylandı'
                    ? 'bg-[#F0FDFA]/70 student-dark:bg-emerald-500/10 border-[#99F6E4] student-dark:border-emerald-500/35'
                    : isRevision
                    ? 'bg-[#FEF2F2]/60 student-dark:bg-rose-500/10 border-[#FECACA] student-dark:border-rose-500/35'
                    : isProofPending
                    ? 'bg-[#FFFBEB]/60 student-dark:bg-amber-500/10 border-[#FDE68A] student-dark:border-amber-400/35'
                    : isDone
                    ? 'bg-[#F9FAFB] student-dark:bg-[#1D2742]/70 border-[#99F6E4] student-dark:border-sky-500/30'
                    : 'bg-white student-dark:bg-[#131B2E] border-[#E5E7EB] student-dark:border-slate-700/60'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={isCancelled || effectiveStatus === 'Onaylandı'}
                      onClick={handleStudentCompleteClick}
                      aria-label={isDone ? 'Görevi bekliyor yap' : 'Görevi tamamlandı işaretle'}
                      className={`mt-0.5 w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition ${
                        isDone
                          ? 'bg-[#0F766E] student-dark:bg-emerald-500 border-[#0F766E] student-dark:border-emerald-500 text-white'
                          : 'bg-white student-dark:bg-[#0B1020] border-[#D1D5DB] student-dark:border-slate-600 hover:border-[#0F766E] student-dark:hover:border-sky-400'
                      }`}
                    >
                      {isDone && <CheckCircle2 className="w-4 h-4" />}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400">
                        {meta.questKind === 'boss' && (
                          <span className="px-1.5 py-0.5 rounded bg-[#FFFBEB] student-dark:bg-amber-500/20 text-[#B45309] student-dark:text-amber-300 text-[10px] font-extrabold uppercase">
                            Boss Görevi
                          </span>
                        )}
                        {meta.questKind === 'weekly_event' && (
                          <span className="px-1.5 py-0.5 rounded bg-[#F5F3FF] student-dark:bg-violet-500/20 text-[#6D28D9] student-dark:text-violet-300 text-[10px] font-extrabold uppercase">
                            Haftalık Etkinlik
                          </span>
                        )}
                        <span className="font-bold text-[#0F766E] student-dark:text-sky-400">
                          {task.subject}
                        </span>
                        {pedLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#111827] student-dark:text-slate-200">
                              {pedLabel}
                            </span>
                          </>
                        )}
                        {task.topic && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{task.topic}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5" /> {task.duration_minutes} dk
                        </span>
                        {task.target_questions && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{task.target_questions} soru</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {task.start_date
                            ? `${task.start_date} → ${task.due_date}`
                            : `Son Tarih: ${task.due_date}`}
                        </span>
                        {task.priority && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                task.priority === 'Yüksek'
                                  ? 'text-[#DC2626] student-dark:text-rose-400'
                                  : task.priority === 'Orta'
                                  ? 'text-[#D97706] student-dark:text-amber-300'
                                  : 'text-[#6B7280] student-dark:text-slate-400'
                              }`}
                            >
                              <Flag className="w-3 h-3" /> {task.priority} Öncelik
                            </span>
                          </>
                        )}
                        {task.difficulty && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{task.difficulty}</span>
                          </>
                        )}
                      </div>

                      <h4
                        className={`font-bold text-sm sm:text-base ${
                          isDone || isCancelled
                            ? 'line-through text-[#6B7280] student-dark:text-slate-500'
                            : 'text-[#111827] student-dark:text-white'
                        }`}
                      >
                        {task.title}
                      </h4>

                      {meta.cleanDescription && (
                        <p className="text-xs text-[#6B7280] student-dark:text-slate-300 leading-relaxed">
                          {meta.cleanDescription}
                        </p>
                      )}
                      {meta.completionCriteria && (
                        <p className="text-[11px] font-semibold text-[#0F766E] student-dark:text-sky-300">
                          Tamamlama Ölçütü: {meta.completionCriteria}
                        </p>
                      )}
                      {task.requires_proof && !task.proof_image_url && (
                        <p className="text-[11px] font-semibold text-[#DC2626] student-dark:text-rose-400">
                          Kanıt yükle → Koç onayında +{xpValue} XP kazanılır.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {task.xpAwarded ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] student-dark:text-emerald-300 bg-[#F0FDFA] student-dark:bg-emerald-500/20 border border-[#99F6E4] student-dark:border-emerald-500/35 px-2.5 py-1 rounded-lg tabular-nums">
                        <Award className="w-3 h-3" /> +{xpValue} XP
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D97706] student-dark:text-amber-300 bg-[#FFFBEB] student-dark:bg-amber-500/15 border border-[#FDE68A] student-dark:border-amber-400/30 px-2.5 py-1 rounded-lg tabular-nums">
                        Hedef: +{xpValue} XP
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        effectiveStatus === 'Onaylandı'
                          ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/20 text-[#0F766E] student-dark:text-emerald-300'
                          : isRevision
                          ? 'bg-[#FEF2F2] student-dark:bg-rose-500/20 text-[#DC2626] student-dark:text-rose-300'
                          : isProofPending
                          ? 'bg-[#FFFBEB] student-dark:bg-amber-500/20 text-[#B45309] student-dark:text-amber-300'
                          : effectiveStatus === 'Tamamlandı'
                          ? 'bg-[#F0FDFA] student-dark:bg-sky-500/20 text-[#0F766E] student-dark:text-sky-300'
                          : isCancelled
                          ? 'bg-[#E5E7EB] student-dark:bg-slate-800 text-[#6B7280] student-dark:text-slate-400'
                          : 'bg-[#FFFBEB] student-dark:bg-[#1D2742] text-[#D97706] student-dark:text-slate-300'
                      }`}
                    >
                      {displayStatus}
                    </span>
                  </div>
                </div>

                {meta.cleanCoachNote && (
                  <div className="text-xs bg-[#F0FDFA] student-dark:bg-[#1D2742] border border-[#99F6E4] student-dark:border-sky-500/30 rounded-xl p-3 text-[#111827] student-dark:text-slate-100">
                    <span className="font-bold text-[#0F766E] student-dark:text-sky-400">
                      Koç Notu ({task.assigned_by || student.coach_name}):{' '}
                    </span>
                    {meta.cleanCoachNote}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700/60">
                  <div className="flex items-center gap-2">
                    {task.proof_image_url && (
                      <button
                        type="button"
                        onClick={() =>
                          setInspectUrl({ title: task.title, url: task.proof_image_url! })
                        }
                        className="px-3 py-1.5 rounded-xl bg-white student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700 hover:border-[#0F766E] student-dark:hover:border-sky-400 text-xs font-semibold text-[#0F766E] student-dark:text-sky-300 flex items-center gap-1.5 transition"
                      >
                        <Eye className="w-3.5 h-3.5" /> Gönderilen Kanıtı Gör
                      </button>
                    )}
                    {task.proof_note && (
                      <span className="text-xs text-[#6B7280] student-dark:text-slate-400">
                        Notun: {task.proof_note}
                      </span>
                    )}
                  </div>

                  {!isCancelled && effectiveStatus !== 'Onaylandı' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setProofModalTask(task);
                          setProofPreview(task.proof_image_url || '');
                          setProofNote(task.proof_note || '');
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#F3F4F6] student-dark:hover:bg-slate-700/70 border border-[#E5E7EB] student-dark:border-slate-700 text-xs font-semibold text-[#111827] student-dark:text-slate-100 flex items-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
                        {task.proof_image_url ? 'Kanıtı Güncelle' : 'Tamamlama Kanıtı Yükle'}
                      </button>

                      <button
                        type="button"
                        disabled={isProofPending}
                        onClick={handleStudentCompleteClick}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition disabled:opacity-60 ${
                          isDone
                            ? 'bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 border border-[#E5E7EB] student-dark:border-slate-700'
                            : 'bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-bold'
                        }`}
                      >
                        {isProofPending
                          ? 'Kanıt Onay Bekliyor'
                          : isDone
                          ? 'Tamamlandı'
                          : needsProof
                          ? 'Kanıt yükle → Koç onayında XP'
                          : `Tamamla (+${xpValue} XP)`}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Proof Upload Modal */}
      {proofModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-4">
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl w-full max-w-md border border-[#E5E7EB] student-dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-white flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#0F766E] student-dark:text-sky-400">
                  Görev Tamamlama Kanıtı
                </div>
                <h4 className="font-bold text-sm truncate">{proofModalTask.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setProofModalTask(null)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] student-dark:bg-[#0B1020] hover:bg-[#E5E7EB] text-[#6B7280] student-dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendProof} className="p-5 space-y-4">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-5 rounded-xl border-2 border-dashed border-[#0F766E] student-dark:border-sky-400 bg-[#F0FDFA]/60 student-dark:bg-sky-500/10 hover:bg-[#F0FDFA] text-xs font-semibold text-[#0F766E] student-dark:text-sky-300 flex flex-col items-center gap-1.5 transition"
              >
                <Upload className="w-6 h-6" />
                <span>{proofPreview ? 'Görseli Değiştir' : 'Kanıt Fotoğrafı Seç (PNG/JPG/WebP)'}</span>
              </button>

              {proofPreview && (
                <img
                  src={proofPreview}
                  alt="Kanıt Önizleme"
                  className="w-full max-h-44 object-contain rounded-xl border border-[#E5E7EB] student-dark:border-slate-700"
                />
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111827] student-dark:text-slate-200 mb-1">
                  Öğrenci Notu (İsteğe Bağlı)
                </label>
                <textarea
                  rows={2}
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Görevle ilgili koçuna iletmek istediğin not..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-white student-dark:bg-[#0B1020] text-sm text-[#111827] student-dark:text-white resize-none focus:outline-none focus:border-[#0F766E] student-dark:focus:border-sky-400"
                />
              </div>

              <div className="flex gap-3 pt-2 border-t border-[#E5E7EB] student-dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setProofModalTask(null)}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#F3F4F6] student-dark:bg-[#1D2742] text-[#111827] student-dark:text-slate-200 font-semibold text-xs"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={!proofPreview || uploading}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-bold text-xs disabled:opacity-60"
                >
                  {uploading ? 'Gönderiliyor...' : 'Kanıtı Gönder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {inspectUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/75 p-4">
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl max-w-xl w-full overflow-hidden border border-[#E5E7EB] student-dark:border-slate-700 shadow-2xl">
            <div className="px-5 py-3.5 bg-[#F9FAFB] student-dark:bg-[#1D2742] border-b border-[#E5E7EB] student-dark:border-slate-700 text-[#111827] student-dark:text-white flex items-center justify-between">
              <span className="font-bold text-sm truncate">{inspectUrl.title}</span>
              <button
                type="button"
                onClick={() => setInspectUrl(null)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] student-dark:bg-[#0B1020] hover:bg-[#E5E7EB] text-[#6B7280] student-dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#111827] flex items-center justify-center max-h-[75vh]">
              <img
                src={inspectUrl.url}
                alt={inspectUrl.title}
                className="max-h-[65vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
