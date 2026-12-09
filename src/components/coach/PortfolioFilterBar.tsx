import React from 'react';
import { Filter, RotateCcw, Search, Users } from 'lucide-react';
import type { AytField, ExamType, StudentProfile } from '../../types';

export interface PortfolioFilterState {
  studentId: string; // 'all' | studentId
  searchQuery: string;
  examType: 'all' | ExamType;
  aytField: 'all' | AytField;
  activeStatus: 'all' | 'active' | 'passive';
  gradeLevel: string; // 'all' | grade string
  coachId: string; // 'all' | coachId (admin only)
  itemStatus: string; // 'all' | screen status
  leagueName: string; // 'all' | league name
  dateFrom: string;
  dateTo: string;
}

export function createDefaultPortfolioFilterState(): PortfolioFilterState {
  return {
    studentId: 'all',
    searchQuery: '',
    examType: 'all',
    aytField: 'all',
    activeStatus: 'all',
    gradeLevel: 'all',
    coachId: 'all',
    itemStatus: 'all',
    leagueName: 'all',
    dateFrom: '',
    dateTo: '',
  };
}

export function isPortfolioFilterActive(filter: PortfolioFilterState): boolean {
  return (
    filter.studentId !== 'all' ||
    filter.searchQuery.trim() !== '' ||
    filter.examType !== 'all' ||
    filter.aytField !== 'all' ||
    filter.activeStatus !== 'all' ||
    filter.gradeLevel !== 'all' ||
    filter.coachId !== 'all' ||
    filter.itemStatus !== 'all' ||
    filter.leagueName !== 'all' ||
    filter.dateFrom !== '' ||
    filter.dateTo !== ''
  );
}

export function matchesPortfolioStudentFilter(
  student: Partial<StudentProfile> | undefined | null,
  filter: PortfolioFilterState
): boolean {
  if (!student) return false;
  if (filter.studentId !== 'all' && student.id !== filter.studentId) {
    return false;
  }
  if (filter.examType !== 'all' && (student.exam_type || 'YKS') !== filter.examType) {
    return false;
  }
  if (filter.aytField !== 'all') {
    if ((student.exam_type || 'YKS') !== 'YKS' || student.ayt_field !== filter.aytField) {
      return false;
    }
  }
  if (filter.activeStatus === 'active' && student.is_suspended) {
    return false;
  }
  if (filter.activeStatus === 'passive' && !student.is_suspended) {
    return false;
  }
  if (filter.gradeLevel !== 'all') {
    const normalizedGrade = (student.grade_level || '').trim().toLowerCase();
    if (normalizedGrade !== filter.gradeLevel.trim().toLowerCase()) {
      return false;
    }
  }
  if (filter.coachId !== 'all' && student.coach_id !== filter.coachId) {
    return false;
  }
  if (filter.leagueName !== 'all' && (student.league || 'Bronz') !== filter.leagueName) {
    return false;
  }
  return true;
}

export function matchesPortfolioDateRange(
  rawDate: string | undefined | null,
  filter: PortfolioFilterState
): boolean {
  if (!filter.dateFrom && !filter.dateTo) return true;
  if (!rawDate) return false;
  const isoDay = rawDate.slice(0, 10);
  if (filter.dateFrom && isoDay < filter.dateFrom) return false;
  if (filter.dateTo && isoDay > filter.dateTo) return false;
  return true;
}

export function describePortfolioFilters(
  filter: PortfolioFilterState,
  students: Partial<StudentProfile>[]
): string {
  const parts: string[] = [];
  if (filter.studentId === 'all') {
    parts.push('Tüm Yetkili Öğrenciler');
  } else {
    const s = students.find((st) => st.id === filter.studentId);
    parts.push(`Öğrenci: ${s?.full_name || filter.studentId}`);
  }
  if (filter.examType !== 'all') parts.push(`Sınav: ${filter.examType}`);
  if (filter.aytField !== 'all') {
    const fieldMap: Record<AytField, string> = {
      sayisal: 'Sayısal',
      esit_agirlik: 'Eşit Ağırlık',
      sozel: 'Sözel',
      dil: 'Dil',
    };
    parts.push(`Alan: ${fieldMap[filter.aytField]}`);
  }
  if (filter.activeStatus !== 'all') {
    parts.push(`Durum: ${filter.activeStatus === 'active' ? 'Aktif' : 'Pasif'}`);
  }
  if (filter.gradeLevel !== 'all') parts.push(`Sınıf: ${filter.gradeLevel}`);
  if (filter.itemStatus !== 'all') parts.push(`İşlem: ${filter.itemStatus}`);
  if (filter.leagueName !== 'all') parts.push(`Lig: ${filter.leagueName}`);
  if (filter.dateFrom || filter.dateTo) {
    parts.push(`Tarih: ${filter.dateFrom || '...'} – ${filter.dateTo || '...'}`);
  }
  return parts.join(' · ');
}

interface StatusOption {
  value: string;
  label: string;
}

interface CoachOption {
  id: string;
  full_name: string;
}

interface PortfolioFilterBarProps {
  filter: PortfolioFilterState;
  onChange: (next: PortfolioFilterState) => void;
  students: Partial<StudentProfile>[];
  statusOptions?: StatusOption[];
  statusLabel?: string;
  leagueOptions?: string[];
  isAdminView?: boolean;
  coaches?: CoachOption[];
  searchPlaceholder?: string;
  extraControls?: React.ReactNode;
  resultSummary?: string;
  onResetAll?: () => void;
}

const DEFAULT_GRADE_OPTIONS = [
  '8. Sınıf',
  '9. Sınıf',
  '10. Sınıf',
  '11. Sınıf',
  '12. Sınıf',
  'Mezun',
  'KPSS Lisans / Ön Lisans',
];

export const PortfolioFilterBar: React.FC<PortfolioFilterBarProps> = ({
  filter,
  onChange,
  students,
  statusOptions,
  statusLabel = 'İşlem Durumu',
  leagueOptions,
  isAdminView = false,
  coaches = [],
  searchPlaceholder = 'Öğrenci, konu, başlık veya not ara...',
  extraControls,
  resultSummary,
  onResetAll,
}) => {
  const gradeOptions = React.useMemo(() => {
    const set = new Set<string>(DEFAULT_GRADE_OPTIONS);
    students.forEach((s) => {
      if (s.grade_level && s.grade_level.trim()) {
        set.add(s.grade_level.trim());
      }
    });
    return Array.from(set);
  }, [students]);

  const activeFilterCount = [
    filter.studentId !== 'all',
    filter.searchQuery.trim() !== '',
    filter.examType !== 'all',
    filter.aytField !== 'all',
    filter.activeStatus !== 'all',
    filter.gradeLevel !== 'all',
    filter.coachId !== 'all',
    filter.itemStatus !== 'all',
    filter.leagueName !== 'all',
    filter.dateFrom !== '' || filter.dateTo !== '',
  ].filter(Boolean).length;

  const update = (patch: Partial<PortfolioFilterState>) => {
    onChange({ ...filter, ...patch });
  };

  return (
    <section
      aria-label="Ortak Öğrenci ve Portföy Filtre Merkezi"
      className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F3F4F6]">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
          <Filter className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span>Ortak Filtre Merkezi</span>
          {resultSummary && (
            <span className="text-[#6B7280] font-normal tabular-nums">· {resultSummary}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {extraControls}
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange(createDefaultPortfolioFilterState());
                onResetAll?.();
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] hover:bg-[#F3F4F6] text-xs font-semibold text-[#374151] inline-flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Filtreleri Temizle ({activeFilterCount})</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
        {/* Search */}
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filter.searchQuery}
            onChange={(e) => update({ searchQuery: e.target.value })}
            placeholder={searchPlaceholder}
            className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs text-[#111827] placeholder:text-[#9CA3AF]"
          />
        </div>

        {/* Optional Single Student Selection (Default: ALL authorized students) */}
        <div>
          <label className="sr-only">Öğrenci Filtresi</label>
          <div className="relative">
            <Users className="w-3.5 h-3.5 text-[#0F766E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={filter.studentId}
              onChange={(e) => update({ studentId: e.target.value })}
              className="w-full min-h-[44px] pl-8 pr-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-semibold text-[#111827]"
            >
              <option value="all">Tüm Yetkili Öğrenciler ({students.length})</option>
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.exam_type || 'YKS'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Sınav Türü */}
        <div>
          <select
            value={filter.examType}
            onChange={(e) => {
              const nextExam = e.target.value as 'all' | ExamType;
              update({
                examType: nextExam,
                aytField: nextExam !== 'all' && nextExam !== 'YKS' ? 'all' : filter.aytField,
              });
            }}
            aria-label="Sınav Türü"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
          >
            <option value="all">Tüm Sınav Türleri</option>
            <option value="LGS">LGS</option>
            <option value="YKS">YKS</option>
            <option value="KPSS">KPSS</option>
          </select>
        </div>

        {/* YKS Alanı */}
        <div>
          <select
            value={filter.aytField}
            onChange={(e) =>
              update({
                aytField: e.target.value as 'all' | AytField,
                examType: e.target.value !== 'all' ? 'YKS' : filter.examType,
              })
            }
            aria-label="YKS Alanı"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
          >
            <option value="all">Tüm YKS Alanları</option>
            <option value="sayisal">YKS Sayısal</option>
            <option value="esit_agirlik">YKS Eşit Ağırlık</option>
            <option value="sozel">YKS Sözel</option>
            <option value="dil">YKS Dil</option>
          </select>
        </div>

        {/* Öğrenci Durumu */}
        <div>
          <select
            value={filter.activeStatus}
            onChange={(e) =>
              update({ activeStatus: e.target.value as 'all' | 'active' | 'passive' })
            }
            aria-label="Öğrenci Durumu"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
          >
            <option value="all">Aktif / Pasif (Tümü)</option>
            <option value="active">Aktif Öğrenciler</option>
            <option value="passive">Pasif / Askıdaki Öğrenciler</option>
          </select>
        </div>
      </div>

      {/* Second Row: Sınıf, Koç (admin), İşlem Durumu, Lig (opsiyonel), Tarih Aralığı */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
        <div>
          <select
            value={filter.gradeLevel}
            onChange={(e) => update({ gradeLevel: e.target.value })}
            aria-label="Sınıf Seviyesi"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
          >
            <option value="all">Tüm Sınıflar</option>
            {gradeOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        {isAdminView && coaches.length > 0 && (
          <div>
            <select
              value={filter.coachId}
              onChange={(e) => update({ coachId: e.target.value })}
              aria-label="Koç Filtresi"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
            >
              <option value="all">Tüm Koçlar</option>
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  Koç: {c.full_name}
                </option>
              ))}
            </select>
          </div>
        )}

        {statusOptions && statusOptions.length > 0 && (
          <div>
            <select
              value={filter.itemStatus}
              onChange={(e) => update({ itemStatus: e.target.value })}
              aria-label={statusLabel}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
            >
              <option value="all">{statusLabel}: Tümü</option>
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {leagueOptions && leagueOptions.length > 0 && (
          <div>
            <select
              value={filter.leagueName}
              onChange={(e) => update({ leagueName: e.target.value })}
              aria-label="Lig Filtresi"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-medium text-[#111827]"
            >
              <option value="all">Tüm Ligler</option>
              {leagueOptions.map((lg) => (
                <option key={lg} value={lg}>
                  {lg} Ligi
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <input
            type="date"
            value={filter.dateFrom}
            onChange={(e) => update({ dateFrom: e.target.value })}
            aria-label="Başlangıç Tarihi"
            title="Başlangıç Tarihi"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs text-[#111827] tabular-nums"
          />
        </div>

        <div>
          <input
            type="date"
            value={filter.dateTo}
            onChange={(e) => update({ dateTo: e.target.value })}
            aria-label="Bitiş Tarihi"
            title="Bitiş Tarihi"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs text-[#111827] tabular-nums"
          />
        </div>
      </div>
    </section>
  );
};
