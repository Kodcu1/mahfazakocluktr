import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  PenLine,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatNetTr, WizardExamTrackPrefill } from '../config/netCalculatorConfig';
import {
  buildCustomGoalSummary,
  computeRemainingNetToTarget,
  computeTargetProgressPercent,
  extractLiveSectionNets,
  filterYokAtlasPrograms,
  getPresetsForSimulatorTab,
  getScoreTypeForSimulatorTab,
  isLiveSnapshotCompatibleWithTab,
  LiveCalculatorSnapshot,
  SIMULATOR_TABS,
  SimulatorExamTab,
  STARTER_YOKATLAS_PROGRAMS,
  YokAtlasProgram,
  YokAtlasUniversityType,
} from '../config/targetDepartmentSimulatorConfig';

interface TargetDepartmentSimulatorSectionProps {
  liveCalculatorSnapshot?: LiveCalculatorSnapshot | null;
  onOpenWizardWithTrack: (prefill: WizardExamTrackPrefill) => void;
}

type SimulatorMode = 'directory' | 'custom';

function formatRankTr(rank: number): string {
  return Math.max(1, Math.round(rank)).toLocaleString('tr-TR');
}

function formatScoreTr(score: number): string {
  return Number(score || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function TargetDepartmentSimulatorSection({
  liveCalculatorSnapshot = null,
  onOpenWizardWithTrack,
}: TargetDepartmentSimulatorSectionProps) {
  const [activeTab, setActiveTab] = useState<SimulatorExamTab>('YKS_EA');
  const [mode, setMode] = useState<SimulatorMode>('directory');
  const [programs, setPrograms] = useState<YokAtlasProgram[]>(STARTER_YOKATLAS_PROGRAMS);
  const [searchQuery, setSearchQuery] = useState('');
  const [universityTypeFilter, setUniversityTypeFilter] = useState<'ALL' | YokAtlasUniversityType>(
    'ALL'
  );
  const [selectedProgramId, setSelectedProgramId] = useState<string>(
    STARTER_YOKATLAS_PROGRAMS.find((p) => p.score_type === 'EA' && p.university_name.includes('Ankara'))
      ?.id || STARTER_YOKATLAS_PROGRAMS[0].id
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    () => getPresetsForSimulatorTab('LGS')[0]?.id || ''
  );

  // Custom Goal state
  const [customSchool, setCustomSchool] = useState('');
  const [customDepartment, setCustomDepartment] = useState('');
  const [customPrimaryNet, setCustomPrimaryNet] = useState<string>('90');
  const [customSecondaryNet, setCustomSecondaryNet] = useState<string>('62');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const resp = await fetch('/api/public/yokatlas-programs');
        if (!resp.ok) return;
        const json = (await resp.json()) as { ok?: boolean; programs?: YokAtlasProgram[] };
        if (active && json.ok && Array.isArray(json.programs) && json.programs.length > 0) {
          setPrograms(json.programs);
        }
      } catch {
        // Starter fallback stays active cleanly
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const activeTabMeta = useMemo(
    () => SIMULATOR_TABS.find((t) => t.id === activeTab) || SIMULATOR_TABS[0],
    [activeTab]
  );

  const activeScoreType = useMemo(() => getScoreTypeForSimulatorTab(activeTab), [activeTab]);
  const isYksTab = activeScoreType !== null;

  const filteredYokPrograms = useMemo(() => {
    if (!activeScoreType) return [];
    return filterYokAtlasPrograms({
      programs,
      scoreType: activeScoreType,
      query: searchQuery,
      universityType: universityTypeFilter,
    });
  }, [programs, activeScoreType, searchQuery, universityTypeFilter]);

  const selectedProgram = useMemo(() => {
    if (!isYksTab) return null;
    const foundInFiltered = filteredYokPrograms.find((p) => p.id === selectedProgramId);
    if (foundInFiltered) return foundInFiltered;
    if (filteredYokPrograms.length > 0) return filteredYokPrograms[0];
    return programs.find((p) => p.score_type === activeScoreType) || null;
  }, [isYksTab, filteredYokPrograms, selectedProgramId, programs, activeScoreType]);

  const presetsForTab = useMemo(() => getPresetsForSimulatorTab(activeTab), [activeTab]);
  const selectedPreset = useMemo(() => {
    return presetsForTab.find((p) => p.id === selectedPresetId) || presetsForTab[0] || null;
  }, [presetsForTab, selectedPresetId]);

  const handleSelectTab = (nextTab: SimulatorExamTab) => {
    setActiveTab(nextTab);
    setSearchQuery('');
    setUniversityTypeFilter('ALL');
    const nextMeta = SIMULATOR_TABS.find((t) => t.id === nextTab) || SIMULATOR_TABS[0];
    if (nextTab === 'LGS') {
      setCustomPrimaryNet('46');
      setCustomSecondaryNet('34');
      const firstPreset = getPresetsForSimulatorTab('LGS')[0];
      if (firstPreset) setSelectedPresetId(firstPreset.id);
    } else if (nextTab === 'KPSS') {
      setCustomPrimaryNet('46');
      setCustomSecondaryNet('45');
      const firstPreset = getPresetsForSimulatorTab('KPSS')[0];
      if (firstPreset) setSelectedPresetId(firstPreset.id);
    } else {
      const nextScore = getScoreTypeForSimulatorTab(nextTab);
      const firstProg = programs.find((p) => p.score_type === nextScore);
      if (firstProg) setSelectedProgramId(firstProg.id);
      setCustomPrimaryNet(nextTab === 'YKS_SAY' ? '100' : nextTab === 'YKS_SOZ' ? '80' : '90');
      setCustomSecondaryNet(nextTab === 'YKS_SAY' ? '70' : nextTab === 'YKS_SOZ' ? '66' : '64');
    }
    void nextMeta;
  };

  const customGoalSummary = useMemo(() => {
    const parsedPrimary = Number(String(customPrimaryNet).replace(',', '.'));
    const parsedSecondary = Number(String(customSecondaryNet).replace(',', '.'));
    return buildCustomGoalSummary({
      tab: activeTab,
      targetSchool: customSchool,
      targetDepartment: customDepartment,
      primaryNet: Number.isFinite(parsedPrimary) ? parsedPrimary : 0,
      secondaryNet: Number.isFinite(parsedSecondary) ? parsedSecondary : 0,
    });
  }, [activeTab, customSchool, customDepartment, customPrimaryNet, customSecondaryNet]);

  const hasCompatibleLiveNet = isLiveSnapshotCompatibleWithTab(liveCalculatorSnapshot, activeTab);
  const liveSectionNets = extractLiveSectionNets(liveCalculatorSnapshot, activeTab);
  const currentPrimaryNet = liveSectionNets.primaryNet;
  const currentSecondaryNet = liveSectionNets.secondaryNet;
  const currentTotalNet = liveSectionNets.totalNet;

  // Unified right-panel target metrics
  const activeGoalView = useMemo(() => {
    if (mode === 'custom') {
      return {
        isCustom: true,
        isYokAtlas: false,
        title: customGoalSummary.displayTitle,
        subtitle: customGoalSummary.targetSchool
          ? `${customGoalSummary.wizardTrackLabel} · Kişisel Hedef Planı`
          : `${customGoalSummary.wizardTrackLabel} · Kendi Belirlediğin Hedef Net Bandı`,
        metaLine: `${customGoalSummary.wizardTrackLabel} · Kendi Hedefim`,
        primaryLabel: customGoalSummary.primarySectionLabel,
        primaryTarget: customGoalSummary.primaryTargetNet,
        primaryMax: customGoalSummary.primaryMaxNet,
        secondaryLabel: customGoalSummary.secondarySectionLabel,
        secondaryTarget: customGoalSummary.secondaryTargetNet,
        secondaryMax: customGoalSummary.secondaryMaxNet,
        totalTarget: customGoalSummary.totalTargetNet,
        totalMax: customGoalSummary.totalMaxNet,
        coachNote:
          'Belirlediğin özel hedef netlere ulaşmak için haftalık deneme analizi ve eksik konu takibiyle kişiselleştirilmiş çalışma planı oluşturulur.',
        yokProgram: null as YokAtlasProgram | null,
        wizardPrefill: {
          examType: customGoalSummary.wizardExamType,
          boxField: customGoalSummary.wizardBoxField,
          trackLabel: customGoalSummary.wizardTrackLabel,
          targetUniversity: customGoalSummary.targetSchool || undefined,
          targetDepartment: customGoalSummary.targetDepartment || undefined,
          targetSummaryLabel: customGoalSummary.displayTitle,
        } satisfies WizardExamTrackPrefill,
      };
    }

    if (isYksTab && selectedProgram) {
      return {
        isCustom: false,
        isYokAtlas: true,
        title: selectedProgram.department_name,
        subtitle: selectedProgram.university_name,
        metaLine: `${selectedProgram.city} · ${selectedProgram.university_type} · ${selectedProgram.data_year} YÖK Atlas Verisi`,
        primaryLabel: activeTabMeta.primaryLabel,
        primaryTarget: selectedProgram.tyt_avg_net,
        primaryMax: 120,
        secondaryLabel: activeTabMeta.secondaryLabel,
        secondaryTarget: selectedProgram.ayt_avg_net,
        secondaryMax: 80,
        totalTarget: selectedProgram.total_avg_net,
        totalMax: 200,
        coachNote: `${selectedProgram.university_name} ${selectedProgram.department_name} için ${selectedProgram.data_year} yerleşen ortalaması TYT ${formatNetTr(selectedProgram.tyt_avg_net)} + AYT ${formatNetTr(selectedProgram.ayt_avg_net)} net bandındadır.`,
        yokProgram: selectedProgram,
        wizardPrefill: {
          examType: 'YKS' as const,
          boxField: activeTabMeta.wizardBoxField,
          trackLabel: activeTabMeta.label,
          targetUniversity: selectedProgram.university_name,
          targetDepartment: selectedProgram.department_name,
          targetSummaryLabel: `${selectedProgram.university_name} — ${selectedProgram.department_name}`,
        } satisfies WizardExamTrackPrefill,
      };
    }

    const preset = selectedPreset || getPresetsForSimulatorTab(activeTab)[0];
    return {
      isCustom: false,
      isYokAtlas: false,
      title: preset.title,
      subtitle: preset.subtitle,
      metaLine: `${preset.wizardTrackLabel} · ${preset.rankBandLabel}`,
      primaryLabel: preset.primarySectionLabel,
      primaryTarget: preset.primaryTargetNet,
      primaryMax: preset.primaryMaxNet,
      secondaryLabel: preset.secondarySectionLabel,
      secondaryTarget: preset.secondaryTargetNet,
      secondaryMax: preset.secondaryMaxNet,
      totalTarget: preset.totalTargetNet,
      totalMax: preset.totalMaxNet,
      coachNote: preset.coachStrategyNote,
      yokProgram: null as YokAtlasProgram | null,
      wizardPrefill: {
        examType: preset.wizardExamType,
        boxField: preset.wizardBoxField,
        trackLabel: preset.wizardTrackLabel,
        targetDepartment: preset.title,
        targetSummaryLabel: preset.title,
      } satisfies WizardExamTrackPrefill,
    };
  }, [mode, customGoalSummary, isYksTab, selectedProgram, selectedPreset, activeTab, activeTabMeta]);

  const totalProgress = computeRemainingNetToTarget(currentTotalNet, activeGoalView.totalTarget);
  const totalProgressPercent = computeTargetProgressPercent(
    currentTotalNet,
    activeGoalView.totalTarget
  );
  const primaryDiff = computeRemainingNetToTarget(currentPrimaryNet, activeGoalView.primaryTarget);
  const secondaryDiff = computeRemainingNetToTarget(
    currentSecondaryNet,
    activeGoalView.secondaryTarget
  );

  const primaryBarPercent = Math.min(
    100,
    Math.round((activeGoalView.primaryTarget / activeGoalView.primaryMax) * 100)
  );
  const secondaryBarPercent = Math.min(
    100,
    Math.round((activeGoalView.secondaryTarget / activeGoalView.secondaryMax) * 100)
  );

  const livePrimaryPercent = hasCompatibleLiveNet
    ? Math.min(100, Math.round((currentPrimaryNet / activeGoalView.primaryMax) * 100))
    : 0;
  const liveSecondaryPercent = hasCompatibleLiveNet
    ? Math.min(100, Math.round((currentSecondaryNet / activeGoalView.secondaryMax) * 100))
    : 0;

  return (
    <section
      id="hedef-simulatoru"
      className="py-20 bg-[#F7F8FC] border-b border-slate-200 scroll-mt-24"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#5B21B6]">
              YÖK Atlas Verileri &amp; Kişisel Hedef Simülatörü
            </div>
            <h2
              className="text-3xl sm:text-4xl font-black text-[#0F172A] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Hedef Bölüm &amp; Net Simülatörü
            </h2>
            <p className="text-sm text-[#475569] leading-relaxed">
              YKS için üniversite ve bölüm bazlı YÖK Atlas yerleşen ortalama netlerini inceleyin,
              LGS/KPSS hedeflerini karşılaştırın veya kendi özel hedef netinizi belirleyip mevcut
              netinizle arasındaki farkı anında görün.
            </p>
          </div>

          {/* Mode Toggle: YÖK Atlas / Hazır Hedefler vs Kendi Hedefimi Belirle */}
          <div
            role="tablist"
            aria-label="Simülatör modu"
            className="inline-flex items-center gap-1 bg-white p-1.5 rounded-2xl border border-slate-200 self-start shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'directory'}
              onClick={() => setMode('directory')}
              className={`px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                mode === 'directory'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Target className="w-3.5 h-3.5" aria-hidden="true" />
              <span>YÖK Atlas / Hazır Hedefler</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'custom'}
              onClick={() => setMode('custom')}
              className={`px-4 py-2.5 min-h-[40px] rounded-xl text-xs font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                mode === 'custom'
                  ? 'bg-[#5B21B6] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kendi Hedefimi Belirle</span>
            </button>
          </div>
        </div>

        {/* Exam Track Tabs */}
        <div
          role="tablist"
          aria-label="Hedef sınav alanı"
          className="flex flex-wrap items-center gap-2"
        >
          {SIMULATOR_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
                className={`px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold border transition whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#334155] border-slate-200 hover:border-slate-300 hover:text-[#0F172A]'
                }`}
              >
                {tab.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Main 2-Column Simulator Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* LEFT PANEL: YÖK Atlas Search / LGS-KPSS Presets / Custom Goal Inputs */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 flex flex-col gap-4">
            {mode === 'custom' ? (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="text-xs font-extrabold text-[#5B21B6] uppercase tracking-wider">
                    Özel Hedef Tanımla · {activeTabMeta.label}
                  </div>
                  <h3 className="text-lg font-black text-[#0F172A]">Kendi Hedefini Belirle</h3>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Hedeflediğin üniversite, okul veya bölüm adını ve hedeflediğin netleri gir;
                    ilerleme çubukları ve kalan net farkı anında hesaplansın.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="custom-target-school"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      {activeTab === 'LGS'
                        ? 'Hedef Lise / Okul Adı (İsteğe Bağlı)'
                        : activeTab === 'KPSS'
                        ? 'Hedef Kurum / Kadro (İsteğe Bağlı)'
                        : 'Hedef Üniversite Adı (İsteğe Bağlı)'}
                    </label>
                    <input
                      id="custom-target-school"
                      type="text"
                      value={customSchool}
                      onChange={(e) => setCustomSchool(e.target.value)}
                      placeholder={
                        activeTab === 'LGS'
                          ? 'Örn: Ankara Fen Lisesi'
                          : activeTab === 'KPSS'
                          ? 'Örn: Merkezi Atama / A Grubu'
                          : 'Örn: Ankara Üniversitesi'
                      }
                      className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-[#F7F8FC] border border-slate-200 focus:bg-white focus:border-[#5B21B6] focus:outline-none text-sm text-[#0F172A]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="custom-target-department"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      {activeTab === 'LGS'
                        ? 'Hedef Yüzdelik / Puan Hedefi'
                        : activeTab === 'KPSS'
                        ? 'Hedef Puan / Bölüm Hedefi'
                        : 'Hedef Bölüm / Puan Hedefi'}
                    </label>
                    <input
                      id="custom-target-department"
                      type="text"
                      value={customDepartment}
                      onChange={(e) => setCustomDepartment(e.target.value)}
                      placeholder={
                        activeTab === 'LGS'
                          ? 'Örn: %1 Yüzdelik · 485 Puan'
                          : activeTab === 'KPSS'
                          ? 'Örn: KPSS 92+ Puan'
                          : 'Örn: Hukuk veya Bilgisayar Mühendisliği'
                      }
                      className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-[#F7F8FC] border border-slate-200 focus:bg-white focus:border-[#5B21B6] focus:outline-none text-sm text-[#0F172A]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="custom-primary-net"
                        className="block text-xs font-bold text-[#0F172A] mb-1.5"
                      >
                        Hedef {activeTabMeta.primaryLabel} (Maks. {activeTabMeta.primaryMax})
                      </label>
                      <input
                        id="custom-primary-net"
                        type="number"
                        min={0}
                        max={activeTabMeta.primaryMax}
                        step="0.5"
                        value={customPrimaryNet}
                        onChange={(e) => setCustomPrimaryNet(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-[#F7F8FC] border border-slate-200 focus:bg-white focus:border-[#5B21B6] focus:outline-none text-sm font-bold text-[#0F172A] tabular-nums"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="custom-secondary-net"
                        className="block text-xs font-bold text-[#0F172A] mb-1.5"
                      >
                        Hedef {activeTabMeta.secondaryLabel} (Maks. {activeTabMeta.secondaryMax})
                      </label>
                      <input
                        id="custom-secondary-net"
                        type="number"
                        min={0}
                        max={activeTabMeta.secondaryMax}
                        step="0.5"
                        value={customSecondaryNet}
                        onChange={(e) => setCustomSecondaryNet(e.target.value)}
                        className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl bg-[#F7F8FC] border border-slate-200 focus:bg-white focus:border-[#5B21B6] focus:outline-none text-sm font-bold text-[#0F172A] tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 text-xs text-[#475569] leading-relaxed">
                  Toplam hedef netin{' '}
                  <strong className="text-[#0F172A] tabular-nums">
                    {formatNetTr(customGoalSummary.totalTargetNet)}
                  </strong>{' '}
                  olarak hesaplandı. Yukarıdaki Net Hesaplama Aracı&apos;na deneme sonuçlarını
                  girdiğinde kalan net farkı sağ kartta canlı güncellenir.
                </div>
              </div>
            ) : isYksTab ? (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#64748B]">
                      Üniversite &amp; Bölüm Seç ({activeScoreType})
                    </span>
                    <span className="text-xs font-semibold text-[#5B21B6] tabular-nums">
                      {filteredYokPrograms.length} program
                    </span>
                  </div>

                  {/* Search Box */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Bölüm, üniversite veya şehir ara (Örn: Hukuk, ODTÜ, Tıp)..."
                      aria-label="Üniversite veya bölüm ara"
                      className="w-full pl-10 pr-9 py-2.5 min-h-[42px] rounded-xl bg-[#F7F8FC] border border-slate-200 focus:bg-white focus:border-[#5B21B6] focus:outline-none text-xs sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Aramayı temizle"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#64748B] hover:text-[#0F172A]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Devlet / Vakıf Filter */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#64748B] inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      Üniversite Türü
                    </span>
                    <div className="inline-flex items-center gap-1 bg-[#F7F8FC] p-1 rounded-xl border border-slate-200">
                      {(['ALL', 'Devlet', 'Vakıf'] as const).map((typeOpt) => {
                        const active = universityTypeFilter === typeOpt;
                        return (
                          <button
                            key={typeOpt}
                            type="button"
                            onClick={() => setUniversityTypeFilter(typeOpt)}
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                              active
                                ? 'bg-[#0F172A] text-white'
                                : 'text-[#475569] hover:text-[#0F172A]'
                            }`}
                          >
                            {typeOpt === 'ALL' ? 'Tümü' : typeOpt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Scrollable Program List */}
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {filteredYokPrograms.length === 0 ? (
                    <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-5 text-center space-y-2">
                      <p className="text-xs font-bold text-[#0F172A]">
                        Aramanızla eşleşen program bulunamadı.
                      </p>
                      <p className="text-xs text-[#64748B]">
                        Farklı bir anahtar kelime deneyebilir veya kendi özel hedefinizi
                        belirleyebilirsiniz.
                      </p>
                      <button
                        type="button"
                        onClick={() => setMode('custom')}
                        className="mt-1 px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-bold hover:bg-[#4C1D95] transition"
                      >
                        Kendi Hedefimi Belirle
                      </button>
                    </div>
                  ) : (
                    filteredYokPrograms.map((program) => {
                      const active = selectedProgram?.id === program.id;
                      return (
                        <button
                          key={program.id}
                          type="button"
                          onClick={() => setSelectedProgramId(program.id)}
                          className={`w-full text-left p-3.5 rounded-2xl border transition-all ${
                            active
                              ? 'bg-[#0F172A] text-white border-[#0F172A]'
                              : 'bg-[#F7F8FC] hover:bg-white text-[#0F172A] border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-sm font-black leading-snug truncate">
                                {program.department_name}
                              </div>
                              <div
                                className={`text-xs font-semibold truncate ${
                                  active ? 'text-slate-200' : 'text-[#334155]'
                                }`}
                              >
                                {program.university_name}
                              </div>
                              <div
                                className={`text-[11px] font-medium ${
                                  active ? 'text-slate-300' : 'text-[#64748B]'
                                }`}
                              >
                                {program.city} · {program.university_type} · Sıra{' '}
                                <span className="tabular-nums font-bold">
                                  {formatRankTr(program.base_rank)}
                                </span>
                              </div>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className={`text-sm font-black ${
                                  active ? 'text-[#C4B5FD]' : 'text-[#5B21B6]'
                                }`}
                              >
                                {formatNetTr(program.total_avg_net)}
                              </div>
                              <div
                                className={`text-[10px] font-semibold ${
                                  active ? 'text-slate-300' : 'text-[#64748B]'
                                }`}
                              >
                                ort. net
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              /* LGS / KPSS Presets */
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#64748B]">
                    Hedef Seçin ({activeTabMeta.label})
                  </span>
                  <button
                    type="button"
                    onClick={() => setMode('custom')}
                    className="text-xs font-bold text-[#5B21B6] hover:underline whitespace-nowrap"
                  >
                    + Kendi Hedefini Gir
                  </button>
                </div>

                <div className="space-y-2.5">
                  {presetsForTab.map((preset) => {
                    const active = selectedPreset?.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedPresetId(preset.id)}
                        className={`w-full text-left p-4 rounded-2xl border transition-all ${
                          active
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-[#F7F8FC] hover:bg-white text-[#0F172A] border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="text-sm font-black leading-snug">{preset.title}</div>
                            <div
                              className={`text-xs ${active ? 'text-slate-300' : 'text-[#64748B]'}`}
                            >
                              {preset.subtitle}
                            </div>
                          </div>
                          <span
                            className={`text-xs font-black tabular-nums shrink-0 ${
                              active ? 'text-[#C4B5FD]' : 'text-[#5B21B6]'
                            }`}
                          >
                            {preset.totalTargetNet} net
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT PANEL: Target Detail Card & Live Remaining Net Comparison */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-6">
              {/* Top Heading & Metadata */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100">
                <div className="space-y-1.5 min-w-0">
                  <div className="text-xs font-bold text-[#5B21B6] inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{activeGoalView.metaLine}</span>
                  </div>
                  <h3 className="text-2xl sm:text-[26px] font-black text-[#0F172A] tracking-tight leading-tight">
                    {activeGoalView.title}
                  </h3>
                  <p className="text-sm font-semibold text-[#475569]">{activeGoalView.subtitle}</p>
                </div>

                <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 px-4 py-3 text-left sm:text-right shrink-0 tabular-nums">
                  <div className="text-[11px] font-semibold text-[#64748B]">
                    {activeGoalView.isYokAtlas ? 'Ortalama Toplam Net' : 'Toplam Hedef Net'}
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-[#0F172A]">
                    {formatNetTr(activeGoalView.totalTarget)}
                    <span className="text-xs font-semibold text-[#64748B] ml-1">
                      / {activeGoalView.totalMax}
                    </span>
                  </div>
                </div>
              </div>

              {/* YÖK Atlas Structured KPI Strip (Rank, Base Score, Year) */}
              {activeGoalView.yokProgram && (
                <div className="grid grid-cols-3 gap-3 tabular-nums">
                  <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-3.5">
                    <div className="text-[11px] font-semibold text-[#64748B]">
                      {activeGoalView.yokProgram.data_year} Taban Sıra
                    </div>
                    <div className="text-base sm:text-lg font-black text-[#0F172A] mt-0.5">
                      {formatRankTr(activeGoalView.yokProgram.base_rank)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-3.5">
                    <div className="text-[11px] font-semibold text-[#64748B]">Taban Puan</div>
                    <div className="text-base sm:text-lg font-black text-[#0F172A] mt-0.5">
                      {formatScoreTr(activeGoalView.yokProgram.base_score)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-3.5">
                    <div className="text-[11px] font-semibold text-[#64748B]">Puan Türü</div>
                    <div className="text-base sm:text-lg font-black text-[#5B21B6] mt-0.5">
                      {activeGoalView.yokProgram.score_type} · {activeGoalView.yokProgram.university_type}
                    </div>
                  </div>
                </div>
              )}

              {/* Section Net Progress Bars (TYT & AYT / LGS / KPSS) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#334155]">{activeGoalView.primaryLabel}</span>
                    <span className="text-[#0F172A] tabular-nums">
                      {formatNetTr(activeGoalView.primaryTarget)} / {activeGoalView.primaryMax}
                    </span>
                  </div>
                  <div className="relative w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-[#0F172A] rounded-full transition-all duration-300"
                      style={{ width: `${primaryBarPercent}%` }}
                    />
                    {hasCompatibleLiveNet && (
                      <div
                        className="absolute inset-y-0 left-0 bg-[#10B981]/80 rounded-full transition-all duration-300"
                        style={{ width: `${livePrimaryPercent}%` }}
                      />
                    )}
                  </div>
                  {hasCompatibleLiveNet && (
                    <div className="text-[11px] font-semibold text-[#475569] tabular-nums flex items-center justify-between">
                      <span>Mevcut: {formatNetTr(currentPrimaryNet)}</span>
                      <span className={primaryDiff.reached ? 'text-[#0F766E]' : 'text-[#5B21B6]'}>
                        {primaryDiff.reached
                          ? 'Hedef bandında'
                          : `+${formatNetTr(primaryDiff.remainingNet)} net gerekli`}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#334155]">{activeGoalView.secondaryLabel}</span>
                    <span className="text-[#5B21B6] tabular-nums">
                      {formatNetTr(activeGoalView.secondaryTarget)} / {activeGoalView.secondaryMax}
                    </span>
                  </div>
                  <div className="relative w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-[#5B21B6] rounded-full transition-all duration-300"
                      style={{ width: `${secondaryBarPercent}%` }}
                    />
                    {hasCompatibleLiveNet && (
                      <div
                        className="absolute inset-y-0 left-0 bg-[#10B981]/80 rounded-full transition-all duration-300"
                        style={{ width: `${liveSecondaryPercent}%` }}
                      />
                    )}
                  </div>
                  {hasCompatibleLiveNet && (
                    <div className="text-[11px] font-semibold text-[#475569] tabular-nums flex items-center justify-between">
                      <span>Mevcut: {formatNetTr(currentSecondaryNet)}</span>
                      <span className={secondaryDiff.reached ? 'text-[#0F766E]' : 'text-[#5B21B6]'}>
                        {secondaryDiff.reached
                          ? 'Hedef bandında'
                          : `+${formatNetTr(secondaryDiff.remainingNet)} net gerekli`}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Comparison Banner with Net Calculator Above */}
              {hasCompatibleLiveNet ? (
                <div className="rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0F766E]">
                      {totalProgress.reached ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <TrendingUp className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {totalProgress.reached
                          ? 'Hedef Net Bandındasın! Sıralama Koruması Zamanı'
                          : `Hedefe Kalan Net: +${formatNetTr(totalProgress.remainingNet)} Net`}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-[#0F172A] tabular-nums">
                      Mevcut Netin: {formatNetTr(currentTotalNet)} · %{totalProgressPercent}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-white border border-[#99F6E4] overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                      style={{ width: `${totalProgressPercent}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-[#475569] leading-relaxed">
                    Yukarıdaki <strong className="text-[#0F172A]">Net Hesaplama Aracı</strong>&apos;na
                    son deneme sonuçlarını girdiğinde{' '}
                    <strong className="text-[#5B21B6]">Hedefe Kalan Net</strong> farkın burada
                    otomatik hesaplanır.
                  </div>
                  <a
                    href="#net-hesapla"
                    className="text-xs font-bold text-[#5B21B6] hover:text-[#4C1D95] whitespace-nowrap shrink-0"
                  >
                    Netimi Hesapla ↑
                  </a>
                </div>
              )}

              {/* Coach Strategy Note */}
              <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 flex items-start gap-3">
                <Sparkles className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
                  {activeGoalView.coachNote}
                </p>
              </div>
            </div>

            {/* Action Buttons: Wizard Handoff + Official YÖK Atlas Link */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenWizardWithTrack(activeGoalView.wizardPrefill)}
                className="flex-1 px-6 py-3.5 min-h-[46px] rounded-2xl bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold text-xs sm:text-sm transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>Bu Hedef İçin Koçluk Planımı Oluştur</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              {activeGoalView.yokProgram && (
                <a
                  href={activeGoalView.yokProgram.yokatlas_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-3.5 min-h-[46px] rounded-2xl bg-white hover:bg-[#F7F8FC] text-[#0F172A] border border-slate-300 font-bold text-xs sm:text-sm transition inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>YÖK Atlas&apos;ta Resmî Veriyi Gör</span>
                  <ExternalLink className="w-4 h-4 text-[#5B21B6] shrink-0" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
