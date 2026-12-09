import { useMemo } from 'react';
import {
  FileSpreadsheet,
  Award,
  Target,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  LineChart as LineChartIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  BranchTeacherEvaluation,
  CoachStudentEvaluation,
  ExamResult,
  FeatureKey,
  PomodoroSession,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
  XpTransaction,
} from '../../types';
import { SafeDeleteResult } from '../../services/supabasePersistence';
import { DenemeMerkeziView } from './DenemeMerkeziView';
import { StudentDevelopmentOverview } from './StudentDevelopmentOverview';

export type ExamsDevelopmentSubTab = 'exams' | 'development';

interface StudentExamsDevelopmentHubProps {
  activeSubTab: ExamsDevelopmentSubTab;
  onChangeSubTab: (sub: ExamsDevelopmentSubTab) => void;
  student: StudentProfile;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs?: StudyProof[];
  pomodoroSessions: PomodoroSession[];
  xpTransactions?: XpTransaction[];
  branchEvaluations: BranchTeacherEvaluation[];
  sharedCoachEvaluation?: Omit<CoachStudentEvaluation, 'private_note'> | null;
  studentSelfEvaluation?: StudentSelfEvaluation | null;
  hasExamTable?: boolean;
  hasSelfEvalTable?: boolean;
  onSaveExam: (exam: ExamResult) => void;
  onDeleteExam?: (examId: string) => Promise<SafeDeleteResult>;
  onGuardFeature?: (featureKey: FeatureKey, currentUsage?: number) => boolean;
  onSaveSelfEvaluation: (selfEval: StudentSelfEvaluation) => void;
}

const formatNetValue = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2);
};

interface CustomTrendTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

function CustomTrendTooltip({ active, payload }: CustomTrendTooltipProps) {
  if (active && payload && payload.length) {
    const data = payload[0]?.payload;
    if (!data) return null;
    return (
      <div className="bg-[#111827] text-white p-3.5 rounded-2xl shadow-2xl text-xs space-y-2 border border-gray-700/60 min-w-[210px]">
        <div className="border-b border-gray-700/60 pb-2">
          <div className="font-bold text-sm text-white truncate">{data.name}</div>
          <div className="text-[11px] text-[#9CA3AF] flex items-center gap-1.5 mt-0.5">
            <span>{data.date}</span>
            <span>·</span>
            <span className="truncate">{data.session}</span>
          </div>
        </div>
        <div className="space-y-1.5 tabular-nums text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-[#2DD4BF] font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#0F766E]" />
              Toplam Net:
            </span>
            <span className="font-bold text-white text-sm">{formatNetValue(data.net)}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-[#FBBF24]">
              <span className="w-2 h-2 rounded-full bg-[#D97706]" />
              Hedef Net:
            </span>
            <span className="font-semibold text-gray-200">{formatNetValue(data.target)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-gray-800 text-[11px]">
            <span className="text-gray-400">Net Farkı:</span>
            <span
              className={`font-bold ${
                data.diff >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
              }`}
            >
              {data.diff >= 0 ? `+${formatNetValue(data.diff)} (Hedef Aşıldı)` : `${formatNetValue(data.diff)} (Hedef Altı)`}
            </span>
          </div>
        </div>
      </div>
    );
  }
  return null;
}

export function StudentExamsDevelopmentHub({
  activeSubTab,
  onChangeSubTab,
  student,
  tasks,
  exams,
  studyLogs,
  proofs = [],
  pomodoroSessions,
  xpTransactions = [],
  branchEvaluations,
  sharedCoachEvaluation,
  studentSelfEvaluation,
  hasExamTable = false,
  hasSelfEvalTable = false,
  onSaveExam,
  onDeleteExam,
  onGuardFeature,
  onSaveSelfEvaluation,
}: StudentExamsDevelopmentHubProps) {
  const netGoalSummary = useMemo(() => {
    if (exams.length === 0) {
      return null;
    }

    const sortedExams = [...exams].sort((a, b) => {
      const dateDiff = a.date.localeCompare(b.date);
      if (dateDiff !== 0) return dateDiff;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    const latestExam = sortedExams[sortedExams.length - 1];
    const toplamNet = Number(latestExam.total_net || 0);
    const hedefNet = Number(latestExam.target_net || 0);
    const rawDiff = Math.round((hedefNet - toplamNet) * 100) / 100;
    const remainingNet = Math.max(0, rawDiff);
    const exceededNet = Math.max(0, Math.round((toplamNet - hedefNet) * 100) / 100);
    const progressPercent =
      hedefNet > 0 ? Math.min(100, Math.max(0, Math.round((toplamNet / hedefNet) * 100))) : 0;
    const targetReached = hedefNet > 0 && toplamNet >= hedefNet;

    return {
      latestExam,
      toplamNet,
      hedefNet,
      remainingNet,
      exceededNet,
      progressPercent,
      targetReached,
    };
  }, [exams]);

  const trendData = useMemo(() => {
    if (!exams || exams.length === 0) return [];

    const chronological = [...exams].sort((a, b) => {
      const dDiff = a.date.localeCompare(b.date);
      if (dDiff !== 0) return dDiff;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    const dateTotals = new Map<string, number>();
    chronological.forEach((ex) => {
      const key = ex.date || '';
      dateTotals.set(key, (dateTotals.get(key) || 0) + 1);
    });
    const dateSeen = new Map<string, number>();

    return chronological.map((exam, index) => {
      let baseDateLabel = exam.date;
      if (exam.date) {
        const parts = exam.date.split('-');
        if (parts.length === 3) {
          const day = parseInt(parts[2], 10);
          const monthIdx = parseInt(parts[1], 10) - 1;
          const months = [
            'Oca',
            'Şub',
            'Mar',
            'Nis',
            'May',
            'Haz',
            'Tem',
            'Ağu',
            'Eyl',
            'Eki',
            'Kas',
            'Ara',
          ];
          if (monthIdx >= 0 && monthIdx < 12) {
            baseDateLabel = `${day} ${months[monthIdx]}`;
          }
        }
      }

      const dateKey = exam.date || '';
      const countForDate = dateTotals.get(dateKey) || 1;
      const occurrence = (dateSeen.get(dateKey) || 0) + 1;
      dateSeen.set(dateKey, occurrence);
      const dateLabel = countForDate > 1 ? `${baseDateLabel} #${occurrence}` : baseDateLabel;

      const net = Math.round(Number(exam.total_net || 0) * 100) / 100;
      const target = Math.round(Number(exam.target_net || 0) * 100) / 100;
      const diff = Math.round((net - target) * 100) / 100;

      return {
        id: exam.id,
        index: index + 1,
        name: exam.exam_name,
        session: exam.session_label || exam.exam_family,
        date: exam.date,
        dateLabel,
        net,
        target,
        diff,
      };
    });
  }, [exams]);

  const trendMetrics = useMemo(() => {
    if (trendData.length === 0) return null;

    const count = trendData.length;
    const allNets = trendData.map((d) => d.net);
    const peakNet = Math.max(...allNets);
    const lowestNet = Math.min(...allNets);
    const avgNet =
      Math.round((allNets.reduce((a, b) => a + b, 0) / count) * 100) / 100;
    const firstNet = trendData[0].net;
    const latestNet = trendData[count - 1].net;
    const diffFromFirst = Math.round((latestNet - firstNet) * 100) / 100;

    return {
      count,
      peakNet,
      lowestNet,
      avgNet,
      firstNet,
      latestNet,
      diffFromFirst,
    };
  }, [trendData]);

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-1.5 flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => onChangeSubTab('exams')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
            activeSubTab === 'exams'
              ? 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950'
              : 'text-[#6B7280] student-dark:text-slate-400 hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          Deneme Girişi & Sonuçlar
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('development')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
            activeSubTab === 'development'
              ? 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950'
              : 'text-[#6B7280] student-dark:text-slate-400 hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
          }`}
        >
          <Award className="w-4 h-4" />
          360° Gelişim & PDF Rapor
        </button>
      </div>

      {/* Hedef Net vs Toplam Net Mini Özet Kartı ve İlerleme Çubuğu */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                netGoalSummary?.targetReached
                  ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                  : 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
              }`}
            >
              {netGoalSummary?.targetReached ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <Target className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] student-dark:text-slate-400">
                Kalan Net Hedefi Özeti
              </div>
              {netGoalSummary ? (
                <p className="text-sm font-bold text-[#111827] student-dark:text-white truncate mt-0.5">
                  {netGoalSummary.latestExam.exam_name}{' '}
                  <span className="font-medium text-[#6B7280] student-dark:text-slate-400">
                    · {netGoalSummary.latestExam.session_label} ({netGoalSummary.latestExam.date})
                  </span>
                </p>
              ) : (
                <p className="text-sm font-semibold text-[#111827] student-dark:text-white mt-0.5">
                  Henüz deneme kaydı bulunmuyor
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0 tabular-nums">
            <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 rounded-xl px-3 py-2">
              <div className="text-[10px] font-medium text-[#6B7280] student-dark:text-slate-400">
                Toplam Net
              </div>
              <div className="text-sm sm:text-base font-bold text-[#111827] student-dark:text-white">
                {netGoalSummary ? `${formatNetValue(netGoalSummary.toplamNet)} Net` : '—'}
              </div>
            </div>
            <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 rounded-xl px-3 py-2">
              <div className="text-[10px] font-medium text-[#6B7280] student-dark:text-slate-400">
                Hedef Net
              </div>
              <div className="text-sm sm:text-base font-bold text-[#0F766E] student-dark:text-sky-400">
                {netGoalSummary ? `${formatNetValue(netGoalSummary.hedefNet)} Net` : '—'}
              </div>
            </div>
            <div
              className={`rounded-xl px-3 py-2 border ${
                netGoalSummary?.targetReached
                  ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/10 border-[#99F6E4] student-dark:border-emerald-500/30'
                  : 'bg-[#FFFBEB] student-dark:bg-amber-500/10 border-[#FDE68A] student-dark:border-amber-500/30'
              }`}
            >
              <div
                className={`text-[10px] font-medium ${
                  netGoalSummary?.targetReached
                    ? 'text-[#0F766E] student-dark:text-emerald-300'
                    : 'text-[#D97706] student-dark:text-amber-300'
                }`}
              >
                {netGoalSummary?.targetReached ? 'Hedef Durumu' : 'Kalan Net'}
              </div>
              <div
                className={`text-sm sm:text-base font-bold ${
                  netGoalSummary?.targetReached
                    ? 'text-[#0F766E] student-dark:text-emerald-300'
                    : 'text-[#D97706] student-dark:text-amber-300'
                }`}
              >
                {!netGoalSummary
                  ? '—'
                  : netGoalSummary.targetReached
                  ? `+${formatNetValue(netGoalSummary.exceededNet)} Net`
                  : `${formatNetValue(netGoalSummary.remainingNet)} Net`}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="font-medium text-[#6B7280] student-dark:text-slate-400">
              {!netGoalSummary
                ? 'İlk denemenizi girdiğinizde hedef ilerleme oranı hesaplanır.'
                : netGoalSummary.targetReached
                ? `Hedef net yakalandı ve ${formatNetValue(netGoalSummary.exceededNet)} net üzerine çıkıldı.`
                : `Hedefe ulaşmak için ${formatNetValue(netGoalSummary.remainingNet)} net fark kaldı.`}
            </span>
            <span className="font-bold text-[#111827] student-dark:text-white shrink-0 ml-2">
              %{netGoalSummary ? netGoalSummary.progressPercent : 0}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Hedef net ilerleme oranı"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={netGoalSummary ? netGoalSummary.progressPercent : 0}
            className="w-full h-2.5 rounded-full bg-[#F3F4F6] student-dark:bg-slate-800 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                netGoalSummary?.targetReached ? 'bg-[#0F766E] student-dark:bg-emerald-400' : 'bg-[#D97706] student-dark:bg-amber-400'
              }`}
              style={{
                width: `${netGoalSummary ? netGoalSummary.progressPercent : 0}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Gelişim Trendi Grafik Alanı (Recharts) */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 student-dark:bg-sky-500/15 border border-[#0F766E]/20 student-dark:border-sky-500/30 flex items-center justify-center text-[#0F766E] student-dark:text-sky-400 shrink-0">
              <LineChartIcon className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-base text-[#111827] student-dark:text-white">
                Deneme Netleri Gelişim Trendi
              </h4>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
                Zaman ekseninde gerçek deneme netleriniz ve hedef net seviyeleriniz.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
            {trendMetrics && (
              <div className="flex items-center gap-2 tabular-nums">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-white text-[11px] font-semibold">
                  <span className="text-[#6B7280] student-dark:text-slate-400 font-normal">Zirve:</span>{' '}
                  {formatNetValue(trendMetrics.peakNet)}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-[#111827] student-dark:text-white text-[11px] font-semibold">
                  <span className="text-[#6B7280] student-dark:text-slate-400 font-normal">Ort:</span>{' '}
                  {formatNetValue(trendMetrics.avgNet)}
                </span>
                {trendMetrics.count > 1 && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      trendMetrics.diffFromFirst >= 0
                        ? 'bg-[#F0FDFA] student-dark:bg-emerald-500/15 border-[#99F6E4] student-dark:border-emerald-500/30 text-[#0F766E] student-dark:text-emerald-300'
                        : 'bg-[#FEF2F2] student-dark:bg-rose-500/15 border-[#FECACA] student-dark:border-rose-500/30 text-[#DC2626] student-dark:text-rose-300'
                    }`}
                  >
                    {trendMetrics.diffFromFirst >= 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {trendMetrics.diffFromFirst >= 0
                      ? `+${formatNetValue(trendMetrics.diffFromFirst)} Net`
                      : `${formatNetValue(trendMetrics.diffFromFirst)} Net`}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-3 text-[11px] text-[#6B7280] student-dark:text-slate-400 pl-2 border-l border-[#E5E7EB] student-dark:border-slate-700 hidden md:flex">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#111827] student-dark:text-slate-200">
                <span className="w-3 h-1 rounded-full bg-[#0F766E]" />
                Toplam Net
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#D97706] student-dark:text-amber-400">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-[#D97706]" />
                Hedef Net
              </span>
            </div>
          </div>
        </div>

        {trendData.length === 0 ? (
          <div className="h-[200px] rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-dashed border-[#E5E7EB] student-dark:border-slate-700 flex flex-col items-center justify-center text-center p-6 space-y-2">
            <LineChartIcon className="w-8 h-8 text-[#9CA3AF]" />
            <p className="text-xs font-semibold text-[#374151] student-dark:text-slate-200">
              Henüz deneme kaydı girilmedi
            </p>
            <p className="text-xs text-[#6B7280] student-dark:text-slate-400 max-w-sm">
              İlk denemenizi eklediğinizde geçmiş deneme netlerinizin zaman eksenindeki gelişim trendi ve hedef net karşılaştırması burada otomatik olarak görselleştirilecektir.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="h-[260px] sm:h-[300px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={trendData}
                  margin={{ top: 16, right: 12, left: -20, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="netTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0F766E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0F766E" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(148,163,184,0.25)' }}
                  />
                  <Tooltip content={<CustomTrendTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="net"
                    name="Toplam Net"
                    stroke="#0F766E"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#netTrendGrad)"
                    activeDot={{ r: 6, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
                    dot={{ r: 4, fill: '#0F766E', strokeWidth: 0 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="target"
                    name="Hedef Net"
                    stroke="#D97706"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 5, fill: '#D97706', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            {trendData.length === 1 && (
              <div className="text-[11px] text-[#6B7280] text-center pt-1">
                Gelişim eğrisini ve trend çizgisini dinamik olarak takip etmek için en az 2 deneme kaydı gereklidir.
              </div>
            )}
          </div>
        )}
      </div>

      {activeSubTab === 'exams' ? (
        <DenemeMerkeziView
          student={student}
          exams={exams}
          activeRole="student"
          schemaAvailable={hasExamTable}
          onSaveExam={onSaveExam}
          onDeleteExam={onDeleteExam}
        />
      ) : (
        <StudentDevelopmentOverview
          student={student}
          tasks={tasks}
          exams={exams}
          studyLogs={studyLogs}
          proofs={proofs}
          pomodoroSessions={pomodoroSessions}
          xpTransactions={xpTransactions}
          branchEvaluations={branchEvaluations}
          sharedCoachEvaluation={sharedCoachEvaluation}
          studentSelfEvaluation={studentSelfEvaluation}
          hasSelfEvalTable={hasSelfEvalTable}
          onGuardFeature={onGuardFeature}
          onSaveSelfEvaluation={onSaveSelfEvaluation}
        />
      )}
    </div>
  );
}
