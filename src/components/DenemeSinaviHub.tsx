import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Printer,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ADMIN_SCHOLARSHIP_STATUS_LABELS,
  buildExamWhatsAppEvaluationHref,
  CandidateAttemptMeta,
  CandidateQuestionItem,
  computeSessionEntryWindow,
  DEFAULT_ALLOW_EARLY_TEST_MODE,
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  DenemePortalTab,
  EXAM_PUBLICATION_STATUS_LABELS,
  ExamEntryTicket,
  ExamResultSummary,
  formatExamTrackLabel,
  ScholarshipExamRecord,
  ScholarshipExamSession,
  validateMandatoryParentPhone,
} from '../config/denemeSinaviConfig';
import {
  fetchPublicExamConfiguration,
  getPrivateExamResult,
  lookupScholarshipExamStatus,
  reserveExamSessionSeat,
  startScholarshipExamAttempt,
} from '../services/denemeSinaviService';
import { downloadDeneme360PdfReport } from '../services/examPdfReportService';
import { MahfazaLogoMark } from './common/MahfazaLogoMark';
import { TimedExamScreen } from './TimedExamScreen';

interface DenemeSinaviHubProps {
  initialTab?: DenemePortalTab;
  onBackToHome: () => void;
  onTabChangePath?: (tab: DenemePortalTab) => void;
}

const GRADE_OPTIONS_BY_TRACK: Record<DenemeExamTrack, string[]> = {
  LGS: ['8. Sınıf', '7. Sınıf'],
  YKS_TYT: ['12. Sınıf', '11. Sınıf', 'Mezun', '10. Sınıf'],
  KPSS: ['Lisans', 'Ön Lisans', 'Ortaöğretim'],
};

function formatDateTr(isoDate: string): string {
  if (!isoDate) return '—';
  try {
    return new Date(`${isoDate}T00:00:00`).toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      weekday: 'long',
    });
  } catch {
    return isoDate;
  }
}

export const DenemeSinaviHub: React.FC<DenemeSinaviHubProps> = ({
  initialTab = 'basvuru',
  onBackToHome,
  onTabChangePath,
}) => {
  const [activeTab, setActiveTab] = useState<DenemePortalTab>(initialTab);
  const [loadingExams, setLoadingExams] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [exams, setExams] = useState<ScholarshipExamRecord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Registration Form State
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [examTrack, setExamTrack] = useState<DenemeExamTrack>('YKS_TYT');
  const [fullName, setFullName] = useState('');
  const [gradeLevel, setGradeLevel] = useState('12. Sınıf');
  const [phone, setPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [city, setCity] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [kvkkAccepted, setKvkkAccepted] = useState(false);
  const [submittingReg, setSubmittingReg] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [entryTicket, setEntryTicket] = useState<ExamEntryTicket | null>(null);
  const [ticketQrUrl, setTicketQrUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Exam Entry State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [startingExam, setStartingExam] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [statusReadyBanner, setStatusReadyBanner] = useState<string | null>(null);
  const [lockedSessionInfo, setLockedSessionInfo] = useState<{
    examTitle: string;
    fullName?: string;
    examCode?: string;
    sessionDate: string;
    sessionTime: string;
    serverOffsetMs: number;
  } | null>(null);
  const [countdownNowMs, setCountdownNowMs] = useState<number>(() => Date.now());
  const [activeAttempt, setActiveAttempt] = useState<{
    attempt: CandidateAttemptMeta;
    accessPin: string;
    questions: CandidateQuestionItem[];
    savedAnswers: Record<
      string,
      { selected_option: 'A' | 'B' | 'C' | 'D' | 'E' | null; is_flagged: boolean }
    >;
  } | null>(null);

  // Result Lookup State
  const [resultIdentifier, setResultIdentifier] = useState('');
  const [resultPin, setResultPin] = useState('');
  const [loadingResult, setLoadingResult] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  const [examResult, setExamResult] = useState<ExamResultSummary | null>(null);
  const [showReviewTable, setShowReviewTable] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const switchTab = (next: DenemePortalTab) => {
    setActiveTab(next);
    onTabChangePath?.(next);
  };

  const loadConfig = useCallback(async () => {
    setLoadingExams(true);
    setLoadError(null);
    const res = await fetchPublicExamConfiguration();
    setSchemaReady(res.schemaReady);
    if (!res.ok) {
      setLoadError(res.error || 'Sınav takvimi yüklenemedi.');
      setExams([]);
    } else {
      setExams(res.exams);
      if (res.exams.length > 0) {
        const firstExam = res.exams[0];
        setSelectedExamId((prev) => prev || firstExam.id);
        const firstOpen =
          firstExam.sessions.find((s) => s.registration_open && s.remaining_seats > 0) ||
          firstExam.sessions[0];
        if (firstOpen) {
          setSelectedSessionId((prev) => prev || firstOpen.id);
        }
      }
    }
    setLoadingExams(false);
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    const validGrades = GRADE_OPTIONS_BY_TRACK[examTrack];
    if (!validGrades.includes(gradeLevel)) {
      setGradeLevel(validGrades[0]);
    }
  }, [examTrack, gradeLevel]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) || exams[0] || null,
    [exams, selectedExamId]
  );

  const selectedSession: ScholarshipExamSession | null = useMemo(() => {
    if (!selectedExam) return null;
    return (
      selectedExam.sessions.find((s) => s.id === selectedSessionId) ||
      selectedExam.sessions[0] ||
      null
    );
  }, [selectedExam, selectedSessionId]);

  useEffect(() => {
    if (!entryTicket) {
      setTicketQrUrl(null);
      return;
    }
    // Opaque QR code (NO PII / NO T.C. Kimlik)
    const opaquePayload = JSON.stringify({
      c: entryTicket.exam_code,
      t: entryTicket.exam_track,
      e: entryTicket.exam_id.slice(0, 8),
    });
    QRCode.toDataURL(opaquePayload, { width: 180, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => setTicketQrUrl(url))
      .catch(() => setTicketQrUrl(null));
  }, [entryTicket]);

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  useEffect(() => {
    if (!lockedSessionInfo) return;
    setCountdownNowMs(Date.now());
    const timer = window.setInterval(() => {
      setCountdownNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockedSessionInfo]);

  const lockedSessionWindow = useMemo(() => {
    if (!lockedSessionInfo) return null;
    return computeSessionEntryWindow({
      sessionDate: lockedSessionInfo.sessionDate,
      sessionTime: lockedSessionInfo.sessionTime,
      allowEarlyTestMode: false,
      nowMs: countdownNowMs + lockedSessionInfo.serverOffsetMs,
    });
  }, [countdownNowMs, lockedSessionInfo]);

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (!selectedExam || !selectedSession) {
      setRegError('Lütfen aktif bir sınav ve seans seçiniz.');
      return;
    }

    const parentPhoneCheck = validateMandatoryParentPhone(parentPhone);
    if (!parentPhoneCheck.valid) {
      setRegError(parentPhoneCheck.error || 'Veli Cep Telefonu (Anne / Baba) zorunludur.');
      return;
    }

    if (!kvkkAccepted) {
      setRegError('Devam etmek için KVKK aydınlatma onay kutusunu işaretlemelisiniz.');
      return;
    }

    setSubmittingReg(true);
    const res = await reserveExamSessionSeat({
      examId: selectedExam.id,
      sessionId: selectedSession.id,
      fullName,
      phone,
      parentPhone: parentPhoneCheck.normalized,
      examTrack,
      gradeLevel,
      schoolName,
      city,
      deliveryMode: 'ONLINE',
    });
    setSubmittingReg(false);

    if (!res.ok || !res.ticket) {
      setRegError(res.error || 'Başvurunuz tamamlanamadı.');
      return;
    }

    setEntryTicket({
      ...res.ticket,
      parent_phone: res.ticket.parent_phone || parentPhoneCheck.normalized,
    });
    setLoginIdentifier(res.ticket.exam_code);
    setLoginPin(res.ticket.access_pin);
    setResultIdentifier(res.ticket.exam_code);
    setResultPin(res.ticket.access_pin);
    void loadConfig();
  };

  const handleCheckSessionStatus = async () => {
    setStartError(null);
    setStatusReadyBanner(null);
    setLockedSessionInfo(null);
    if (!loginIdentifier.trim() || !loginPin.trim()) {
      setStartError('Lütfen Sınav Kodu/Telefon ve 6 haneli Erişim PIN bilgilerinizi giriniz.');
      return;
    }

    setCheckingStatus(true);
    const statusRes = await lookupScholarshipExamStatus(loginIdentifier, loginPin);
    setCheckingStatus(false);

    if (!statusRes.ok || !statusRes.registration) {
      setStartError(statusRes.error || 'Kayıt doğrulanamadı. Sınav kodunuzu ve PIN bilginizi kontrol ediniz.');
      return;
    }

    if (statusRes.has_result) {
      setResultIdentifier(String(statusRes.registration.exam_code || loginIdentifier));
      setResultPin(loginPin);
      setStartError(
        'Bu sınav oturumu zaten tamamlandı. Sonuç Sorgula sekmesinden 360° raporunuzu görüntüleyebilirsiniz.'
      );
      return;
    }

    const reg = statusRes.registration;
    const sessionDate = String(reg.session_date || '');
    const sessionTime = String(reg.session_time || '');
    const allowEarly = Boolean(reg.allow_early_test_mode ?? DEFAULT_ALLOW_EARLY_TEST_MODE);
    const entryWindow = computeSessionEntryWindow({
      sessionDate,
      sessionTime,
      allowEarlyTestMode: allowEarly,
    });

    if (entryWindow.isLocked) {
      setLockedSessionInfo({
        examTitle: String(reg.exam_title || 'Mahfaza Deneme Sınavı'),
        fullName: reg.full_name ? String(reg.full_name) : undefined,
        examCode: reg.exam_code ? String(reg.exam_code) : undefined,
        sessionDate,
        sessionTime,
        serverOffsetMs: 0,
      });
      return;
    }

    setStatusReadyBanner(
      `${String(reg.full_name || 'Aday')} için oturum girişi açık (${formatDateTr(sessionDate)} · ${sessionTime}). "Sınavı Başlat / Devam Et" butonuna tıklayabilirsiniz.`
    );
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setStartError(null);
    setStatusReadyBanner(null);
    setLockedSessionInfo(null);

    if (!loginIdentifier.trim() || !loginPin.trim()) {
      setStartError('Lütfen Sınav Kodu/Telefon ve 6 haneli Erişim PIN bilgilerinizi giriniz.');
      return;
    }

    setStartingExam(true);

    // Pre-check candidate status so session lock countdown works cleanly across all deployments
    const statusRes = await lookupScholarshipExamStatus(loginIdentifier, loginPin);
    if (statusRes.ok && statusRes.registration) {
      if (statusRes.has_result) {
        setStartingExam(false);
        setResultIdentifier(String(statusRes.registration.exam_code || loginIdentifier));
        setResultPin(loginPin);
        setStartError(
          'Bu sınav zaten tamamlandı. Sonuç sekmesinden raporunuzu görüntüleyebilirsiniz.'
        );
        return;
      }
      const reg = statusRes.registration;
      const sessionDate = String(reg.session_date || '');
      const sessionTime = String(reg.session_time || '');
      const allowEarly = Boolean(reg.allow_early_test_mode ?? DEFAULT_ALLOW_EARLY_TEST_MODE);
      const entryWindow = computeSessionEntryWindow({
        sessionDate,
        sessionTime,
        allowEarlyTestMode: allowEarly,
      });
      if (entryWindow.isLocked) {
        setStartingExam(false);
        setLockedSessionInfo({
          examTitle: String(reg.exam_title || 'Mahfaza Deneme Sınavı'),
          fullName: reg.full_name ? String(reg.full_name) : undefined,
          examCode: reg.exam_code ? String(reg.exam_code) : undefined,
          sessionDate,
          sessionTime,
          serverOffsetMs: 0,
        });
        return;
      }
    }

    const res = await startScholarshipExamAttempt(loginIdentifier, loginPin);
    setStartingExam(false);

    if (!res.ok || !res.attempt) {
      if (res.session_locked && res.session_date && res.session_time) {
        const parsedServerNow = res.server_now ? Date.parse(res.server_now) : NaN;
        const serverOffsetMs = Number.isFinite(parsedServerNow) ? parsedServerNow - Date.now() : 0;
        setLockedSessionInfo({
          examTitle: res.exam_title || 'Mahfaza Deneme Sınavı',
          fullName: res.full_name,
          examCode: res.exam_code || loginIdentifier,
          sessionDate: res.session_date,
          sessionTime: res.session_time,
          serverOffsetMs,
        });
        return;
      }
      if (res.already_submitted) {
        setResultIdentifier(res.exam_code || loginIdentifier);
        setResultPin(loginPin);
        setStartError(res.error || 'Bu sınav zaten tamamlandı. Sonuç sekmesinden raporunuzu görüntüleyebilirsiniz.');
      } else {
        setStartError(res.error || 'Sınav başlatılamadı.');
      }
      return;
    }

    setActiveAttempt({
      attempt: res.attempt,
      accessPin: loginPin.trim(),
      questions: res.questions || [],
      savedAnswers: res.saved_answers || {},
    });
  };

  const handleLookupResult = async (e: React.FormEvent) => {
    e.preventDefault();
    setResultError(null);
    if (!resultIdentifier.trim() || !resultPin.trim()) {
      setResultError('Lütfen Sınav Kodu/Telefon ve Erişim PIN bilgilerinizi giriniz.');
      return;
    }

    setLoadingResult(true);
    const res = await getPrivateExamResult(resultIdentifier, resultPin);
    setLoadingResult(false);

    if (!res.ok || !res.result) {
      setResultError(res.error || 'Sonuç bulunamadı.');
      setExamResult(null);
      return;
    }
    setExamResult(res.result);
  };

  // Full-screen Timed Online Exam Workspace
  if (activeAttempt) {
    return (
      <TimedExamScreen
        attempt={activeAttempt.attempt}
        accessPin={activeAttempt.accessPin}
        questions={activeAttempt.questions}
        initialSavedAnswers={activeAttempt.savedAnswers}
        onSubmitted={(result) => {
          setActiveAttempt(null);
          setExamResult(result);
          setResultIdentifier(result.exam_code);
          setResultPin(activeAttempt.accessPin);
          switchTab('sonuc');
        }}
        onExit={() => setActiveAttempt(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Top Portal Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToHome}
              className="flex items-center gap-2.5 text-left group"
            >
              <MahfazaLogoMark className="w-9 h-9 shrink-0" />
              <div className="leading-tight">
                <div className="text-base font-black tracking-tight text-slate-900">
                  MAHFAZA<span className="text-emerald-600">.CO</span>
                </div>
                <div className="text-[11px] font-semibold text-teal-700">
                  Deneme Sınavı Merkezi
                </div>
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={onBackToHome}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 flex items-center gap-1.5 transition shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Ana Sayfaya Dön</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-7">
        {/* Compact Portal Title & Mode Tabs */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-sm space-y-5 print:hidden">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                LGS · YKS-TYT · KPSS — Online & Optik Destekli Değerlendirme
              </p>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
                Mahfaza Deneme Sınavı Portalı
              </h1>
              <p className="text-sm text-slate-600 max-w-2xl">
                Açık sınav oturumlarına anında kontenjan ayırtın, sınav kodunuzla süreli online
                sınava girin ve branş + kazanım kırılımlı 360° PDF analiz raporunuzu indirin.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadConfig()}
              className="self-start md:self-auto px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingExams ? 'animate-spin' : ''}`} />
              <span>Kontenjanları Yenile</span>
            </button>
          </div>

          {/* 3 Direct Portal Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => switchTab('basvuru')}
              className={`px-4 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition ${
                activeTab === 'basvuru'
                  ? 'bg-teal-700 border-teal-700 text-white shadow-sm'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Sınavlar & Başvuru</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('sinava-gir')}
              className={`px-4 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition ${
                activeTab === 'sinava-gir'
                  ? 'bg-teal-700 border-teal-700 text-white shadow-sm'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              <span>Sınava Gir</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('sonuc')}
              className={`px-4 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition ${
                activeTab === 'sonuc'
                  ? 'bg-teal-700 border-teal-700 text-white shadow-sm'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Sonuç Sorgula & 360° PDF</span>
            </button>
          </div>
        </section>

        {/* Schema Setup Notice (Graceful Degradation) */}
        {!schemaReady && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm text-amber-900">
              <div className="font-bold">Deneme Sınavı Altyapısı Kurulum Bekliyor</div>
              <p>
                {loadError ||
                  'Yönetici henüz Supabase veritabanı kurulumunu tamamlamadı. Kurulum tamamlandığında açık sınav oturumları burada otomatik görünecektir.'}
              </p>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1: SINAVLAR & BAŞVURU                                         */}
        {/* ================================================================= */}
        {activeTab === 'basvuru' && (
          <div className="space-y-6">
            {/* Printable Entry Ticket View after successful registration */}
            {entryTicket ? (
              <section className="bg-white border-2 border-teal-600 rounded-2xl p-6 sm:p-8 shadow-md space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                  <div className="flex items-center gap-3">
                    <MahfazaLogoMark className="w-12 h-12" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Başvurunuz Onaylandı · Kontenjanınız Ayrıldı
                      </div>
                      <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                        Sınav Giriş Belgesi
                      </h2>
                      <p className="text-xs text-slate-500">{entryTicket.exam_title}</p>
                    </div>
                  </div>
                  {ticketQrUrl && (
                    <div className="p-2 bg-white border border-slate-200 rounded-xl text-center">
                      <img src={ticketQrUrl} alt="Sınav QR Kodu" className="w-24 h-24" />
                      <div className="text-[10px] font-mono text-slate-500 mt-1">
                        {entryTicket.exam_code}
                      </div>
                    </div>
                  )}
                </div>

                {/* Critical Credentials Box */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-teal-700">
                        Sınav Kodunuz
                      </div>
                      <div className="text-xl font-black font-mono text-slate-900 tracking-wider">
                        {entryTicket.exam_code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyText('code', entryTicket.exam_code)}
                      className="px-3 py-2 rounded-lg bg-white border border-teal-200 text-xs font-bold text-teal-800 hover:bg-teal-100 flex items-center gap-1 print:hidden"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedKey === 'code' ? 'Kopyalandı' : 'Kopyala'}</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-amber-800">
                        6 Haneli Erişim PIN (Yalnızca Şimdi Gösterilir)
                      </div>
                      <div className="text-xl font-black font-mono text-slate-900 tracking-widest">
                        {entryTicket.access_pin}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyText('pin', entryTicket.access_pin)}
                      className="px-3 py-2 rounded-lg bg-white border border-amber-200 text-xs font-bold text-amber-900 hover:bg-amber-100 flex items-center gap-1 print:hidden"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedKey === 'pin' ? 'Kopyalandı' : 'Kopyala'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">Aday Ad Soyad</div>
                    <div className="font-bold text-slate-900 mt-0.5">{entryTicket.full_name}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Veli Telefonu (Anne / Baba)
                    </div>
                    <div className="font-bold font-mono text-slate-900 mt-0.5">
                      {entryTicket.parent_phone || parentPhone || '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">Sınav Türü</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {formatExamTrackLabel(entryTicket.exam_track)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">Oturum Tarihi</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {formatDateTr(entryTicket.session_date)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 col-span-2 sm:col-span-1">
                    <div className="text-[11px] font-semibold text-slate-500">Saat & Şehir</div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {entryTicket.session_time} · {entryTicket.city}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                  <div className="font-bold text-slate-800">Önemli Sınav Talimatları:</div>
                  <p>
                    • Sınav Kodunuzu ve 6 haneli Erişim PIN kodunuzu mutlaka ekran görüntüsü alarak
                    veya yazdırarak saklayınız. Güvenlik gereği PIN kodunuz sistemde şifreli tutulur.
                  </p>
                  <p>
                    • Sınav saatinizden 15 dakika önce <strong>Sınava Gir</strong> sekmesinden
                    oturumunuzu başlatabilirsiniz.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 print:hidden">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-slate-800 inline-flex items-center gap-2"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Belgeyi Yazdır / PDF Kaydet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryTicket(null)}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Yeni Başvuru Yap
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('sinava-gir')}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm"
                  >
                    <span>Sınava Gir Ekranına Geç</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </section>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Live Exams, Sessions & Track Specs */}
                <div className="lg:col-span-5 space-y-5">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-base font-extrabold text-slate-900">
                      Aktif Sınavlar & Seans Kontenjanları
                    </h2>

                    {loadingExams ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sınav takvimi yükleniyor...</span>
                      </div>
                    ) : exams.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
                        Şu anda başvuruya açık bir deneme sınavı bulunmamaktadır. Yeni sınav takvimi
                        yayımlandığında burada listelenecektir.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {exams.map((exam) => {
                          const isSelected = selectedExam?.id === exam.id;
                          return (
                            <div
                              key={exam.id}
                              onClick={() => {
                                setSelectedExamId(exam.id);
                                const firstSess =
                                  exam.sessions.find(
                                    (s) => s.registration_open && s.remaining_seats > 0
                                  ) || exam.sessions[0];
                                if (firstSess) setSelectedSessionId(firstSess.id);
                              }}
                              className={`p-4 rounded-xl border-2 cursor-pointer transition space-y-3 ${
                                isSelected
                                  ? 'border-teal-600 bg-teal-50/40'
                                  : 'border-slate-200 hover:border-slate-300 bg-white'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="font-bold text-sm text-slate-900">{exam.title}</h3>
                                  {exam.description && (
                                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                                      {exam.description}
                                    </p>
                                  )}
                                </div>
                                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold shrink-0">
                                  {EXAM_PUBLICATION_STATUS_LABELS[exam.publication_status] ||
                                    exam.publication_status}
                                </span>
                              </div>

                              {/* Sessions list */}
                              <div className="space-y-2">
                                {exam.sessions.map((sess) => {
                                  const sessSelected = selectedSession?.id === sess.id;
                                  const isFull = sess.remaining_seats <= 0 || !sess.registration_open;
                                  const pct = Math.min(
                                    100,
                                    Math.round((sess.reserved_count / Math.max(1, sess.total_capacity)) * 100)
                                  );
                                  return (
                                    <button
                                      key={sess.id}
                                      type="button"
                                      disabled={isFull}
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        setSelectedExamId(exam.id);
                                        setSelectedSessionId(sess.id);
                                      }}
                                      className={`w-full text-left p-3 rounded-lg border transition ${
                                        sessSelected
                                          ? 'border-teal-600 bg-white ring-1 ring-teal-500'
                                          : 'border-slate-200 bg-slate-50 hover:bg-white'
                                      } ${isFull ? 'opacity-60 cursor-not-allowed' : ''}`}
                                    >
                                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
                                        <span className="flex items-center gap-1.5">
                                          <Clock className="w-3.5 h-3.5 text-teal-700" />
                                          {formatDateTr(sess.session_date)} · {sess.session_time}
                                        </span>
                                        <span
                                          className={
                                            isFull ? 'text-rose-600' : 'text-emerald-700'
                                          }
                                        >
                                          {isFull
                                            ? 'Kontenjan Dolu'
                                            : `${sess.remaining_seats} Kalan`}
                                        </span>
                                      </div>
                                      <div className="mt-2 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            pct >= 90 ? 'bg-rose-500' : 'bg-teal-600'
                                          }`}
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                                        <span>
                                          <Users className="w-3 h-3 inline mr-1" />
                                          {sess.reserved_count} / {sess.total_capacity} kontenjan
                                        </span>
                                        <span>{sess.available_tracks.join(' · ')}</span>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Exam Track Rules Summary */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Sınav Alanları & Değerlendirme Kuralları
                    </h3>
                    <div className="space-y-2.5">
                      {(['LGS', 'YKS_TYT', 'KPSS'] as DenemeExamTrack[]).map((tr) => {
                        const cfg = DEFAULT_EXAM_TRACK_CONFIGS[tr];
                        return (
                          <div
                            key={tr}
                            className={`p-3 rounded-xl border text-xs ${
                              examTrack === tr
                                ? 'border-teal-600 bg-teal-50/50'
                                : 'border-slate-200 bg-slate-50/70'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-slate-900">
                              <span>{cfg.label}</span>
                              <span className="text-teal-700">
                                {cfg.questionCount} Soru · {cfg.durationMinutes} Dk
                              </span>
                            </div>
                            <div className="text-slate-600 mt-1">
                              {cfg.subjects.map((s) => `${s.name} (${s.count})`).join(' · ')} —{' '}
                              <strong>
                                {cfg.wrongPenaltyDivisor} Yanlış = 1 Doğru
                              </strong>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right: KVKK-Safe Registration Form */}
                <form
                  onSubmit={handleSubmitRegistration}
                  className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-sm space-y-5"
                >
                  <div className="border-b border-slate-100 pb-4">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Ücretsiz Sınav Kaydı & Kontenjan Ayırtma
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Başvuru tamamlandığında Sınav Giriş Belgeniz, Sınav Kodunuz ve 6 haneli
                      Erişim PIN kodunuz anında oluşturulur. T.C. Kimlik numarası istenmez.
                    </p>
                  </div>

                  {regError && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{regError}</span>
                    </div>
                  )}

                  {/* Track Selector */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Sınav Türü Seçiniz *
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['LGS', 'YKS_TYT', 'KPSS'] as DenemeExamTrack[]).map((tr) => (
                        <button
                          key={tr}
                          type="button"
                          onClick={() => setExamTrack(tr)}
                          className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold transition ${
                            examTrack === tr
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {DEFAULT_EXAM_TRACK_CONFIGS[tr].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Aday Ad Soyad *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Örn: Zeynep Kaya"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Sınıf / Düzey *
                      </label>
                      <select
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                      >
                        {GRADE_OPTIONS_BY_TRACK[examTrack].map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Aday Cep Telefonu *
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="05XX XXX XX XX"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Veli Cep Telefonu (Anne / Baba) *
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={10}
                        value={parentPhone}
                        onChange={(e) => setParentPhone(e.target.value)}
                        placeholder="05XX XXX XX XX"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                        Sınav hatırlatması ve 360° sonuç bilgilendirmesi için Anne veya Baba cep
                        telefonu zorunludur.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Şehir *
                      </label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          required
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Örn: İstanbul"
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Okul Adı (Opsiyonel)
                      </label>
                      <input
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="Okulunuzun adı"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  </div>

                  {/* KVKK Consent */}
                  <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={kvkkAccepted}
                      onChange={(e) => setKvkkAccepted(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <span className="text-xs text-slate-600 leading-relaxed">
                      KVKK Aydınlatma Metni kapsamında sınav kaydımın oluşturulmasını, 360° sınav
                      analiz raporumun hazırlanmasını ve ücretsiz akademik değerlendirme için
                      iletişime geçilmesini onaylıyorum.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submittingReg || !selectedSession || selectedSession.remaining_seats <= 0}
                    className="w-full py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {submittingReg ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Kontenjan Ayrılıyor...</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCheck className="w-4 h-4" />
                        <span>Başvuruyu Tamamla & Sınav Giriş Belgesi Oluştur</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: SINAVA GİR                                                 */}
        {/* ================================================================= */}
        {activeTab === 'sinava-gir' && (
          <section className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700">
                <ShieldCheck className="w-4 h-4" />
                <span>Güvenli Süreli Online Sınav Girişi</span>
              </div>
              <h2 className="text-xl font-black text-slate-900">Sınav Oturumunu Başlat</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Başvuru sonrası oluşturulan <strong>Sınav Kodunuz</strong> (veya kayıtlı telefon
                numaranız) ile <strong>6 haneli Erişim PIN</strong> kodunuzu giriniz. Sayfa
                yenilense bile kalan süreniz ve işaretli yanıtlarınız korunur.
              </p>
            </div>

            {lockedSessionInfo && lockedSessionWindow && (
              <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm sm:text-base font-black text-amber-950">
                      Sınav Oturumunuz Henüz Başlamadı
                    </h3>
                    <p className="text-xs text-amber-900 leading-relaxed">
                      {lockedSessionInfo.fullName ? (
                        <>
                          <strong>{lockedSessionInfo.fullName}</strong> ({lockedSessionInfo.examTitle})
                          için kayıtlı sınav oturumu{' '}
                        </>
                      ) : (
                        <>Kayıtlı sınav oturumunuz </>
                      )}
                      <strong>
                        {formatDateTr(lockedSessionInfo.sessionDate)} · {lockedSessionInfo.sessionTime}
                      </strong>{' '}
                      tarihindedir. Oturum girişi sınav saatinden{' '}
                      <strong>15 dakika önce ({lockedSessionWindow.opensAtTimeLabel})</strong>{' '}
                      otomatik olarak açılır.
                    </p>
                  </div>
                </div>

                {lockedSessionWindow.isLocked ? (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      Oturum Girişinin Açılmasına Kalan Süre
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[
                        { label: 'Gün', value: lockedSessionWindow.days },
                        { label: 'Saat', value: lockedSessionWindow.hours },
                        { label: 'Dakika', value: lockedSessionWindow.minutes },
                        { label: 'Saniye', value: lockedSessionWindow.seconds },
                      ].map((unit) => (
                        <div
                          key={unit.label}
                          className="py-2.5 px-2 rounded-xl bg-white border border-amber-200 shadow-xs"
                        >
                          <div className="text-lg sm:text-xl font-black font-mono text-slate-900 leading-none">
                            {String(unit.value).padStart(2, '0')}
                          </div>
                          <div className="text-[10px] font-bold uppercase text-amber-800 mt-1">
                            {unit.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-emerald-100 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Oturum giriş penceresi açıldı! Şimdi "Sınavı Başlat / Devam Et" butonuna
                      tıklayabilirsiniz.
                    </span>
                  </div>
                )}
              </div>
            )}

            {statusReadyBanner && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{statusReadyBanner}</span>
              </div>
            )}

            {startError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 space-y-2">
                <div>{startError}</div>
                {startError.toLowerCase().includes('sonuç') && (
                  <button
                    type="button"
                    onClick={() => switchTab('sonuc')}
                    className="underline font-bold text-teal-800"
                  >
                    Sonuç Sorgula Sekmesine Git →
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleStartExam} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Sınav Kodu veya Kayıtlı Telefon *
                </label>
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => {
                    setLoginIdentifier(e.target.value);
                    setLockedSessionInfo(null);
                    setStatusReadyBanner(null);
                  }}
                  placeholder="Örn: MHF-A1B2-C3D4 veya 05XXXXXXXXX"
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  6 Haneli Erişim PIN *
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={12}
                  value={loginPin}
                  onChange={(e) => {
                    setLoginPin(e.target.value);
                    setLockedSessionInfo(null);
                    setStatusReadyBanner(null);
                  }}
                  placeholder="••••••"
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="space-y-2.5">
                <button
                  type="submit"
                  disabled={startingExam || checkingStatus}
                  className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  {startingExam ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sınav Oturumu Kontrol Ediliyor...</span>
                    </>
                  ) : (
                    <>
                      <span>Sınavı Başlat / Devam Et</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={checkingStatus || startingExam}
                  onClick={() => void handleCheckSessionStatus()}
                  className="w-full py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  {checkingStatus ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Oturum Durumu Sorgulanıyor...</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-teal-700" />
                      <span>Oturum Saati & Geri Sayım Durumunu Kontrol Et</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 3: SONUÇ SORGULA & 360° PDF RAPOR                             */}
        {/* ================================================================= */}
        {activeTab === 'sonuc' && (
          <div className="space-y-6">
            {!examResult ? (
              <section className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
                <div className="space-y-1">
                  <h2 className="text-xl font-black text-slate-900">
                    Kişisel Sınav Sonucu & 360° PDF Rapor
                  </h2>
                  <p className="text-xs text-slate-600">
                    Sonuçlar gizlilik gereği yalnızca Sınav Kodunuz ve 6 haneli Erişim PIN kodunuz
                    doğrulandığında görüntülenir.
                  </p>
                </div>

                {resultError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                    {resultError}
                  </div>
                )}

                <form onSubmit={handleLookupResult} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Sınav Kodu veya Kayıtlı Telefon *
                    </label>
                    <input
                      type="text"
                      required
                      value={resultIdentifier}
                      onChange={(e) => setResultIdentifier(e.target.value)}
                      placeholder="MHF-XXXX-XXXX veya 05XXXXXXXXX"
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      6 Haneli Erişim PIN *
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      value={resultPin}
                      onChange={(e) => setResultPin(e.target.value)}
                      placeholder="••••••"
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loadingResult}
                    className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
                  >
                    {loadingResult ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Rapor Yükleniyor...</span>
                      </>
                    ) : (
                      <span>Sonucumu Görüntüle</span>
                    )}
                  </button>
                </form>
              </section>
            ) : (
              <section className="space-y-6">
                {/* Result Hero Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                    <div>
                      <div className="text-xs font-bold text-teal-700 uppercase tracking-wider">
                        {examResult.exam_title} ·{' '}
                        {examResult.source === 'OMR' ? 'Optik Form (OMR)' : 'Online Sınav'}
                      </div>
                      <h2 className="text-2xl font-black text-slate-900 mt-1">
                        {examResult.full_name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatExamTrackLabel(examResult.exam_track)} · {examResult.grade_level} ·{' '}
                        {examResult.city} · Kod:{' '}
                        <span className="font-mono font-semibold text-teal-700">
                          {examResult.exam_code}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => downloadDeneme360PdfReport(examResult)}
                        className="px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm"
                      >
                        <Download className="w-4 h-4" />
                        <span>360° PDF Analiz Raporu İndir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExamResult(null)}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Farklı Sonuç Sorgula
                      </button>
                    </div>
                  </div>

                  {/* Primary Score Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-xs font-bold text-emerald-700">TOPLAM NET</div>
                      <div className="text-3xl font-black text-emerald-900 mt-1">
                        {Number(examResult.total_net).toFixed(2)}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs font-bold text-slate-500">DOĞRU</div>
                      <div className="text-3xl font-black text-emerald-700 mt-1">
                        {examResult.correct_count}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs font-bold text-slate-500">YANLIŞ</div>
                      <div className="text-3xl font-black text-rose-600 mt-1">
                        {examResult.incorrect_count}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xs font-bold text-slate-500">BOŞ</div>
                      <div className="text-3xl font-black text-slate-700 mt-1">
                        {examResult.blank_count}
                      </div>
                    </div>
                  </div>

                  {/* Preliminary Scholarship Tier + Admin Approval Notice */}
                  <div className="p-4 sm:p-5 rounded-xl bg-teal-50/70 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <Award className="w-6 h-6 text-teal-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-bold uppercase text-teal-700">
                          Ön Değerlendirme Burs Aday Kademesi
                        </div>
                        <div className="text-lg font-black text-slate-900">
                          {examResult.scholarship_candidate_tier}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Durum:{' '}
                          <strong>
                            {ADMIN_SCHOLARSHIP_STATUS_LABELS[examResult.administrative_status] ||
                              'İnceleme Bekliyor'}
                          </strong>
                          . Bu sonuç netinize göre otomatik hesaplanan ön aday kademesidir; kesin
                          burs hakkı Mahfaza Akademik Kurul onayı ile geçerlilik kazanır.
                        </p>
                      </div>
                    </div>

                    <a
                      href={buildExamWhatsAppEvaluationHref({
                        whatsappNumber: examResult.whatsapp_number,
                        fullName: examResult.full_name,
                        examTrack: examResult.exam_track,
                        totalNet: Number(examResult.total_net),
                        scholarshipTier: examResult.scholarship_candidate_tier,
                        examCode: examResult.exam_code,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold text-center shrink-0 shadow-sm"
                    >
                      WhatsApp'tan 15 Dk Ücretsiz Değerlendirme Randevusu Al
                    </a>
                  </div>
                </div>

                {/* Branch Performance Bars */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Branş Bazlı Net Dağılımı
                  </h3>
                  <div className="space-y-3.5">
                    {(examResult.branch_results || []).map((b) => {
                      const pct = Math.max(
                        0,
                        Math.min(100, Math.round((Number(b.net) / Math.max(1, b.total_questions)) * 100))
                      );
                      return (
                        <div key={b.subject} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs sm:text-sm">
                            <span className="font-bold text-slate-900">{b.subject}</span>
                            <span className="text-slate-600">
                              <strong className="text-emerald-700">{b.correct_count}D</strong> ·{' '}
                              <strong className="text-rose-600">{b.incorrect_count}Y</strong> ·{' '}
                              <span>{b.blank_count}B</span> ·{' '}
                              <strong className="text-teal-800">{Number(b.net).toFixed(2)} Net</strong>
                            </span>
                          </div>
                          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-600 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Topic Strengths & Priority Areas */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
                    <h3 className="text-sm font-extrabold text-emerald-800 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Güçlü Kazanımlar (%70+)</span>
                    </h3>
                    <div className="space-y-2">
                      {(examResult.topic_results || [])
                        .filter((t) => t.accuracy_pct >= 70)
                        .sort((a, b) => b.accuracy_pct - a.accuracy_pct)
                        .slice(0, 6)
                        .map((t) => (
                          <div
                            key={`${t.subject}-${t.topic}`}
                            className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center justify-between text-xs"
                          >
                            <span className="font-semibold text-slate-800">
                              {t.subject} · {t.topic}
                            </span>
                            <span className="font-bold text-emerald-700">%{t.accuracy_pct}</span>
                          </div>
                        ))}
                      {(examResult.topic_results || []).filter((t) => t.accuracy_pct >= 70).length ===
                        0 && (
                        <p className="text-xs text-slate-500">
                          Bu sınavda %70 üzeri güçlü konu henüz oluşmadı.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
                    <h3 className="text-sm font-extrabold text-amber-800 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      <span>Öncelikli Gelişim Konuları</span>
                    </h3>
                    <div className="space-y-2">
                      {(examResult.topic_results || [])
                        .filter((t) => t.accuracy_pct < 70)
                        .sort((a, b) => a.accuracy_pct - b.accuracy_pct)
                        .slice(0, 6)
                        .map((t) => (
                          <div
                            key={`${t.subject}-${t.topic}`}
                            className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center justify-between text-xs"
                          >
                            <span className="font-semibold text-slate-800">
                              {t.subject} · {t.topic}
                            </span>
                            <span className="font-bold text-amber-800">
                              %{t.accuracy_pct} ({t.incorrect_count}Y / {t.blank_count}B)
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>

                {/* Post-Submission Answer Review Table */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        Soru Bazlı Cevap Anahtarı & İnceleme
                      </h3>
                      <p className="text-xs text-slate-500">
                        Doğru cevaplar yalnızca sınav teslim edildikten sonra gösterilir.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowReviewTable((v) => !v)}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      {showReviewTable ? 'Tabloyu Gizle' : 'Tüm Soruları Göster'}
                    </button>
                  </div>

                  {showReviewTable && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 uppercase">
                            <th className="py-2 pr-3">No</th>
                            <th className="py-2 pr-3">Branş / Konu</th>
                            <th className="py-2 px-2 text-center">Yanıtınız</th>
                            <th className="py-2 px-2 text-center">Doğru</th>
                            <th className="py-2 px-2 text-center">Durum</th>
                            <th className="py-2 pl-3">Açıklama</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(examResult.question_review || []).map((row) => (
                            <tr key={row.question_id} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-3 font-bold">{row.question_order}</td>
                              <td className="py-2.5 pr-3">
                                <span className="font-semibold text-slate-800">{row.subject}</span>
                                {row.topic && (
                                  <span className="text-slate-500"> · {row.topic}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold">
                                {row.selected_option || '—'}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-teal-700">
                                {row.correct_option}
                              </td>
                              <td className="py-2.5 px-2 text-center font-bold">
                                <span
                                  className={
                                    row.outcome === 'CORRECT'
                                      ? 'text-emerald-700'
                                      : row.outcome === 'INCORRECT'
                                      ? 'text-rose-600'
                                      : 'text-slate-500'
                                  }
                                >
                                  {row.outcome === 'CORRECT'
                                    ? 'Doğru'
                                    : row.outcome === 'INCORRECT'
                                    ? 'Yanlış'
                                    : 'Boş'}
                                </span>
                              </td>
                              <td className="py-2.5 pl-3 text-slate-600 max-w-xs">
                                {row.explanation || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
