import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { ExamResult, ExamType } from '../../types';

interface BranchNetComparisonBarChartProps {
  exams: ExamResult[];
  examType?: ExamType;
}

type CoreBranchKey = 'turkce' | 'matematik' | 'fen' | 'sosyal';

interface ExamBranchChartPoint {
  id: string;
  label: string;
  fullName: string;
  date: string;
  family: string;
  totalNet: number;
  turkce: number;
  matematik: number;
  fen: number;
  sosyal: number;
  hasAnyCoreData: boolean;
}

const BRANCH_SERIES: Array<{
  key: CoreBranchKey;
  label: string;
  color: string;
}> = [
  { key: 'turkce', label: 'Türkçe', color: '#0F766E' },
  { key: 'matematik', label: 'Matematik', color: '#2563EB' },
  { key: 'fen', label: 'Fen', color: '#D97706' },
  { key: 'sosyal', label: 'Sosyal', color: '#7C3AED' },
];

function classifyBranchSubject(subjectId: string, subjectName: string): CoreBranchKey | null {
  const hay = `${subjectId} ${subjectName}`.toLocaleLowerCase('tr-TR');

  // Sosyal / Sözel alan dersleri
  if (
    hay.includes('sosyal') ||
    hay.includes('tarih') ||
    hay.includes('inkılap') ||
    hay.includes('inkilap') ||
    hay.includes('coğrafya') ||
    hay.includes('cografya') ||
    hay.includes('felsefe') ||
    hay.includes('din') ||
    hay.includes('vatandaş') ||
    hay.includes('vatandas') ||
    hay.includes('güncel') ||
    hay.includes('guncel')
  ) {
    return 'sosyal';
  }

  // Türkçe / Edebiyat dersleri
  if (
    hay.includes('türkçe') ||
    hay.includes('turkce') ||
    hay.includes('edebiyat') ||
    hay.includes('türk dili') ||
    hay.includes('turk dili')
  ) {
    return 'turkce';
  }

  // Matematik / Geometri dersleri
  if (hay.includes('matematik') || hay.includes('mat') || hay.includes('geometri')) {
    return 'matematik';
  }

  // Fen Bilimleri dersleri
  if (
    hay.includes('fen') ||
    hay.includes('fizik') ||
    hay.includes('kimya') ||
    hay.includes('biyoloji')
  ) {
    return 'fen';
  }

  return null;
}

function roundNet(n: number): number {
  return Math.round(n * 100) / 100;
}

function shortenExamLabel(exam: ExamResult, index: number): string {
  const shortDate = exam.date ? exam.date.slice(5).split('-').reverse().join('.') : `#${index + 1}`;
  const cleanName = (exam.exam_name || '').trim();
  if (!cleanName) return shortDate;
  const trimmed = cleanName.length > 14 ? `${cleanName.slice(0, 12)}…` : cleanName;
  return `${trimmed} (${shortDate})`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
    payload?: ExamBranchChartPoint;
  }>;
}

function BranchTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-xl border border-[#E5E7EB] student-dark:border-slate-700 bg-white student-dark:bg-[#0E1528] p-3 shadow-lg text-xs space-y-1.5 min-w-[200px]">
      <div className="font-bold text-[#111827] student-dark:text-white leading-snug">
        {row.fullName}
      </div>
      <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
        {row.date} · {row.family} · Toplam {row.totalNet} Net
      </div>
      <div className="pt-1 border-t border-[#E5E7EB] student-dark:border-slate-700/70 space-y-1 tabular-nums">
        {BRANCH_SERIES.map((series) => (
          <div key={series.key} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[#374151] student-dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: series.color }}
              />
              {series.label}
            </span>
            <strong className="text-[#111827] student-dark:text-white">
              {row[series.key]} Net
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BranchNetComparisonBarChart({
  exams,
  examType,
}: BranchNetComparisonBarChartProps) {
  const chartData = useMemo<ExamBranchChartPoint[]>(() => {
    const lastFive = [...exams]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-5);

    return lastFive.map((ex, idx) => {
      const sums: Record<CoreBranchKey, number> = {
        turkce: 0,
        matematik: 0,
        fen: 0,
        sosyal: 0,
      };
      let matchedAny = false;

      for (const b of ex.branches || []) {
        const bucket = classifyBranchSubject(b.subjectId || '', b.subjectName || '');
        if (bucket) {
          sums[bucket] += Number(b.net || 0);
          matchedAny = true;
        }
      }

      return {
        id: ex.id,
        label: shortenExamLabel(ex, idx),
        fullName: ex.exam_name,
        date: ex.date,
        family: ex.exam_family,
        totalNet: ex.total_net,
        turkce: roundNet(sums.turkce),
        matematik: roundNet(sums.matematik),
        fen: roundNet(sums.fen),
        sosyal: roundNet(sums.sosyal),
        hasAnyCoreData: matchedAny,
      };
    });
  }, [exams]);

  const hasRenderableData = chartData.some((d) => d.hasAnyCoreData);

  const branchAverages = useMemo(() => {
    const count = chartData.length;
    if (count === 0) return { turkce: 0, matematik: 0, fen: 0, sosyal: 0 };
    return {
      turkce: roundNet(chartData.reduce((a, d) => a + d.turkce, 0) / count),
      matematik: roundNet(chartData.reduce((a, d) => a + d.matematik, 0) / count),
      fen: roundNet(chartData.reduce((a, d) => a + d.fen, 0) / count),
      sosyal: roundNet(chartData.reduce((a, d) => a + d.sosyal, 0) / count),
    };
  }, [chartData]);

  return (
    <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 mhfz-accent-text student-dark:text-sky-400" />
            Son 5 Deneme Branş Net Gelişimi (Karşılaştırmalı)
          </h4>
          <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
            Türkçe, Matematik, Fen ve Sosyal branşlarındaki son{' '}
            {Math.min(5, Math.max(1, chartData.length))} deneme net dağılımı
            {examType ? ` · ${examType}` : ''}
          </p>
        </div>

        {chartData.length > 0 && hasRenderableData && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
            {BRANCH_SERIES.map((series) => (
              <span key={series.key} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: series.color }}
                />
                <span>
                  {series.label} Ort:{' '}
                  <strong className="text-[#111827] student-dark:text-white">
                    {branchAverages[series.key]}
                  </strong>
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {!hasRenderableData ? (
        <div className="rounded-xl border border-dashed border-[#E5E7EB] student-dark:border-slate-700 p-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400">
          Branş bazlı net karşılaştırma grafiği için Türkçe, Matematik, Fen veya Sosyal derslerini içeren en az bir deneme kaydı gereklidir.
        </div>
      ) : (
        <>
          <div className="w-full h-72 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                barCategoryGap="18%"
                barGap={3}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={{ stroke: '#E5E7EB' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals
                />
                <Tooltip content={<BranchTooltip />} cursor={{ fill: 'rgba(15, 118, 110, 0.06)' }} />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  iconType="square"
                  iconSize={10}
                />
                {BRANCH_SERIES.map((series) => (
                  <Bar
                    key={series.key}
                    dataKey={series.key}
                    name={series.label}
                    fill={series.color}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {chartData.length < 5 && (
            <p className="text-[11px] text-[#6B7280] student-dark:text-slate-400 tabular-nums">
              Şu ana kadar {chartData.length} deneme kaydı bulunduğu için mevcut {chartData.length} deneme karşılaştırılmaktadır (maksimum son 5 deneme).
            </p>
          )}
        </>
      )}
    </div>
  );
}
