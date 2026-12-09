import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Download,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import type { ExamFamily, ExamResult, StudentProfile, XpEconomyConfig } from '../../types';
import { EXAM_CONFIGS } from '../../config/exams';
import { getXpRuleByEventKey } from '../../config/leagueAndXpConfig';
import type { SafeDeleteResult } from '../../services/supabasePersistence';
import { DenemeMerkeziView } from '../views/DenemeMerkeziView';
import { UserAvatar } from '../UserAvatar';
import {
  PortfolioFilterBar,
  PortfolioFilterState,
  createDefaultPortfolioFilterState,
  describePortfolioFilters,
  matchesPortfolioDateRange,
  matchesPortfolioStudentFilter,
} from './PortfolioFilterBar';

export interface PortfolioExamPdfPayload {
  filterSummary: string;
  entries: Array<{
    student: Partial<StudentProfile> & { id: string; full_name: string };
    exams: ExamResult[];
  }>;
}

interface CoachExamAnalyticsSectionProps {
  student: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  onSelectStudent?: (studentId: string) => void;
  exams: ExamResult[];
  portfolioExams?: ExamResult[];
  xpEconomyConfig?: XpEconomyConfig;
  schemaAvailable?: boolean;
  isAdminView?: boolean;
  coaches?: Array<{ id: string; full_name: string }>;
  onSaveExam: (exam: ExamResult, targetStudentId?: string) => void;
  onVerifyExamAnalysis?: (
    exam: ExamResult,
    targetStudentId?: string
  ) => { ok: boolean; message: string } | Promise<{ ok: boolean; message: string }>;
  onDeleteExam?: (examId: string, targetStudentId?: string) => Promise<SafeDeleteResult>;
  onExportExamPdf?: (examId?: string, targetStudentId?: string) => void;
  onExportPortfolioExamPdf?: (payload: PortfolioExamPdfPayload) => void;
}

interface StudentExamSummaryRow {
  student: Partial<StudentProfile> & { id: string; full_name: string };
  exams: ExamResult[];
  latestExam: ExamResult | null;
  previousExam: ExamResult | null;
  latestNet: number | null;
  prevNet: number | null;
  delta: number | null;
  avgNet: number | null;
  examCount: number;
}

function getAytFieldLabel(field?: string): string {
  if (!field) return '—';
  const map: Record<string, string> = {
    sayisal: 'Sayısal',
    esit_agirlik: 'Eşit Ağırlık',
    sozel: 'Sözel',
    dil: 'Dil',
  };
  return map[field] || field;
}

function toFullStudentFallback(
  partial: Partial<StudentProfile> & { id: string; full_name: string },
  template: StudentProfile
): StudentProfile {
  return {
    ...template,
    ...partial,
    id: partial.id,
    full_name: partial.full_name,
    username: partial.username || template.username,
    exam_type: partial.exam_type || template.exam_type || 'YKS',
    ayt_field: partial.ayt_field,
  };
}

export function CoachExamAnalyticsSection({
  student,
  coachStudents = [],
  onSelectStudent,
  exams,
  portfolioExams,
  xpEconomyConfig,
  schemaAvailable = false,
  isAdminView = false,
  coaches = [],
  onSaveExam,
  onVerifyExamAnalysis,
  onDeleteExam,
  onExportExamPdf,
  onExportPortfolioExamPdf,
}: CoachExamAnalyticsSectionProps) {
  const [filter, setFilter] = useState<PortfolioFilterState>(() =>
    createDefaultPortfolioFilterState()
  );
  const [familyFilter, setFamilyFilter] = useState<'ALL' | ExamFamily>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [trendFilter, setTrendFilter] = useState<
    'all' | 'rising' | 'declining' | 'no_exam'
  >('all');
  const [drilldownStudentId, setDrilldownStudentId] = useState<string | null>(null);
  const [showAddExamPickerModal, setShowAddExamPickerModal] = useState(false);
  const [addExamTargetStudentId, setAddExamTargetStudentId] = useState<string>('');
  const [confirmDeleteExam, setConfirmDeleteExam] = useState<ExamResult | null>(null);
  const [deletingExam, setDeletingExam] = useState(false);
  const [verifyingExamId, setVerifyingExamId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const authorizedStudents = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile> & { id: string; full_name: string }>();
    coachStudents.forEach((cs) => {
      if (cs.id) {
        map.set(cs.id, { ...cs, id: cs.id, full_name: cs.full_name || 'Öğrenci' });
      }
    });
    if (student?.id && !map.has(student.id)) {
      map.set(student.id, student);
    }
    return Array.from(map.values());
  }, [coachStudents, student]);

  const allExams = useMemo(() => {
    const raw = portfolioExams && portfolioExams.length > 0 ? portfolioExams : exams;
    const allowedIds = new Set(authorizedStudents.map((s) => s.id));
    return allowedIds.size > 0
      ? raw.filter((e) => !e.student_id || allowedIds.has(e.student_id))
      : raw;
  }, [portfolioExams, exams, authorizedStudents]);

  const filteredStudents = useMemo(() => {
    const q = filter.searchQuery.trim().toLowerCase();
    return authorizedStudents.filter((st) => {
      if (!matchesPortfolioStudentFilter(st, filter)) return false;
      if (q) {
        const stExams = allExams.filter((e) => e.student_id === st.id);
        const hay = `${st.full_name} ${st.username || ''} ${st.exam_type || ''} ${stExams
          .map((e) => `${e.exam_name} ${e.publisher || ''}`)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [authorizedStudents, filter, allExams]);

  const nowDate = useMemo(() => new Date(), []);
  const sevenDaysAgoIso = useMemo(() => {
    const d = new Date(nowDate);
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  }, [nowDate]);
  const thirtyDaysAgoIso = useMemo(() => {
    const d = new Date(nowDate);
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  }, [nowDate]);

  const examVerifyXp = useMemo(() => {
    const rule = getXpRuleByEventKey(xpEconomyConfig, 'exam_analysis_verified');
    return rule && rule.active ? Math.max(0, rule.xpAmount) : 0;
  }, [xpEconomyConfig]);

  // Scoped exams per student matching date & family & subject filters
  const scopedExamsByStudent = useMemo(() => {
    const allowedStudentIds = new Set(filteredStudents.map((s) => s.id));
    const map = new Map<string, ExamResult[]>();
    filteredStudents.forEach((s) => map.set(s.id, []));

    allExams.forEach((ex) => {
      const sid = ex.student_id || student.id;
      if (!allowedStudentIds.has(sid)) return;
      if (!matchesPortfolioDateRange(ex.date, filter)) return;
      if (familyFilter !== 'ALL' && ex.exam_family !== familyFilter) return;
      if (
        subjectFilter !== 'ALL' &&
        !ex.branches.some((b) => b.subjectName === subjectFilter)
      ) {
        return;
      }
      const list = map.get(sid) || [];
      list.push(ex);
      map.set(sid, list);
    });

    map.forEach((list, sid) => {
      map.set(
        sid,
        [...list].sort((a, b) => b.date.localeCompare(a.date))
      );
    });
    return map;
  }, [filteredStudents, allExams, student.id, filter, familyFilter, subjectFilter]);

  const studentSummaryRows = useMemo<StudentExamSummaryRow[]>(() => {
    return filteredStudents
      .map((st) => {
        const list = scopedExamsByStudent.get(st.id) || [];
        const latest = list[0] || null;
        const previous = list[1] || null;
        const getNet = (ex: ExamResult | null) => {
          if (!ex) return null;
          if (subjectFilter === 'ALL') return ex.total_net;
          return ex.branches.find((b) => b.subjectName === subjectFilter)?.net ?? null;
        };
        const latestNet = getNet(latest);
        const prevNet = getNet(previous);
        const delta =
          latestNet !== null && prevNet !== null
            ? Math.round((latestNet - prevNet) * 100) / 100
            : null;
        const avgNet =
          list.length > 0
            ? Math.round(
                (list.reduce((s, e) => s + (getNet(e) ?? 0), 0) / list.length) * 100
              ) / 100
            : null;
        return {
          student: st,
          exams: list,
          latestExam: latest,
          previousExam: previous,
          latestNet,
          prevNet,
          delta,
          avgNet,
          examCount: list.length,
        };
      })
      .filter((row) => {
        if (trendFilter === 'rising') return row.delta !== null && row.delta > 0;
        if (trendFilter === 'declining') return row.delta !== null && row.delta < 0;
        if (trendFilter === 'no_exam') return row.examCount === 0;
        if (filter.itemStatus === 'has_exam') return row.examCount > 0;
        if (filter.itemStatus === 'no_exam') return row.examCount === 0;
        return true;
      });
  }, [filteredStudents, scopedExamsByStudent, subjectFilter, trendFilter, filter.itemStatus]);

  const flatFilteredExams = useMemo(() => {
    return studentSummaryRows
      .flatMap((r) => r.exams)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [studentSummaryRows]);

  const kpis = useMemo(() => {
    const totalStudents = studentSummaryRows.length;
    const totalExams = flatFilteredExams.length;
    const thisWeekExams = flatFilteredExams.filter((e) => e.date >= sevenDaysAgoIso).length;
    const last30DaysExams = flatFilteredExams.filter((e) => e.date >= thirtyDaysAgoIso).length;

    const netValues = flatFilteredExams
      .map((e) =>
        subjectFilter === 'ALL'
          ? e.total_net
          : e.branches.find((b) => b.subjectName === subjectFilter)?.net ?? null
      )
      .filter((v): v is number => v !== null);
    const averageNet =
      netValues.length > 0
        ? Math.round((netValues.reduce((a, b) => a + b, 0) / netValues.length) * 100) / 100
        : null;

    const risingStudents = studentSummaryRows.filter((r) => r.delta !== null && r.delta > 0).length;
    const decliningStudents = studentSummaryRows.filter(
      (r) => r.delta !== null && r.delta < 0
    ).length;
    const noExamStudents = studentSummaryRows.filter((r) => r.examCount === 0).length;

    return {
      totalStudents,
      totalExams,
      thisWeekExams,
      last30DaysExams,
      averageNet,
      risingStudents,
      decliningStudents,
      noExamStudents,
    };
  }, [
    studentSummaryRows,
    flatFilteredExams,
    sevenDaysAgoIso,
    thirtyDaysAgoIso,
    subjectFilter,
  ]);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    allExams.forEach((ex) => {
      if (familyFilter === 'ALL' || ex.exam_family === familyFilter) {
        ex.branches.forEach((b) => set.add(b.subjectName));
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [allExams, familyFilter]);

  // Subject averages across filtered portfolio exams
  const subjectAverages = useMemo(() => {
    const acc = new Map<string, { sum: number; count: number; maxQ: number }>();
    flatFilteredExams.forEach((ex) => {
      ex.branches.forEach((b) => {
        const cur = acc.get(b.subjectName) || { sum: 0, count: 0, maxQ: b.questionCount };
        cur.sum += b.net;
        cur.count += 1;
        cur.maxQ = Math.max(cur.maxQ, b.questionCount);
        acc.set(b.subjectName, cur);
      });
    });
    return Array.from(acc.entries())
      .map(([name, st]) => ({
        name,
        avgNet: Math.round((st.sum / Math.max(1, st.count)) * 100) / 100,
        maxQ: st.maxQ || 40,
        count: st.count,
      }))
      .sort((a, b) => b.avgNet - a.avgNet)
      .slice(0, 8);
  }, [flatFilteredExams]);

  // 30-day trend SVG chart
  const trendChart = useMemo(() => {
    const recent = flatFilteredExams.filter((e) => e.date >= thirtyDaysAgoIso);
    const source = recent.length >= 2 ? recent : flatFilteredExams.slice(-14);
    if (source.length === 0) return null;

    // Group by date average net for clean portfolio curve
    const byDate = new Map<string, { sum: number; count: number }>();
    source.forEach((ex) => {
      const val =
        subjectFilter === 'ALL'
          ? ex.total_net
          : ex.branches.find((b) => b.subjectName === subjectFilter)?.net ?? ex.total_net;
      const cur = byDate.get(ex.date) || { sum: 0, count: 0 };
      cur.sum += val;
      cur.count += 1;
      byDate.set(ex.date, cur);
    });
    const series = Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({
        date,
        net: Math.round((v.sum / v.count) * 100) / 100,
        count: v.count,
      }));

    const width = 580;
    const height = 165;
    const padX = 32;
    const padY = 22;
    const vals = series.map((s) => s.net);
    const minVal = Math.min(0, ...vals);
    const maxVal = Math.max(10, ...vals);
    const range = Math.max(5, maxVal - minVal);
    const points = series.map((pt, idx) => {
      const x =
        series.length === 1
          ? width / 2
          : padX + (idx / (series.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.net - minVal) / range) * (height - padY * 2);
      return { ...pt, x, y };
    });
    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x} ${height - padY} L ${points[0].x} ${
            height - padY
          } Z`
        : '';

    return { width, height, padX, padY, points, linePath, areaPath };
  }, [flatFilteredExams, thirtyDaysAgoIso, subjectFilter]);

  const drilldownStudentObj = useMemo(() => {
    if (!drilldownStudentId) return null;
    const found = authorizedStudents.find((s) => s.id === drilldownStudentId);
    if (!found) return null;
    return toFullStudentFallback(found, student);
  }, [drilldownStudentId, authorizedStudents, student]);

  const drilldownExams = useMemo(() => {
    if (!drilldownStudentId) return [];
    return allExams.filter((e) => e.student_id === drilldownStudentId);
  }, [drilldownStudentId, allExams]);

  const handleConfirmDeleteExam = async () => {
    if (!confirmDeleteExam || !onDeleteExam || deletingExam) return;
    setDeletingExam(true);
    try {
      const res = await onDeleteExam(confirmDeleteExam.id, confirmDeleteExam.student_id);
      if (!res.ok) {
        setStatusBanner({ type: 'error', text: res.error || 'Deneme kaydı silinemedi.' });
      } else {
        setStatusBanner({
          type: 'success',
          text: `"${confirmDeleteExam.exam_name}" deneme kaydı silindi.`,
        });
      }
      setTimeout(() => setStatusBanner(null), 4000);
    } finally {
      setDeletingExam(false);
      setConfirmDeleteExam(null);
    }
  };

  const handleVerifyExam = async (exam: ExamResult, targetStudentId?: string) => {
    if (!onVerifyExamAnalysis || verifyingExamId) return;
    setVerifyingExamId(exam.id);
    try {
      const res = await onVerifyExamAnalysis(exam, targetStudentId);
      setStatusBanner({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
      setTimeout(() => setStatusBanner(null), 4500);
    } finally {
      setVerifyingExamId(null);
    }
  };

  // Single-student drilldown view (optional, only opened when coach clicks a student or opens add-exam flow)
  if (drilldownStudentObj) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrilldownStudentId(null)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Tüm Öğrencilere Dön</span>
            </button>
            <div className="flex items-center gap-2.5">
              <UserAvatar
                name={drilldownStudentObj.full_name}
                src={drilldownStudentObj.avatar_url}
                size="sm"
              />
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  {drilldownStudentObj.full_name} — Tekil Deneme Analizi
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  {drilldownStudentObj.exam_type} · {getAytFieldLabel(drilldownStudentObj.ayt_field)} ·{' '}
                  {drilldownExams.length} Deneme
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onVerifyExamAnalysis && drilldownExams[0] && (
              (drilldownExams[0].coach_note || '').includes('[Doğrulandı]') ? (
                <span className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-bold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Son Deneme Doğrulandı</span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={verifyingExamId === drilldownExams[0].id}
                  onClick={() => void handleVerifyExam(drilldownExams[0], drilldownStudentObj.id)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#D97706]" />
                  <span>
                    {verifyingExamId === drilldownExams[0].id
                      ? 'Doğrulanıyor...'
                      : examVerifyXp > 0
                      ? `Son Analizi Doğrula (+${examVerifyXp} XP)`
                      : 'Son Analizi Doğrula'}
                  </span>
                </button>
              )
            )}
            {onExportExamPdf && (
              <button
                type="button"
                onClick={() => onExportExamPdf(undefined, drilldownStudentObj.id)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Öğrenci Deneme PDF</span>
              </button>
            )}
          </div>
        </div>

        {statusBanner && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
              statusBanner.type === 'success'
                ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
            }`}
          >
            <span>{statusBanner.text}</span>
            <button type="button" onClick={() => setStatusBanner(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <DenemeMerkeziView
          student={drilldownStudentObj}
          exams={drilldownExams}
          activeRole="coach"
          schemaAvailable={schemaAvailable}
          onSaveExam={(ex) => onSaveExam(ex, drilldownStudentObj.id)}
          onDeleteExam={
            onDeleteExam
              ? (examId) => onDeleteExam(examId, drilldownStudentObj.id)
              : undefined
          }
          onExportExamPdf={
            onExportExamPdf
              ? (examId) => onExportExamPdf(examId, drilldownStudentObj.id)
              : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Title & Portfolio Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#111827] tracking-tight">
            Deneme Analizi & PDF Merkezi
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Varsayılan görünümde yetkili tüm öğrencilerinizin deneme performansını, net değişimlerini ve portföy grafiklerini takip edin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAddExamTargetStudentId(authorizedStudents[0]?.id || student.id);
              setShowAddExamPickerModal(true);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>Öğrenciye Deneme Ekle</span>
          </button>

          {onExportPortfolioExamPdf && (
            <button
              type="button"
              onClick={() =>
                onExportPortfolioExamPdf({
                  filterSummary: describePortfolioFilters(filter, authorizedStudents),
                  entries: studentSummaryRows.map((r) => ({
                    student: r.student,
                    exams: r.exams,
                  })),
                })
              }
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Filtrelenmiş Portföy PDF İndir</span>
            </button>
          )}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            statusBanner.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button type="button" onClick={() => setStatusBanner(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. 8 Real Portfolio KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Toplam Öğrenci</div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-1">
            {kpis.totalStudents}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Filtrelenmiş portföy</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Toplam Deneme</div>
          <div className="text-2xl font-bold text-[#0F766E] tabular-nums mt-1">
            {kpis.totalExams}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Kayıtlı oturum</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Bu Hafta Girilen Denemeler</div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-1">
            {kpis.thisWeekExams}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Son 7 gün</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Son 30 Günlük Denemeler</div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-1">
            {kpis.last30DaysExams}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Aylık deneme hacmi</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Ortalama Net</div>
          <div className="text-2xl font-bold text-[#0F766E] tabular-nums mt-1">
            {kpis.averageNet !== null ? kpis.averageNet.toFixed(2) : '—'}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">
            {subjectFilter === 'ALL' ? 'Tüm branş toplamı' : subjectFilter}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Net Artışı Gösterenler</div>
          <div className="text-2xl font-bold text-[#0F766E] tabular-nums mt-1">
            {kpis.risingStudents}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Son iki denemede artış</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Net Düşüşü Gösterenler</div>
          <div className="text-2xl font-bold text-[#DC2626] tabular-nums mt-1">
            {kpis.decliningStudents}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Yakın takip öncelikli</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] font-medium text-[#6B7280]">Deneme Girişi Yapmayanlar</div>
          <div className="text-2xl font-bold text-[#D97706] tabular-nums mt-1">
            {kpis.noExamStudents}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1">Seçili aralıkta 0 deneme</div>
        </div>
      </div>

      {/* 3. Unified Filter Center */}
      <PortfolioFilterBar
        filter={filter}
        onChange={setFilter}
        students={authorizedStudents}
        isAdminView={isAdminView}
        coaches={coaches}
        statusLabel="Deneme Durumu"
        statusOptions={[
          { value: 'has_exam', label: 'Deneme Girişi Olanlar' },
          { value: 'no_exam', label: 'Deneme Girişi Olmayanlar' },
        ]}
        searchPlaceholder="Öğrenci adı, deneme adı veya yayın ara..."
        resultSummary={`${studentSummaryRows.length} öğrenci · ${flatFilteredExams.length} deneme`}
        extraControls={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value as 'ALL' | ExamFamily)}
              aria-label="Oturum Türü"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#111827]"
            >
              <option value="ALL">Tüm Oturumlar</option>
              {(Object.keys(EXAM_CONFIGS) as ExamFamily[]).map((fam) => (
                <option key={fam} value={fam}>
                  {EXAM_CONFIGS[fam].label}
                </option>
              ))}
            </select>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Branş Seçimi"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#111827]"
            >
              <option value="ALL">Tüm Branşlar</option>
              {availableSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>

            <select
              value={trendFilter}
              onChange={(e) =>
                setTrendFilter(
                  e.target.value as 'all' | 'rising' | 'declining' | 'no_exam'
                )
              }
              aria-label="Net Değişim Filtresi"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#111827]"
            >
              <option value="all">Tüm Trendler</option>
              <option value="rising">Net Artışı Olanlar</option>
              <option value="declining">Net Düşüşü Olanlar</option>
              <option value="no_exam">Deneme Girmeyenler</option>
            </select>
          </div>
        }
      />

      {/* 4. Portfolio Charts & Subject Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 30-Day Portfolio Net Trend */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111827]">
                Son 30 Gün Portföy Net Trendi
              </h3>
              <p className="text-[11px] text-[#6B7280]">
                Tarih bazında filtrelenmiş öğrencilerin ortalama deneme net seyri
              </p>
            </div>
            <BarChart3 className="w-4 h-4 text-[#0F766E]" />
          </div>

          {trendChart ? (
            <div className="w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${trendChart.width} ${trendChart.height}`}
                className="w-full h-44"
                role="img"
                aria-label="Portföy 30 günlük net trend grafiği"
              >
                <defs>
                  <linearGradient id="mhfzNetArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F766E" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#0F766E" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {trendChart.areaPath && (
                  <path d={trendChart.areaPath} fill="url(#mhfzNetArea)" />
                )}
                {trendChart.points.length > 1 && (
                  <path
                    d={trendChart.linePath}
                    fill="none"
                    stroke="#0F766E"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {trendChart.points.map((pt) => (
                  <g key={pt.date}>
                    <circle cx={pt.x} cy={pt.y} r="4" fill="#0F766E" />
                    <text
                      x={pt.x}
                      y={pt.y - 9}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#111827"
                    >
                      {pt.net.toFixed(1)}
                    </text>
                    <text
                      x={pt.x}
                      y={trendChart.height - 4}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#6B7280"
                    >
                      {pt.date.slice(5).split('-').reverse().join('.')}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-[#6B7280] border border-dashed border-[#E5E7EB] rounded-xl">
              Grafik için seçili kapsamda deneme kaydı bulunmuyor.
            </div>
          )}
        </div>

        {/* Subject Averages + Rising vs Declining */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111827]">
                Ders Bazlı Portföy Net Ortalamaları
              </h3>
              <p className="text-[11px] text-[#6B7280]">
                Artış: {kpis.risingStudents} öğrenci · Düşüş: {kpis.decliningStudents} öğrenci · Giriş Yok: {kpis.noExamStudents}
              </p>
            </div>
          </div>

          {subjectAverages.length > 0 ? (
            <div className="space-y-2.5">
              {subjectAverages.map((sub) => {
                const pct = Math.min(100, Math.max(4, Math.round((sub.avgNet / sub.maxQ) * 100)));
                return (
                  <div key={sub.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#111827]">{sub.name}</span>
                      <span className="font-bold text-[#0F766E] tabular-nums">
                        {sub.avgNet.toFixed(2)} Net ({sub.count} oturum)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0F766E]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-[#6B7280] border border-dashed border-[#E5E7EB] rounded-xl">
              Branş net karşılaştırması için deneme kaydı bekleniyor.
            </div>
          )}
        </div>
      </div>

      {/* 5. Per-Student Portfolio Comparison Table (Default View — Click Row for Single Student Drilldown) */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#111827]">
              Öğrenci Bazlı Deneme Karşılaştırma Tablosu
            </h3>
            <p className="text-[11px] text-[#6B7280]">
              Tek öğrencinin tüm deneme geçmişini ve branş analizini açmak için ilgili satıra tıklayın.
            </p>
          </div>
        </div>

        {studentSummaryRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#6B7280] border border-dashed border-[#E5E7EB] rounded-2xl">
            Seçili filtrelere uyan öğrenci bulunamadı.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280]">
                    <th className="py-3 px-3">Öğrenci</th>
                    <th className="py-3 px-3">Sınav Türü</th>
                    <th className="py-3 px-3">Alan</th>
                    <th className="py-3 px-3">Son Deneme</th>
                    <th className="py-3 px-3 text-right">Son Net</th>
                    <th className="py-3 px-3 text-right">Önceki Net</th>
                    <th className="py-3 px-3 text-right">Değişim</th>
                    <th className="py-3 px-3 text-center">Deneme Sayısı</th>
                    <th className="py-3 px-3 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] text-xs">
                  {studentSummaryRows.map((row) => (
                    <tr
                      key={row.student.id}
                      onClick={() => {
                        setDrilldownStudentId(row.student.id);
                        onSelectStudent?.(row.student.id);
                      }}
                      className="hover:bg-[#F9FAFB] cursor-pointer transition"
                    >
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            name={row.student.full_name}
                            src={row.student.avatar_url}
                            size="sm"
                          />
                          <div>
                            <div className="font-semibold text-[#111827]">
                              {row.student.full_name}
                            </div>
                            <div className="text-[11px] text-[#6B7280]">
                              {row.student.grade_level || 'Sınıf belirtilmedi'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 font-medium text-[#111827]">
                        {row.student.exam_type || 'YKS'}
                      </td>

                      <td className="py-3 px-3 text-[#6B7280]">
                        {row.student.exam_type === 'YKS'
                          ? getAytFieldLabel(row.student.ayt_field)
                          : '—'}
                      </td>

                      <td className="py-3 px-3">
                        {row.latestExam ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-[#111827] truncate max-w-[170px]">
                                {row.latestExam.exam_name}
                              </span>
                              {(row.latestExam.coach_note || '').includes('[Doğrulandı]') && (
                                <span className="px-1.5 py-0.5 rounded bg-[#F0FDFA] border border-[#99F6E4] text-[10px] font-bold text-[#0F766E] shrink-0">
                                  Doğrulandı
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6B7280] tabular-nums">
                              {row.latestExam.date} · {row.latestExam.session_label || row.latestExam.exam_family}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#9CA3AF]">Deneme girişi yok</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-bold text-[#111827] tabular-nums">
                        {row.latestNet !== null ? row.latestNet.toFixed(2) : '—'}
                      </td>

                      <td className="py-3 px-3 text-right text-[#6B7280] tabular-nums">
                        {row.prevNet !== null ? row.prevNet.toFixed(2) : '—'}
                      </td>

                      <td className="py-3 px-3 text-right font-bold tabular-nums">
                        {row.delta !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 ${
                              row.delta >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                            }`}
                          >
                            {row.delta >= 0 ? (
                              <TrendingUp className="w-3.5 h-3.5" />
                            ) : (
                              <TrendingDown className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {row.delta >= 0 ? '+' : ''}
                              {row.delta.toFixed(2)}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#9CA3AF]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center font-semibold text-[#111827] tabular-nums">
                        {row.examCount}
                      </td>

                      <td
                        className="py-3 px-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {onVerifyExamAnalysis &&
                            row.latestExam &&
                            !(row.latestExam.coach_note || '').includes('[Doğrulandı]') && (
                              <button
                                type="button"
                                disabled={verifyingExamId === row.latestExam.id}
                                onClick={() =>
                                  row.latestExam && void handleVerifyExam(row.latestExam, row.student.id)
                                }
                                title={
                                  examVerifyXp > 0
                                    ? `Deneme analizini doğrula ve öğrenciye +${examVerifyXp} XP ver`
                                    : 'Deneme analizini doğrula'
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[11px] font-bold text-[#B45309] whitespace-nowrap disabled:opacity-50"
                              >
                                {verifyingExamId === row.latestExam.id
                                  ? 'Doğrulanıyor...'
                                  : examVerifyXp > 0
                                  ? `Analizi Doğrula (+${examVerifyXp} XP)`
                                  : 'Analizi Doğrula'}
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => {
                              setDrilldownStudentId(row.student.id);
                              onSelectStudent?.(row.student.id);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#0F766E] text-[11px] font-semibold text-[#111827]"
                          >
                            Detay Aç
                          </button>
                          {onExportExamPdf && row.examCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onExportExamPdf(row.latestExam?.id, row.student.id)
                              }
                              title="Öğrenci Deneme PDF"
                              className="p-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] hover:text-[#0F766E] text-[#374151]"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteExam && row.latestExam && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExam(row.latestExam)}
                              title="Son Denemeyi Sil"
                              className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Compact Cards */}
            <div className="lg:hidden space-y-3">
              {studentSummaryRows.map((row) => (
                <div
                  key={row.student.id}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        name={row.student.full_name}
                        src={row.student.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111827] truncate">
                          {row.student.full_name}
                        </div>
                        <div className="text-[11px] text-[#6B7280]">
                          {row.student.exam_type || 'YKS'} ·{' '}
                          {row.student.exam_type === 'YKS'
                            ? getAytFieldLabel(row.student.ayt_field)
                            : row.student.grade_level || 'Genel'}{' '}
                          · {row.examCount} deneme
                        </div>
                      </div>
                    </div>

                    {row.delta !== null && (
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          row.delta >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                        }`}
                      >
                        {row.delta >= 0 ? '+' : ''}
                        {row.delta.toFixed(2)}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F9FAFB] text-center tabular-nums">
                    <div>
                      <div className="text-[10px] text-[#6B7280]">Son Net</div>
                      <div className="text-xs font-bold text-[#111827]">
                        {row.latestNet !== null ? row.latestNet.toFixed(2) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6B7280]">Önceki</div>
                      <div className="text-xs font-semibold text-[#374151]">
                        {row.prevNet !== null ? row.prevNet.toFixed(2) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6B7280]">Ortalama</div>
                      <div className="text-xs font-semibold text-[#0F766E]">
                        {row.avgNet !== null ? row.avgNet.toFixed(2) : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDrilldownStudentId(row.student.id);
                        onSelectStudent?.(row.student.id);
                      }}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                    >
                      Deneme Geçmişini Aç
                    </button>
                    {onVerifyExamAnalysis &&
                      row.latestExam &&
                      !(row.latestExam.coach_note || '').includes('[Doğrulandı]') && (
                        <button
                          type="button"
                          disabled={verifyingExamId === row.latestExam.id}
                          onClick={() =>
                            row.latestExam && void handleVerifyExam(row.latestExam, row.student.id)
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] text-xs font-bold disabled:opacity-50"
                        >
                          {examVerifyXp > 0 ? `Doğrula (+${examVerifyXp} XP)` : 'Doğrula'}
                        </button>
                      )}
                    {onExportExamPdf && row.examCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onExportExamPdf(row.latestExam?.id, row.student.id)
                        }
                        className="min-h-[44px] px-3.5 rounded-xl border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827]"
                      >
                        PDF
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Add Exam Student Picker Modal */}
      {showAddExamPickerModal && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddExamPickerModal(false)}
        >
          <div
            className="bg-white rounded-3xl border border-[#E5E7EB] max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111827]">
                Deneme Eklenecek Öğrenciyi Seçin
              </h3>
              <button
                type="button"
                onClick={() => setShowAddExamPickerModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6B7280]">
              Deneme girişi veya düzenleme yapacağınız öğrenciyi seçin; öğrencinin deneme ekranı doğrudan açılır.
            </p>
            <select
              value={addExamTargetStudentId}
              onChange={(e) => setAddExamTargetStudentId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#111827]"
            >
              {authorizedStudents.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.exam_type || 'YKS'})
                </option>
              ))}
            </select>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddExamPickerModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#374151]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = addExamTargetStudentId || authorizedStudents[0]?.id;
                  if (chosen) {
                    setDrilldownStudentId(chosen);
                    onSelectStudent?.(chosen);
                  }
                  setShowAddExamPickerModal(false);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-4 h-4" />
                <span>Öğrenci Deneme Ekranına Git</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteExam && (
        <div
          className="fixed inset-0 z-50 bg-[#111827]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deletingExam && setConfirmDeleteExam(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E5E7EB] max-w-md w-full p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-[#DC2626]">
              <AlertCircle className="w-5 h-5" />
              <h3 className="text-base font-bold">Denemeyi Sil</h3>
            </div>
            <p className="text-xs text-[#6B7280]">
              <strong>{confirmDeleteExam.exam_name}</strong> deneme kaydını kalıcı olarak
              silmek istiyor musunuz?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingExam}
                onClick={() => setConfirmDeleteExam(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deletingExam}
                onClick={() => void handleConfirmDeleteExam()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{deletingExam ? 'Siliniyor...' : 'Sil'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
