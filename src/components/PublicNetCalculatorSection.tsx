import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Calculator, RotateCcw } from 'lucide-react';
import {
  calculateSectionSummary,
  calculateSubjectMetrics,
  clampSubjectCounts,
  formatNetTr,
  getPenaltyDivisorForExam,
  getSectionsForExam,
  NET_CALCULATOR_EXAM_META,
  NetCalculatorExam,
  resolveWizardExamTrack,
  SubjectAnswerCount,
  WizardExamTrackPrefill,
  YKS_AYT_FIELD_OPTIONS,
  YksAytField,
} from '../config/netCalculatorConfig';
import { LiveCalculatorSnapshot } from '../config/targetDepartmentSimulatorConfig';

interface PublicNetCalculatorSectionProps {
  onOpenWizardWithTrack: (track: WizardExamTrackPrefill) => void;
  onSummaryChange?: (snapshot: LiveCalculatorSnapshot) => void;
}

const EXAM_TABS: NetCalculatorExam[] = ['YKS', 'LGS', 'KPSS'];

export function PublicNetCalculatorSection({
  onOpenWizardWithTrack,
  onSummaryChange,
}: PublicNetCalculatorSectionProps) {
  const [activeExam, setActiveExam] = useState<NetCalculatorExam>('YKS');
  const [yksField, setYksField] = useState<YksAytField>('EA');
  const [countsBySubject, setCountsBySubject] = useState<Record<string, SubjectAnswerCount>>({});

  const examMeta = NET_CALCULATOR_EXAM_META[activeExam];
  const penaltyDivisor = getPenaltyDivisorForExam(activeExam);

  const sections = useMemo(
    () => getSectionsForExam(activeExam, yksField),
    [activeExam, yksField]
  );

  const sectionSummaries = useMemo(
    () =>
      sections.map((section) => ({
        section,
        summary: calculateSectionSummary(section, countsBySubject, penaltyDivisor),
      })),
    [sections, countsBySubject, penaltyDivisor]
  );

  const grandTotal = useMemo(() => {
    return sectionSummaries.reduce(
      (acc, item) => ({
        totalQuestions: acc.totalQuestions + item.summary.totalQuestions,
        totalCorrect: acc.totalCorrect + item.summary.totalCorrect,
        totalWrong: acc.totalWrong + item.summary.totalWrong,
        totalBlank: acc.totalBlank + item.summary.totalBlank,
        totalNet: acc.totalNet + item.summary.totalNet,
      }),
      { totalQuestions: 0, totalCorrect: 0, totalWrong: 0, totalBlank: 0, totalNet: 0 }
    );
  }, [sectionSummaries]);

  const activeTrackPrefill = useMemo(
    () => resolveWizardExamTrack(activeExam, yksField),
    [activeExam, yksField]
  );

  const hasAnyInput = grandTotal.totalCorrect > 0 || grandTotal.totalWrong > 0;

  useEffect(() => {
    if (!onSummaryChange) return;
    const sectionNets: Record<string, number> = {};
    for (const item of sectionSummaries) {
      sectionNets[item.section.id] = item.summary.totalNet;
    }
    onSummaryChange({
      exam: activeExam,
      yksField,
      sectionNets,
      totalNet: grandTotal.totalNet,
      hasInput: hasAnyInput,
    });
  }, [onSummaryChange, activeExam, yksField, sectionSummaries, grandTotal.totalNet, hasAnyInput]);

  const handleCountChange = (
    subjectId: string,
    field: 'correct' | 'wrong',
    rawValue: string,
    maxQuestions: number
  ) => {
    setCountsBySubject((prev) => {
      const current = prev[subjectId] || { correct: 0, wrong: 0 };
      const next = clampSubjectCounts(field, rawValue, current, maxQuestions);
      return {
        ...prev,
        [subjectId]: next,
      };
    });
  };

  const handleResetActiveExam = () => {
    const activeIds = new Set(sections.flatMap((sec) => sec.subjects.map((sub) => sub.id)));
    setCountsBySubject((prev) => {
      const next: Record<string, SubjectAnswerCount> = {};
      for (const [key, val] of Object.entries(prev)) {
        if (!activeIds.has(key)) {
          next[key] = val;
        }
      }
      return next;
    });
  };

  return (
    <section
      id="net-hesapla"
      className="py-16 sm:py-20 bg-[#F7F8FC] border-b border-slate-200 scroll-mt-24"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Başlık ve Sınav Seçim Çubuğu */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5B21B6]">
              <span>Ücretsiz Sınav Aracı</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-slate-600">Üyelik Gerektirmez</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-slate-600">ÖSYM / MEB Güncel Formül</span>
            </div>
            <h2
              className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#0F172A] tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              YKS · LGS · KPSS Net Hesaplama Aracı
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Doğru ve yanlış sayılarını gir, oturum ve branş bazlı netlerini anında hesapla.
              Girişler her dersin soru limitine göre otomatik doğrulanır.
            </p>
          </div>

          {/* 3 Üst Sınav Sekmesi */}
          <div
            role="tablist"
            aria-label="Sınav Türü Seçimi"
            className="inline-flex w-full sm:w-auto items-center gap-1 p-1.5 rounded-2xl bg-white border border-slate-200 shadow-xs"
          >
            {EXAM_TABS.map((exam) => {
              const isSelected = activeExam === exam;
              return (
                <button
                  key={exam}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveExam(exam)}
                  className={`flex-1 sm:flex-initial min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B21B6] ${
                    isSelected
                      ? 'bg-[#0F172A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-50'
                  }`}
                >
                  {NET_CALCULATOR_EXAM_META[exam].tabLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* YKS Alan Seçici ve Aktif Kural Satırı */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
          {activeExam === 'YKS' ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
                AYT Alan Seçimi:
              </span>
              <div
                role="tablist"
                aria-label="YKS AYT Alan Seçimi"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-slate-200"
              >
                {YKS_AYT_FIELD_OPTIONS.map((option) => {
                  const isFieldActive = yksField === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={isFieldActive}
                      onClick={() => setYksField(option.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B21B6] ${
                        isFieldActive
                          ? 'bg-[#5B21B6] text-white'
                          : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-50'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="text-xs sm:text-sm font-semibold text-slate-700">
              {activeExam === 'LGS'
                ? 'MEB LGS 2 Oturum · Toplam 90 Soru'
                : 'ÖSYM KPSS Genel Yetenek + Genel Kültür · Toplam 120 Soru'}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-[#0F172A]">{examMeta.ruleLabel}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono text-[11px] sm:text-xs text-[#5B21B6] font-semibold">
              {examMeta.formulaText}
            </span>
          </div>
        </div>

        {/* İki Kolonlu Hesaplama ve Canlı Özet Düzeni */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Sol Kolon: Ders Bazlı Giriş Kartları */}
          <div className="lg:col-span-8 space-y-6">
            {sectionSummaries.map(({ section, summary }) => (
              <div
                key={section.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                {/* Bölüm Başlığı */}
                <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#F8FAFC]/70">
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-[#0F172A]">
                      {section.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{section.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold text-slate-600 tabular-nums">
                    <span>{summary.totalCorrect} D</span>
                    <span aria-hidden="true" className="text-slate-300">
                      /
                    </span>
                    <span>{summary.totalWrong} Y</span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-extrabold text-[#5B21B6]">
                      {formatNetTr(summary.totalNet)} Net
                    </span>
                  </div>
                </div>

                {/* Masaüstü Kolon Başlıkları */}
                <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-6 py-2.5 text-[11px] font-bold text-slate-500 border-b border-slate-100 bg-white">
                  <div className="col-span-5">Ders / Test</div>
                  <div className="col-span-2 text-center">Doğru</div>
                  <div className="col-span-2 text-center">Yanlış</div>
                  <div className="col-span-1 text-center">Boş</div>
                  <div className="col-span-2 text-right">Net</div>
                </div>

                {/* Ders Satırları */}
                <div className="divide-y divide-slate-100">
                  {section.subjects.map((subject) => {
                    const rawCount = countsBySubject[subject.id] || { correct: 0, wrong: 0 };
                    const metrics = calculateSubjectMetrics(
                      rawCount,
                      subject.maxQuestions,
                      penaltyDivisor
                    );
                    const maxAllowedCorrect = Math.max(0, subject.maxQuestions - metrics.wrong);
                    const maxAllowedWrong = Math.max(0, subject.maxQuestions - metrics.correct);
                    const isAtCapacity = metrics.blank === 0;

                    return (
                      <div
                        key={subject.id}
                        className="px-4 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:items-center hover:bg-slate-50/70 transition-colors"
                      >
                        {/* Ders Adı ve Soru Limiti */}
                        <div className="sm:col-span-5 flex items-baseline justify-between sm:block gap-2">
                          <div className="text-sm font-bold text-[#0F172A] leading-snug">
                            {subject.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums whitespace-nowrap">
                            {subject.maxQuestions} Soru
                            {isAtCapacity && (
                              <span className="text-[#5B21B6] font-semibold"> · Tamamlandı</span>
                            )}
                          </div>
                        </div>

                        {/* Mobil & Masaüstü Giriş + Canlı Sonuçlar */}
                        <div className="grid grid-cols-4 sm:contents gap-2.5 items-end sm:items-center">
                          {/* Doğru */}
                          <div className="sm:col-span-2">
                            <label
                              htmlFor={`calc-correct-${subject.id}`}
                              className="block sm:hidden text-[11px] font-semibold text-slate-500 mb-1"
                            >
                              Doğru
                            </label>
                            <input
                              id={`calc-correct-${subject.id}`}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={maxAllowedCorrect}
                              step={1}
                              value={metrics.correct === 0 ? '' : metrics.correct}
                              placeholder="0"
                              aria-label={`${subject.name} Doğru Sayısı (en fazla ${maxAllowedCorrect})`}
                              onChange={(e) =>
                                handleCountChange(
                                  subject.id,
                                  'correct',
                                  e.target.value,
                                  subject.maxQuestions
                                )
                              }
                              className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-center text-sm font-bold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#5B21B6]/15 transition-colors"
                            />
                          </div>

                          {/* Yanlış */}
                          <div className="sm:col-span-2">
                            <label
                              htmlFor={`calc-wrong-${subject.id}`}
                              className="block sm:hidden text-[11px] font-semibold text-slate-500 mb-1"
                            >
                              Yanlış
                            </label>
                            <input
                              id={`calc-wrong-${subject.id}`}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={maxAllowedWrong}
                              step={1}
                              value={metrics.wrong === 0 ? '' : metrics.wrong}
                              placeholder="0"
                              aria-label={`${subject.name} Yanlış Sayısı (en fazla ${maxAllowedWrong})`}
                              onChange={(e) =>
                                handleCountChange(
                                  subject.id,
                                  'wrong',
                                  e.target.value,
                                  subject.maxQuestions
                                )
                              }
                              className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-center text-sm font-bold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#5B21B6]/15 transition-colors"
                            />
                          </div>

                          {/* Boş */}
                          <div className="sm:col-span-1 text-center">
                            <div className="sm:hidden text-[11px] font-semibold text-slate-500 mb-1">
                              Boş
                            </div>
                            <div className="min-h-[44px] sm:min-h-0 flex items-center justify-center text-sm font-semibold text-slate-500 tabular-nums">
                              {metrics.blank}
                            </div>
                          </div>

                          {/* Net */}
                          <div className="sm:col-span-2 text-right">
                            <div className="sm:hidden text-[11px] font-semibold text-slate-500 mb-1">
                              Net
                            </div>
                            <div
                              className={`min-h-[44px] sm:min-h-0 flex items-center justify-end text-sm sm:text-base font-extrabold tabular-nums ${
                                metrics.net > 0
                                  ? 'text-[#5B21B6]'
                                  : metrics.net < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              {formatNetTr(metrics.net)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Sağ Kolon: Canlı Özet Kartı + Dönüşüm CTA */}
          <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            {/* Canlı Özet Kartı */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#5B21B6]/10 text-[#5B21B6] flex items-center justify-center shrink-0">
                    <Calculator className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#0F172A] truncate">
                      Canlı Net Özeti
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {activeTrackPrefill.trackLabel} · {grandTotal.totalQuestions} Soru
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleResetActiveExam}
                  disabled={!hasAnyInput}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-[#0F172A] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B21B6]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Sıfırla</span>
                </button>
              </div>

              {/* Toplam Net Ana Gösterge */}
              <div className="rounded-xl bg-[#F7F8FC] border border-slate-200/80 p-4 text-center space-y-1">
                <div className="text-xs font-semibold text-slate-500">Toplam Net</div>
                <div
                  className={`text-4xl font-black tracking-tight tabular-nums ${
                    grandTotal.totalNet < 0 ? 'text-rose-600' : 'text-[#0F172A]'
                  }`}
                >
                  {formatNetTr(grandTotal.totalNet)}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {grandTotal.totalQuestions} soru üzerinden · {examMeta.ruleLabel}
                </div>
              </div>

              {/* Toplam Doğru / Yanlış / Boş */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="py-3 px-2 rounded-xl bg-[#F7F8FC] border border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500">Toplam Doğru</div>
                  <div className="text-lg font-extrabold text-emerald-700 tabular-nums mt-0.5">
                    {grandTotal.totalCorrect}
                  </div>
                </div>
                <div className="py-3 px-2 rounded-xl bg-[#F7F8FC] border border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500">Toplam Yanlış</div>
                  <div className="text-lg font-extrabold text-rose-600 tabular-nums mt-0.5">
                    {grandTotal.totalWrong}
                  </div>
                </div>
                <div className="py-3 px-2 rounded-xl bg-[#F7F8FC] border border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500">Toplam Boş</div>
                  <div className="text-lg font-extrabold text-slate-700 tabular-nums mt-0.5">
                    {grandTotal.totalBlank}
                  </div>
                </div>
              </div>

              {/* Oturum Kırılımı */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                {sectionSummaries.map(({ section, summary }) => (
                  <div
                    key={section.id}
                    className="flex items-center justify-between gap-3 text-xs sm:text-sm"
                  >
                    <span className="font-semibold text-slate-600 truncate">{section.title}</span>
                    <span className="font-extrabold text-[#0F172A] tabular-nums whitespace-nowrap shrink-0">
                      {formatNetTr(summary.totalNet)} Net
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Kurumsal Dönüşüm CTA Kartı */}
            <div className="rounded-2xl bg-[#0F172A] text-white p-5 sm:p-6 space-y-4 shadow-sm border border-slate-800">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#C4B5FD]">
                  {activeTrackPrefill.trackLabel} Gelişim Planı
                </div>
                <p className="text-sm sm:text-[15px] font-bold text-white leading-relaxed">
                  Bu netleri Türkiye Geneli kurumsal denemeler ve birebir akademik koçlukla
                  yükseltmeye hazır mısın?
                </p>
              </div>

              <button
                type="button"
                onClick={() => onOpenWizardWithTrack(activeTrackPrefill)}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white font-bold text-xs sm:text-sm transition-colors inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4B5FD]"
              >
                <span>Kişisel Koçluk &amp; Deneme Paketlerini İncele</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Kayıt sihirbazı seçtiğin{' '}
                <strong className="text-slate-200 font-semibold">
                  {activeTrackPrefill.trackLabel}
                </strong>{' '}
                sınav alanıyla hazır açılır.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
