import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Plus,
  Clock,
  Filter,
  BookOpen,
  Calendar,
  Award,
  Upload,
  X,
  AlertTriangle,
  Database,
  CheckCircle2,
  Eye,
  Trash2,
  Calculator,
  Atom,
  FlaskConical,
  Leaf,
  Landmark,
  Globe,
  Brain,
  Compass,
  Languages,
  Sparkles,
  BarChart3,
  TrendingUp,
  Image as ImageIcon,
  FileText,
  FileCheck2,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { StudentProfile, StudyLog, StudyProof, XpEconomyConfig } from '../../types';
import {
  getExamProfileSummaryLabel,
  getStudySubjectsForProfile,
  StudySubjectIconKey,
} from '../../config/exams';
import { getXpRuleByEventKey } from '../../config/leagueAndXpConfig';
import { uploadImageToSupabaseBucket } from '../../services/supabaseCapabilities';
import {
  compressImageForUpload,
  replaceExtensionForMime,
} from '../../services/imageCompression';
import { SafeDeleteResult } from '../../services/supabasePersistence';

interface CalismaKaydiViewProps {
  student: StudentProfile;
  studyLogs: StudyLog[];
  proofs?: StudyProof[];
  xpEconomyConfig?: XpEconomyConfig;
  schemaAvailable?: boolean;
  initialSection?: 'logs' | 'proofs';
  onAddStudyLog: (log: StudyLog) => Promise<{ ok: boolean; error?: string }> | void;
  onAddProof?: (proof: StudyProof) => Promise<{ ok: boolean; error?: string }> | void;
  onDeleteStudyLog?: (logId: string) => Promise<SafeDeleteResult>;
  onDeleteProof?: (proofId: string) => Promise<SafeDeleteResult>;
  hasMoreStudyLogs?: boolean;
  loadingMoreStudyLogs?: boolean;
  onLoadMoreStudyLogs?: () => void;
  pendingCleanupsCount?: number;
  onRetryPendingCleanups?: () => Promise<void>;
}

const ALLOWED_PROOF_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
];
const MAX_PROOF_BYTES = 10 * 1024 * 1024; // 10 MB

function isPdfAttachment(url?: string, title?: string): boolean {
  const lowerUrl = (url || '').toLowerCase();
  const lowerTitle = (title || '').toLowerCase();
  return (
    lowerUrl.startsWith('data:application/pdf') ||
    lowerUrl.includes('.pdf') ||
    lowerTitle.endsWith('.pdf')
  );
}

function isSupportedProofFile(file: File): boolean {
  if (ALLOWED_PROOF_MIME_TYPES.includes(file.type)) return true;
  return file.name.toLowerCase().endsWith('.pdf');
}

function SubjectIcon({ iconKey, className = 'w-4 h-4' }: { iconKey: StudySubjectIconKey; className?: string }) {
  switch (iconKey) {
    case 'calculator':
      return <Calculator className={className} />;
    case 'atom':
      return <Atom className={className} />;
    case 'flask':
      return <FlaskConical className={className} />;
    case 'leaf':
      return <Leaf className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'languages':
      return <Languages className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'book':
    default:
      return <BookOpen className={className} />;
  }
}

export function CalismaKaydiView({
  student,
  studyLogs,
  proofs = [],
  xpEconomyConfig,
  schemaAvailable = false,
  initialSection = 'logs',
  onAddStudyLog,
  onAddProof,
  onDeleteStudyLog,
  onDeleteProof,
  hasMoreStudyLogs = false,
  loadingMoreStudyLogs = false,
  onLoadMoreStudyLogs,
  pendingCleanupsCount = 0,
  onRetryPendingCleanups,
}: CalismaKaydiViewProps) {
  const subjects = useMemo(
    () => getStudySubjectsForProfile(student.exam_type, student.ayt_field),
    [student.exam_type, student.ayt_field]
  );
  const profileSummary = getExamProfileSummaryLabel(student.exam_type, student.ayt_field);

  const [activeSection, setActiveSection] = useState<'logs' | 'proofs'>(initialSection);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  // Filter states
  const [filterSubject, setFilterSubject] = useState('Tümü');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterMinDuration, setFilterMinDuration] = useState('');
  const [filterMinQuestions, setFilterMinQuestions] = useState('');
  const [filterOnlyWithProof, setFilterOnlyWithProof] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  // Study Log Modal & Form states
  const [showModal, setShowModal] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formSubject, setFormSubject] = useState(subjects[0]?.name || 'Matematik');
  const [formTopic, setFormTopic] = useState('');
  const [formSourceName, setFormSourceName] = useState('');
  const [formSolved, setFormSolved] = useState('40');
  const [formCorrect, setFormCorrect] = useState('');
  const [formWrong, setFormWrong] = useState('');
  const [formDuration, setFormDuration] = useState('60');
  const [formDate, setFormDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formEfficiency, setFormEfficiency] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [formDifficulty, setFormDifficulty] = useState<'Kolay' | 'Orta' | 'Zor'>('Orta');
  const [formNotes, setFormNotes] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Standalone Proof Upload Modal states (for Kanıtlarım & Ekler tab)
  const [showProofModal, setShowProofModal] = useState(false);
  const [standaloneTitle, setStandaloneTitle] = useState('');
  const [standaloneSubject, setStandaloneSubject] = useState(subjects[0]?.name || 'Matematik');
  const [standaloneTopic, setStandaloneTopic] = useState('');
  const [standaloneFile, setStandaloneFile] = useState<File | null>(null);
  const [standalonePreview, setStandalonePreview] = useState('');
  const [standaloneError, setStandaloneError] = useState<string | null>(null);
  const [standaloneUploading, setStandaloneUploading] = useState(false);

  const [banner, setBanner] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [inspectProofUrl, setInspectProofUrl] = useState<{ title: string; url: string; fileName?: string } | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    kind: 'log' | 'proof';
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [retryingCleanup, setRetryingCleanup] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const standaloneFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.name === formSubject)) {
      setFormSubject(subjects[0].name);
    }
    if (subjects.length > 0 && !subjects.some((s) => s.name === standaloneSubject)) {
      setStandaloneSubject(subjects[0].name);
    }
  }, [subjects, formSubject, standaloneSubject]);

  const activeSubjectDef = useMemo(
    () => subjects.find((s) => s.name === formSubject) || subjects[0],
    [subjects, formSubject]
  );

  // Filtered Logs
  const filteredLogs = useMemo(() => {
    return studyLogs.filter((l) => {
      if (filterSubject !== 'Tümü' && l.subject !== filterSubject) return false;
      if (filterStartDate && l.date < filterStartDate) return false;
      if (filterEndDate && l.date > filterEndDate) return false;
      const minDur = parseInt(filterMinDuration, 10);
      if (!Number.isNaN(minDur) && l.duration_minutes < minDur) return false;
      const minQ = parseInt(filterMinQuestions, 10);
      if (!Number.isNaN(minQ) && l.solved_questions < minQ) return false;
      if (filterOnlyWithProof && !l.proof_image_url) return false;
      if (filterQuery.trim()) {
        const q = filterQuery.toLowerCase();
        const hay = `${l.title || ''} ${l.topic} ${l.subject} ${l.source_name || ''} ${l.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    studyLogs,
    filterSubject,
    filterStartDate,
    filterEndDate,
    filterMinDuration,
    filterMinQuestions,
    filterOnlyWithProof,
    filterQuery,
  ]);

  const hasActiveFilters =
    filterSubject !== 'Tümü' ||
    Boolean(filterStartDate) ||
    Boolean(filterEndDate) ||
    Boolean(filterMinDuration) ||
    Boolean(filterMinQuestions) ||
    filterOnlyWithProof ||
    Boolean(filterQuery.trim());

  const clearFilters = () => {
    setFilterSubject('Tümü');
    setFilterStartDate('');
    setFilterEndDate('');
    setFilterMinDuration('');
    setFilterMinQuestions('');
    setFilterOnlyWithProof(false);
    setFilterQuery('');
  };

  // Real Analytics strictly derived from studyLogs
  const analytics = useMemo(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const totalMinutes = studyLogs.reduce((acc, l) => acc + l.duration_minutes, 0);
    const totalQuestions = studyLogs.reduce((acc, l) => acc + l.solved_questions, 0);
    const todayMinutes = studyLogs
      .filter((l) => l.date === todayIso)
      .reduce((acc, l) => acc + l.duration_minutes, 0);
    const avgEff =
      studyLogs.length > 0
        ? (studyLogs.reduce((acc, l) => acc + l.efficiency, 0) / studyLogs.length).toFixed(1)
        : '—';

    const dailyMap = new Map<string, { minutes: number; questions: number }>();
    studyLogs.forEach((l) => {
      const prev = dailyMap.get(l.date) || { minutes: 0, questions: 0 };
      dailyMap.set(l.date, {
        minutes: prev.minutes + l.duration_minutes,
        questions: prev.questions + l.solved_questions,
      });
    });
    const dailySeries = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([date, vals]) => ({
        date,
        shortDate: date.slice(5).replace('-', '/'),
        minutes: vals.minutes,
        questions: vals.questions,
      }));

    const subjectMap = new Map<string, { minutes: number; questions: number; count: number }>();
    studyLogs.forEach((l) => {
      const prev = subjectMap.get(l.subject) || { minutes: 0, questions: 0, count: 0 };
      subjectMap.set(l.subject, {
        minutes: prev.minutes + l.duration_minutes,
        questions: prev.questions + l.solved_questions,
        count: prev.count + 1,
      });
    });
    const subjectDistribution = Array.from(subjectMap.entries())
      .map(([subjectName, vals]) => ({
        subjectName,
        minutes: vals.minutes,
        questions: vals.questions,
        count: vals.count,
        percent: totalMinutes > 0 ? Math.round((vals.minutes / totalMinutes) * 100) : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);

    const weekMap = new Map<string, { label: string; minutes: number; questions: number }>();
    studyLogs.forEach((l) => {
      const d = new Date(l.date + 'T00:00:00');
      if (Number.isNaN(d.getTime())) return;
      const day = d.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      const monday = new Date(d);
      monday.setDate(d.getDate() + diff);
      const key = monday.toISOString().split('T')[0];
      const label = monday.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
      const prev = weekMap.get(key) || { label, minutes: 0, questions: 0 };
      weekMap.set(key, {
        label,
        minutes: prev.minutes + l.duration_minutes,
        questions: prev.questions + l.solved_questions,
      });
    });
    const weeklySeries = Array.from(weekMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-4)
      .map(([key, vals]) => ({ key, ...vals }));

    return {
      totalMinutes,
      totalQuestions,
      todayMinutes,
      avgEff,
      dailySeries,
      subjectDistribution,
      weeklySeries,
    };
  }, [studyLogs]);

  const computedPreviewEmpty = useMemo(() => {
    const s = Math.max(0, parseInt(formSolved, 10) || 0);
    const c = formCorrect.trim() === '' ? 0 : Math.max(0, parseInt(formCorrect, 10) || 0);
    const w = formWrong.trim() === '' ? 0 : Math.max(0, parseInt(formWrong, 10) || 0);
    if (formCorrect.trim() === '' && formWrong.trim() === '') return null;
    return Math.max(0, s - c - w);
  }, [formSolved, formCorrect, formWrong]);

  const handleSelectProofFile = (file: File | undefined) => {
    setFormError(null);
    if (!file) return;
    if (!isSupportedProofFile(file)) {
      setFormError('Yalnızca PNG, JPG, WebP görsel veya PDF dosya formatları desteklenir.');
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setFormError('Dosya boyutu en fazla 10 MB olabilir.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProofFile(file);
      setProofPreview(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  const handleSelectStandaloneFile = (file: File | undefined) => {
    setStandaloneError(null);
    if (!file) return;
    if (!isSupportedProofFile(file)) {
      setStandaloneError('Yalnızca PNG, JPG, WebP görsel veya PDF dosya formatları desteklenir.');
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setStandaloneError('Dosya boyutu en fazla 10 MB olabilir.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setStandaloneFile(file);
      setStandalonePreview(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  const handleClearProof = () => {
    setProofFile(null);
    setProofPreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOpenModal = () => {
    setFormError(null);
    setFormDate(new Date().toISOString().split('T')[0]);
    if (subjects.length > 0) setFormSubject(subjects[0].name);
    setShowModal(true);
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const solved = Math.max(0, parseInt(formSolved, 10) || 0);
    const duration = Math.max(1, parseInt(formDuration, 10) || 0);
    const hasCorrect = formCorrect.trim() !== '';
    const hasWrong = formWrong.trim() !== '';
    const correct = hasCorrect ? Math.max(0, parseInt(formCorrect, 10) || 0) : undefined;
    const wrong = hasWrong ? Math.max(0, parseInt(formWrong, 10) || 0) : undefined;

    if (!formTitle.trim() && !formTopic.trim()) {
      setFormError('Lütfen çalışma başlığı veya konu adı belirtin.');
      return;
    }
    if (duration <= 0) {
      setFormError('Çalışma süresi en az 1 dakika olmalıdır.');
      return;
    }
    if ((correct ?? 0) + (wrong ?? 0) > solved && solved > 0) {
      setFormError('Doğru ve yanlış toplamı çözülen soru sayısını aşamaz.');
      return;
    }

    const emptyCount =
      typeof correct === 'number' || typeof wrong === 'number'
        ? Math.max(0, solved - (correct ?? 0) - (wrong ?? 0))
        : undefined;

    setSaving(true);
    let finalProofUrl = proofPreview || undefined;
    let storageWarning = '';

    if (proofFile) {
      const compressed = await compressImageForUpload(proofFile);
      const normalizedName = replaceExtensionForMime(compressed.name, compressed.type);
      const safeName = normalizedName.replace(/[^a-zA-Z0-9._-]/g, '') || `proof_${Date.now()}`;
      const uploadRes = await uploadImageToSupabaseBucket(
        'study-proofs',
        `${student.id}/log_${Date.now()}_${safeName}`,
        compressed
      );
      if (uploadRes.ok && uploadRes.publicUrl) {
        finalProofUrl = uploadRes.publicUrl;
      } else {
        storageWarning = ` (${uploadRes.error || 'Kanıt dosyası Storage alanına yüklenemediği için oturum önizlemesi olarak eklendi.'})`;
      }
    }

    const cleanTitle = formTitle.trim() || `${formSubject} · ${formTopic.trim() || 'Çalışma Oturumu'}`;
    const cleanTopic = formTopic.trim() || cleanTitle;

    const newLog: StudyLog = {
      id: `log-${Date.now()}`,
      student_id: student.id,
      title: cleanTitle,
      date: formDate,
      start_time: formStartTime.trim() || undefined,
      end_time: formEndTime.trim() || undefined,
      subject: formSubject,
      topic: cleanTopic,
      source_name: formSourceName.trim() || undefined,
      solved_questions: solved,
      correct_count: correct,
      wrong_count: wrong,
      empty_count: emptyCount,
      duration_minutes: duration,
      efficiency: formEfficiency,
      difficulty: formDifficulty,
      notes: formNotes.trim(),
      proof_image_url: finalProofUrl,
      proof_title: proofFile ? proofFile.name : undefined,
      xp_earned: 0,
      review_status: 'İnceleniyor',
      created_at: new Date().toISOString(),
    };

    const result = await onAddStudyLog(newLog);
    setSaving(false);

    if (result && result.ok === false) {
      setFormError(
        result.error || 'Çalışma kaydı veritabanına kaydedilemedi. Lütfen bağlantınızı kontrol edip tekrar deneyin.'
      );
      return;
    }

    setShowModal(false);
    setFormTitle('');
    setFormTopic('');
    setFormSourceName('');
    setFormCorrect('');
    setFormWrong('');
    setFormStartTime('');
    setFormEndTime('');
    setFormNotes('');
    handleClearProof();

    const partialWarn = result?.error || storageWarning;
    const studyRule = getXpRuleByEventKey(xpEconomyConfig, 'study_log_approval');
    const studyApprovalXp = studyRule && studyRule.active ? Math.max(0, studyRule.xpAmount) : 0;
    const xpHint = studyApprovalXp > 0 ? ` (koç onayında +${studyApprovalXp} XP)` : '';
    setBanner({
      type: partialWarn ? 'warning' : 'success',
      text: partialWarn
        ? `"${cleanTitle}" çalışma kaydı oluşturuldu${xpHint}. Not: ${partialWarn}`
        : `"${cleanTitle}" çalışma kaydı oluşturuldu ve koç paneline onaya gönderildi${xpHint}.`,
    });
    setTimeout(() => setBanner(null), 6500);
  };

  const handleUploadStandaloneProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setStandaloneError(null);
    if (!standaloneTitle.trim()) {
      setStandaloneError('Lütfen çalışma kanıtı başlığını girin.');
      return;
    }
    if (!standaloneFile || !standalonePreview) {
      setStandaloneError('Lütfen bir kanıt görseli (PNG/JPG/WebP) veya PDF dosyası seçin.');
      return;
    }

    setStandaloneUploading(true);
    const compressed = await compressImageForUpload(standaloneFile);
    const normalizedName = replaceExtensionForMime(compressed.name, compressed.type);
    const safeName = normalizedName.replace(/[^a-zA-Z0-9._-]/g, '') || `proof_${Date.now()}`;
    const storagePath = `${student.id}/${Date.now()}_${safeName}`;
    const uploadRes = await uploadImageToSupabaseBucket('study-proofs', storagePath, compressed);

    const newProof: StudyProof = {
      id: `proof-${Date.now()}`,
      student_id: student.id,
      title: standaloneTitle.trim(),
      subject: standaloneSubject,
      topic: standaloneTopic.trim() || 'Genel Çalışma',
      date: new Date().toISOString().split('T')[0],
      status: 'İnceleniyor',
      xp_earned: 0,
      image_url: uploadRes.ok && uploadRes.publicUrl ? uploadRes.publicUrl : standalonePreview,
      storage_persisted: Boolean(uploadRes.ok && uploadRes.publicUrl),
    };

    const res = onAddProof ? await onAddProof(newProof) : { ok: true };
    setStandaloneUploading(false);

    if (res && res.ok === false) {
      setStandaloneError(res.error || 'Çalışma kanıtı veritabanına kaydedilemedi.');
      return;
    }

    setStandaloneTitle('');
    setStandaloneTopic('');
    setStandaloneFile(null);
    setStandalonePreview('');
    if (standaloneFileInputRef.current) standaloneFileInputRef.current.value = '';
    setShowProofModal(false);

    if (uploadRes.ok && uploadRes.publicUrl) {
      setBanner({
        type: 'success',
        text: 'Çalışma kanıtı kalıcı depolamaya yüklendi ve koç onayına gönderildi.',
      });
    } else {
      setBanner({
        type: 'warning',
        text: `${uploadRes.error || 'Storage yüklemesi tamamlanamadı.'} Kanıt kaydı koç inceleme listesine aktarıldı.`,
      });
    }
    setTimeout(() => setBanner(null), 6500);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget || deleting) return;
    setDeleting(true);
    const res =
      confirmDeleteTarget.kind === 'log'
        ? onDeleteStudyLog
          ? await onDeleteStudyLog(confirmDeleteTarget.id)
          : { ok: false, error: 'Silme işlevi tanımlı değil.' }
        : onDeleteProof
        ? await onDeleteProof(confirmDeleteTarget.id)
        : { ok: false, error: 'Silme işlevi tanımlı değil.' };
    setDeleting(false);
    setConfirmDeleteTarget(null);

    if (!res.ok) {
      setBanner({
        type: 'error',
        text: res.error || 'Kayıt silinemedi. Lütfen tekrar deneyin.',
      });
    } else if (res.warning) {
      setBanner({
        type: 'warning',
        text: res.warning,
      });
    } else {
      setBanner({
        type: 'success',
        text:
          confirmDeleteTarget.kind === 'log'
            ? `"${confirmDeleteTarget.label}" çalışma kaydı kalıcı olarak silindi.`
            : `"${confirmDeleteTarget.label}" çalışma kanıtı kalıcı olarak silindi.`,
      });
    }
    setTimeout(() => setBanner(null), 6500);
  };

  const handleRetryCleanupClick = async () => {
    if (!onRetryPendingCleanups || retryingCleanup) return;
    setRetryingCleanup(true);
    try {
      await onRetryPendingCleanups();
    } finally {
      setRetryingCleanup(false);
    }
  };

  const maxDailyMins = Math.max(60, ...analytics.dailySeries.map((d) => d.minutes));
  const maxDailyQuestions = Math.max(20, ...analytics.dailySeries.map((d) => d.questions));

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#111827]">
          <Database className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Çalışma Kaydı Veritabanı Durumu:</span> Supabase üzerinde{' '}
            <code className="font-mono bg-[#F3F4F6] px-1 rounded">study_logs</code> tablosu henüz erişilebilir olmadığında kayıtlar aktif oturumda tutulur.
          </div>
        </div>
      )}

      {pendingCleanupsCount > 0 && onRetryPendingCleanups && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#111827]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <span>
              Depolama alanından silinmeyi bekleyen <strong>{pendingCleanupsCount}</strong> adet dosya bulunuyor.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRetryCleanupClick()}
            disabled={retryingCleanup}
            className="px-3 py-1.5 rounded-xl bg-white border border-[#FDE68A] hover:border-[#D97706] text-[#111827] font-semibold inline-flex items-center gap-1.5 shrink-0 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D97706] ${retryingCleanup ? 'animate-spin' : ''}`} />
            {retryingCleanup ? 'Temizleniyor...' : 'Depolama Temizliğini Yeniden Dene'}
          </button>
        </div>
      )}

      {banner && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-start justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : banner.type === 'warning'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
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
          <button type="button" onClick={() => setBanner(null)} className="shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Warm Editorial Academic Header & Personal Exam Summary */}
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 sm:p-7 border border-[#E5E7EB] student-dark:border-slate-700/60">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400">
              {profileSummary} · Kişiselleştirilmiş Branş Sistemi
            </div>
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111827] student-dark:text-white">
              Çalışma Kayıtlarım & Kanıtlar
            </h3>
            <p className="text-xs sm:text-sm text-[#6B7280] student-dark:text-slate-400 leading-relaxed">
              Sınav profiline uygun derslerden çalışma kaydı oluştur, opsiyonel olarak PNG/JPG/WebP veya PDF kanıt dosyası ekle ve koçunla anlık senkronize takip et.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            {activeSection === 'proofs' && onAddProof && (
              <button
                type="button"
                onClick={() => {
                  setStandaloneError(null);
                  setShowProofModal(true);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F0FDFA] student-dark:bg-sky-500/10 hover:bg-[#CCFBF1] student-dark:hover:bg-sky-500/20 text-[#0F766E] student-dark:text-sky-300 border border-[#99F6E4] student-dark:border-sky-500/30 font-semibold text-sm transition flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                Kanıt Yükle (Görsel / PDF)
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenModal}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-semibold text-sm transition flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Yeni Çalışma Kaydı
            </button>
          </div>
        </div>

        {/* Segmented Unified Navigation */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-[#F3F4F6] student-dark:bg-[#0E1528] border border-[#E5E7EB] student-dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => setActiveSection('logs')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
                activeSection === 'logs'
                  ? 'bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white shadow-xs border border-[#E5E7EB] student-dark:border-slate-700/70'
                  : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
              Çalışma Kayıtları
              <span className="px-1.5 py-0.5 rounded bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-300 text-[10px] font-bold tabular-nums">
                {studyLogs.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('proofs')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
                activeSection === 'proofs'
                  ? 'bg-white student-dark:bg-[#131B2E] text-[#111827] student-dark:text-white shadow-xs border border-[#E5E7EB] student-dark:border-slate-700/70'
                  : 'text-[#6B7280] student-dark:text-slate-400 hover:text-[#111827] student-dark:hover:text-white'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" />
              Kanıtlarım & Ekler
              <span className="px-1.5 py-0.5 rounded bg-[#F9FAFB] student-dark:bg-[#1D2742] text-[#6B7280] student-dark:text-slate-300 border border-[#E5E7EB] student-dark:border-slate-700/60 text-[10px] font-bold tabular-nums">
                {proofs.length}
              </span>
            </button>
          </div>
        </div>

        {/* Real Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[#E5E7EB] student-dark:border-slate-700/60 tabular-nums">
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3.5 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">Toplam Kayıt Süresi</div>
            <div className="text-lg sm:text-xl font-bold text-[#111827] student-dark:text-white mt-0.5">
              {(analytics.totalMinutes / 60).toFixed(1)} Saat
            </div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3.5 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">Çözülen Toplam Soru</div>
            <div className="text-lg sm:text-xl font-bold text-[#111827] student-dark:text-white mt-0.5">
              {analytics.totalQuestions} Soru
            </div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3.5 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">Bugünkü Kayıt</div>
            <div className="text-lg sm:text-xl font-bold text-[#0F766E] student-dark:text-sky-400 mt-0.5">
              {analytics.todayMinutes} dk
            </div>
          </div>
          <div className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3.5 border border-[#E5E7EB] student-dark:border-slate-700/60">
            <div className="text-[11px] text-[#6B7280] student-dark:text-slate-400">Ortalama Verim</div>
            <div className="text-lg sm:text-xl font-bold text-[#D97706] student-dark:text-amber-300 mt-0.5">
              {analytics.avgEff} / 5
            </div>
          </div>
        </div>
      </div>

      {activeSection === 'proofs' ? (
        <div className="space-y-4">
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl p-5 border border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-base text-[#111827] student-dark:text-white">Çalışma Kanıtları & Dosya Ekleri</h4>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                {(() => {
                  const proofRule = getXpRuleByEventKey(xpEconomyConfig, 'proof_approval');
                  const proofApprovalXp = proofRule && proofRule.active ? Math.max(0, proofRule.xpAmount) : 0;
                  return proofApprovalXp > 0
                    ? `Çalışma kayıtlarına eklediğin veya doğrudan yüklediğin görsel/PDF kanıtların burada listelenir. Koç onayından sonra +${proofApprovalXp} XP tanımlanır.`
                    : 'Çalışma kayıtlarına eklediğin veya doğrudan yüklediğin görsel/PDF kanıtların burada listelenir.';
                })()}
              </p>
            </div>
            {onAddProof && (
              <button
                type="button"
                onClick={() => {
                  setStandaloneError(null);
                  setShowProofModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 shrink-0 transition"
              >
                <Upload className="w-3.5 h-3.5" /> Yeni Kanıt Ekle
              </button>
            )}
          </div>

          {proofs.length === 0 ? (
            <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-12 text-center space-y-2">
              <FileCheck2 className="w-10 h-10 text-[#6B7280]/60 student-dark:text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-[#111827] student-dark:text-white">Henüz yüklenmiş çalışma kanıtı yok.</p>
              <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
                Yeni çalışma kaydı eklerken dosya iliştirebilir veya buradan görsel/PDF kanıt yükleyebilirsin.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {proofs.map((proof) => {
                const isPdf = isPdfAttachment(proof.image_url, proof.title);
                return (
                  <div
                    key={proof.id}
                    className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 overflow-hidden flex flex-col justify-between hover:border-[#0F766E]/50 student-dark:hover:border-sky-400/60 transition"
                  >
                    <div>
                      <div className="relative h-44 bg-[#F9FAFB] student-dark:bg-[#1D2742] overflow-hidden flex items-center justify-center border-b border-[#E5E7EB] student-dark:border-slate-700/60">
                        {proof.image_url ? (
                          isPdf ? (
                            <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
                              <div className="w-12 h-12 rounded-2xl bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-400 flex items-center justify-center">
                                <FileText className="w-6 h-6" />
                              </div>
                              <span className="text-xs font-semibold text-[#111827] student-dark:text-white line-clamp-1">
                                PDF Kanıt Belgesi
                              </span>
                            </div>
                          ) : (
                            <img
                              src={proof.image_url}
                              alt={proof.title}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          )
                        ) : (
                          <div className="flex flex-col items-center gap-2 text-[#6B7280] student-dark:text-slate-400 p-4 text-center">
                            <FileCheck2 className="w-10 h-10 text-[#0F766E]/60 student-dark:text-sky-400/60" />
                            <span className="text-xs font-medium">
                              {proof.subject} · {proof.topic}
                            </span>
                          </div>
                        )}

                        <span
                          className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                            proof.status === 'Onaylandı'
                              ? 'bg-[#0F766E] text-white'
                              : proof.status === 'Revizyon'
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-[#D97706] text-white'
                          }`}
                        >
                          {proof.status}
                        </span>

                        {proof.image_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setInspectProofUrl({
                                title: proof.title,
                                url: proof.image_url,
                                fileName: proof.title,
                              })
                            }
                            className="absolute bottom-3 right-3 p-2 rounded-lg bg-[#111827]/80 text-white hover:bg-[#111827] transition"
                            title="Kanıtı İncele"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="p-5 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#0F766E] student-dark:text-sky-400">{proof.subject}</span>
                          <span className="text-[#6B7280] student-dark:text-slate-400 tabular-nums">{proof.date}</span>
                        </div>

                        <h4 className="font-bold text-[#111827] student-dark:text-white text-sm sm:text-base">{proof.title}</h4>
                        <p className="text-xs text-[#6B7280] student-dark:text-slate-400">Konu: {proof.topic}</p>

                        {proof.coach_note && (
                          <div className="text-xs bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 rounded-xl p-2.5 text-[#111827] student-dark:text-slate-200">
                            <span className="font-bold text-[#0F766E] student-dark:text-sky-400">Koç Notu: </span>
                            {proof.coach_note}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-[#E5E7EB] student-dark:border-slate-700/60 flex items-center justify-between gap-2 text-xs bg-[#F9FAFB] student-dark:bg-[#1D2742]">
                      <span className="text-[#6B7280] student-dark:text-slate-400 truncate">
                        {proof.storage_persisted ? 'Kalıcı Depolama' : 'Oturum İçi Kayıt'}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-[#D97706] student-dark:text-amber-300 flex items-center gap-1 tabular-nums">
                          <Award className="w-4 h-4" />{' '}
                          {proof.status === 'Onaylandı' ? `+${proof.xp_earned} XP` : 'Onay Bekliyor'}
                        </span>
                        {onDeleteProof && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteTarget({
                                kind: 'proof',
                                id: proof.id,
                                label: proof.title,
                              })
                            }
                            aria-label={`"${proof.title}" kanıtını sil`}
                            title="Kanıtı Sil"
                            className="p-1.5 rounded-lg bg-white student-dark:bg-[#131B2E] hover:bg-[#FEF2F2] student-dark:hover:bg-rose-500/20 text-[#6B7280] student-dark:text-slate-300 hover:text-[#DC2626] student-dark:hover:text-rose-300 border border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#FECACA] transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Real Data-Driven Analytics Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* 1. Daily Duration & Question Trend */}
            <div className="lg:col-span-2 bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
                    Günlük Çalışma Süresi ve Soru Hacmi
                  </h4>
                  <p className="text-xs text-[#6B7280] student-dark:text-slate-400">
                    Yalnızca gerçek çalışma kayıtlarınızdan hesaplanır.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 tabular-nums">
                  {analytics.dailySeries.length} aktif gün
                </span>
              </div>

              {analytics.dailySeries.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6B7280] student-dark:text-slate-400 bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60">
                  Grafik oluşması için ilk çalışma kaydınızı ekleyin.
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3 items-end pt-3">
                    {analytics.dailySeries.map((day) => {
                      const hPct = Math.max(10, Math.round((day.minutes / maxDailyMins) * 100));
                      const qPct = Math.max(8, Math.round((day.questions / maxDailyQuestions) * 100));
                      return (
                        <div
                          key={day.date}
                          className="bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-2.5 border border-[#E5E7EB] student-dark:border-slate-700/60 flex flex-col justify-between gap-2 tabular-nums"
                        >
                          <div className="h-24 flex items-end justify-center gap-1.5 px-1">
                            <div
                              className="w-4 rounded-t-md bg-[#0F766E] student-dark:bg-sky-400 transition-all"
                              style={{ height: `${hPct}%` }}
                              title={`${day.minutes} dk`}
                            />
                            <div
                              className="w-4 rounded-t-md bg-[#0F766E] student-dark:bg-violet-400 transition-all"
                              style={{ height: `${qPct}%` }}
                              title={`${day.questions} soru`}
                            />
                          </div>
                          <div className="text-center">
                            <div className="text-[11px] font-bold text-[#111827] student-dark:text-white">{day.shortDate}</div>
                            <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">
                              {day.minutes}dk · {day.questions}s
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#6B7280] student-dark:text-slate-400 pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E] student-dark:bg-sky-400" /> Süre (dk)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E] student-dark:bg-violet-400" /> Çözülen Soru
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Subject Distribution & Weekly Summary */}
            <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-5 space-y-5">
              <div>
                <h4 className="font-bold text-base text-[#111827] student-dark:text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
                  Ders Bazlı Dağılım & Haftalık Özet
                </h4>
                <p className="text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                  Branş süre payları ve haftalık toplamlar
                </p>
              </div>

              {analytics.subjectDistribution.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#6B7280] student-dark:text-slate-400 bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/60">
                  Ders dağılımı için kayıt bekleniyor.
                </div>
              ) : (
                <div className="space-y-3 tabular-nums">
                  {analytics.subjectDistribution.slice(0, 5).map((item) => (
                    <div key={item.subjectName} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#111827] student-dark:text-white truncate">
                          {item.subjectName}
                        </span>
                        <span className="text-[#6B7280] student-dark:text-slate-400 shrink-0">
                          {item.minutes} dk · {item.questions} soru (%{item.percent})
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[#F3F4F6] student-dark:bg-[#0B1020] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] student-dark:bg-sky-400 rounded-full"
                          style={{ width: `${item.percent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {analytics.weeklySeries.length > 0 && (
                <div className="pt-4 border-t border-[#E5E7EB] student-dark:border-slate-700/60 space-y-2 tabular-nums">
                  <div className="text-xs font-bold text-[#111827] student-dark:text-white">Haftalık Çalışma Trendi</div>
                  <div className="grid grid-cols-2 gap-2">
                    {analytics.weeklySeries.map((wk) => (
                      <div
                        key={wk.key}
                        className="p-2.5 rounded-xl bg-[#F9FAFB] student-dark:bg-[#1D2742] border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs"
                      >
                        <div className="text-[10px] text-[#6B7280] student-dark:text-slate-400">{wk.label} Haftası</div>
                        <div className="font-bold text-[#111827] student-dark:text-white mt-0.5">
                          {wk.minutes} dk · {wk.questions} soru
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Filters */}
          <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#111827] student-dark:text-white">
                <Filter className="w-4 h-4 text-[#0F766E] student-dark:text-sky-400" />
                Kayıt Filtreleri
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-semibold text-[#0F766E] student-dark:text-sky-400 hover:underline"
                >
                  Filtreleri Temizle
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <select
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#1D2742] min-h-[42px] text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none"
              >
                <option value="Tümü">Tüm Dersler</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                aria-label="Başlangıç Tarihi"
                className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#1D2742] min-h-[42px] text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none"
              />

              <input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                aria-label="Bitiş Tarihi"
                className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#1D2742] min-h-[42px] text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none"
              />

              <input
                type="number"
                min={0}
                value={filterMinDuration}
                onChange={(e) => setFilterMinDuration(e.target.value)}
                placeholder="Min. süre (dk)"
                className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#1D2742] min-h-[42px] text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none"
              />

              <input
                type="number"
                min={0}
                value={filterMinQuestions}
                onChange={(e) => setFilterMinQuestions(e.target.value)}
                placeholder="Min. soru sayısı"
                className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#1D2742] min-h-[42px] text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none"
              />

              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Başlık / konu ara..."
                className="px-3 py-2.5 rounded-xl border border-[#E5E7EB] student-dark:border-slate-700/70 bg-white student-dark:bg-[#1D2742] min-h-[42px] text-[#111827] student-dark:text-white focus:border-[#0F766E] student-dark:focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#6B7280] student-dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filterOnlyWithProof}
                  onChange={(e) => setFilterOnlyWithProof(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                Yalnızca kanıt eklenen kayıtlar
              </label>
              <span className="text-xs text-[#6B7280] student-dark:text-slate-400 tabular-nums">
                {filteredLogs.length} / {studyLogs.length} kayıt gösteriliyor
              </span>
            </div>
          </div>

          {/* Study Log History Cards */}
          <div className="space-y-3">
            {filteredLogs.length === 0 ? (
              <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-10 text-center space-y-2">
                <BookOpen className="w-10 h-10 text-[#6B7280]/60 student-dark:text-slate-500 mx-auto" />
                <p className="text-sm font-semibold text-[#111827] student-dark:text-white">
                  {hasActiveFilters
                    ? 'Seçilen filtrelere uygun çalışma kaydı bulunamadı.'
                    : 'Henüz oluşturulmuş çalışma kaydın yok.'}
                </p>
                <button
                  type="button"
                  onClick={hasActiveFilters ? clearFilters : handleOpenModal}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] student-dark:bg-sky-500 hover:bg-[#115E59] student-dark:hover:bg-sky-400 text-white student-dark:text-slate-950 text-xs font-semibold transition"
                >
                  {hasActiveFilters ? 'Filtreleri Temizle' : 'İlk Çalışma Kaydını Ekle'}
                </button>
              </div>
            ) : (
              filteredLogs.map((log) => {
                const subDef = subjects.find((s) => s.name === log.subject);
                const logIsPdf = isPdfAttachment(log.proof_image_url, log.proof_title);
                return (
                  <article
                    key={log.id}
                    className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-4 sm:p-5 hover:border-[#0F766E]/50 student-dark:hover:border-sky-400/60 transition space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            subDef ? `${subDef.bgClass} ${subDef.textClass}` : 'bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-400'
                          }`}
                        >
                          <SubjectIcon iconKey={subDef?.iconKey || 'book'} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] student-dark:text-slate-400">
                            <span className="font-bold text-[#0F766E] student-dark:text-sky-400">{log.subject}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="w-3.5 h-3.5" /> {log.date}
                              {log.start_time && log.end_time ? ` (${log.start_time}–${log.end_time})` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{log.difficulty}</span>
                          </div>
                          <h4 className="font-bold text-base text-[#111827] student-dark:text-white mt-0.5 truncate">
                            {log.title || log.topic}
                          </h4>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#6B7280] student-dark:text-slate-400 mt-0.5">
                            {log.title && log.topic && log.title !== log.topic && (
                              <span>Konu: {log.topic}</span>
                            )}
                            {log.source_name && (
                              <span>Kaynak: {log.source_name}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                            log.review_status === 'Onaylandı'
                              ? 'bg-[#F0FDFA] student-dark:bg-sky-500/15 text-[#0F766E] student-dark:text-sky-300 border border-[#99F6E4] student-dark:border-sky-500/30'
                              : log.review_status === 'Revizyon'
                              ? 'bg-[#FEF2F2] student-dark:bg-rose-500/15 text-[#DC2626] student-dark:text-rose-300 border border-[#FECACA] student-dark:border-rose-500/30'
                              : 'bg-[#FFFBEB] student-dark:bg-amber-500/15 text-[#D97706] student-dark:text-amber-300 border border-[#FDE68A] student-dark:border-amber-500/30'
                          }`}
                        >
                          {log.review_status}
                        </span>
                        {onDeleteStudyLog && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteTarget({
                                kind: 'log',
                                id: log.id,
                                label: log.title || log.topic || log.subject,
                              })
                            }
                            aria-label={`"${log.title || log.topic}" kaydını sil`}
                            title="Çalışma Kaydını Sil"
                            className="p-1.5 rounded-lg bg-[#F9FAFB] student-dark:bg-[#1D2742] hover:bg-[#FEF2F2] student-dark:hover:bg-rose-500/20 text-[#6B7280] student-dark:text-slate-300 hover:text-[#DC2626] student-dark:hover:text-rose-300 border border-[#E5E7EB] student-dark:border-slate-700/70 hover:border-[#FECACA] transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Metrics Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-[#F9FAFB] student-dark:bg-[#1D2742] rounded-xl p-3 border border-[#E5E7EB] student-dark:border-slate-700/60 text-xs tabular-nums">
                      <div>
                        <span className="text-[#6B7280] student-dark:text-slate-400 block text-[10px]">Süre</span>
                        <strong className="text-[#111827] student-dark:text-white flex items-center gap-1 mt-0.5">
                          <Clock className="w-3.5 h-3.5 text-[#0F766E] student-dark:text-sky-400" /> {log.duration_minutes} dk
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#6B7280] student-dark:text-slate-400 block text-[10px]">Çözülen Soru</span>
                        <strong className="text-[#111827] student-dark:text-white block mt-0.5">
                          {log.solved_questions} Soru
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#6B7280] student-dark:text-slate-400 block text-[10px]">D / Y / B</span>
                        <strong className="block mt-0.5">
                          {typeof log.correct_count === 'number' || typeof log.wrong_count === 'number' ? (
                            <>
                              <span className="text-[#0F766E] student-dark:text-emerald-400">{log.correct_count ?? 0}D</span> ·{' '}
                              <span className="text-[#DC2626] student-dark:text-rose-400">{log.wrong_count ?? 0}Y</span> ·{' '}
                              <span className="text-[#6B7280] student-dark:text-slate-400">
                                {log.empty_count ??
                                  Math.max(
                                    0,
                                    log.solved_questions - (log.correct_count ?? 0) - (log.wrong_count ?? 0)
                                  )}
                                B
                              </span>
                            </>
                          ) : (
                            <span className="text-[#6B7280]/70 student-dark:text-slate-500">Belirtilmedi</span>
                          )}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#6B7280] student-dark:text-slate-400 block text-[10px]">Verim</span>
                        <strong className="text-[#D97706] student-dark:text-amber-300 block mt-0.5">{log.efficiency} / 5</strong>
                      </div>
                      <div>
                        <span className="text-[#6B7280] student-dark:text-slate-400 block text-[10px]">Kanıt Durumu</span>
                        <strong className="text-[#111827] student-dark:text-white block mt-0.5">
                          {log.proof_image_url ? (logIsPdf ? 'PDF Eklendi' : 'Görsel Eklendi') : 'Kanıtsız'}
                        </strong>
                      </div>
                    </div>

                    {log.notes && (
                      <p className="text-xs text-[#6B7280] student-dark:text-slate-300 leading-relaxed">{log.notes}</p>
                    )}

                    {log.proof_image_url && (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setInspectProofUrl({
                              title: log.title || log.topic,
                              url: log.proof_image_url!,
                              fileName: log.proof_title,
                            })
                          }
                          className="group relative rounded-xl overflow-hidden border border-[#E5E7EB] student-dark:border-slate-700/60 w-40 h-24 bg-[#F9FAFB] student-dark:bg-[#1D2742] flex items-center justify-center"
                        >
                          {logIsPdf ? (
                            <div className="flex flex-col items-center gap-1 px-2 text-center">
                              <FileText className="w-6 h-6 text-[#0F766E] student-dark:text-sky-400" />
                              <span className="text-[11px] font-semibold text-[#111827] student-dark:text-white line-clamp-1">
                                {log.proof_title || 'PDF Belgesi'}
                              </span>
                            </div>
                          ) : (
                            <img
                              src={log.proof_image_url}
                              alt={log.proof_title || 'Çalışma kanıtı'}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <span className="absolute inset-0 bg-[#111827]/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-semibold gap-1 transition">
                            <Eye className="w-4 h-4" /> İncele
                          </span>
                        </button>
                      </div>
                    )}

                    {log.coach_feedback && (
                      <div className="text-xs bg-[#F0FDFA] student-dark:bg-sky-500/10 border border-[#99F6E4] student-dark:border-sky-500/30 text-[#111827] student-dark:text-slate-200 p-3 rounded-xl">
                        <span className="font-bold text-[#0F766E] student-dark:text-sky-400">Koç Geri Bildirimi: </span>
                        {log.coach_feedback}
                      </div>
                    )}
                  </article>
                );
              })
            )}
            {hasMoreStudyLogs && onLoadMoreStudyLogs && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={onLoadMoreStudyLogs}
                  disabled={loadingMoreStudyLogs}
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F0FDFA] border border-[#E5E7EB] hover:border-[#0F766E] text-xs font-semibold text-[#111827] hover:text-[#0F766E] inline-flex items-center gap-2 transition disabled:opacity-60"
                >
                  {loadingMoreStudyLogs && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  {loadingMoreStudyLogs ? 'Yükleniyor...' : 'Daha Fazla Çalışma Kaydı Yükle'}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modern Responsive Study Log Creation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111827]/50 backdrop-blur-xs sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-2xl border border-[#E5E7EB] shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
            <div className="px-5 py-4 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between shrink-0">
              <div>
                <div className="text-[11px] font-semibold text-[#0F766E]">{profileSummary}</div>
                <h4 className="font-bold text-base sm:text-lg">Yeni Çalışma Kaydı Oluştur</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-lg bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB] transition"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLog} className="p-5 overflow-y-auto space-y-5 flex-1">
              {formError && (
                <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Visual Selectable Branch Cards */}
              <div>
                <label className="block text-xs font-bold text-[#111827] mb-2">
                  Ders / Branş Seçimi ({student.exam_type}) *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {subjects.map((sub) => {
                    const selected = formSubject === sub.name;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setFormSubject(sub.name)}
                        className={`min-h-[48px] p-2.5 rounded-xl border text-left transition flex items-center gap-2.5 ${
                          selected
                            ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                            : 'bg-[#F9FAFB] text-[#111827] border-[#E5E7EB] hover:border-[#0F766E]'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            selected ? 'bg-white/20 text-white' : `${sub.bgClass} ${sub.textClass}`
                          }`}
                        >
                          <SubjectIcon iconKey={sub.iconKey} className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-xs truncate">{sub.name}</div>
                          <div
                            className={`text-[10px] truncate ${
                              selected ? 'text-white/80' : 'text-[#6B7280]'
                            }`}
                          >
                            {sub.scopeLabel}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title + Optional Topic + Source */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Çalışma Başlığı *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Örn: Akşam AYT Türev Test Çözümü"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Konu Adı (İsteğe Bağlı)
                  </label>
                  <input
                    type="text"
                    value={formTopic}
                    onChange={(e) => setFormTopic(e.target.value)}
                    placeholder="Örn: Türev Uygulamaları"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm min-h-[44px]"
                  />
                  {activeSubjectDef && activeSubjectDef.sampleTopics.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {activeSubjectDef.sampleTopics.slice(0, 3).map((tp) => (
                        <button
                          key={tp}
                          type="button"
                          onClick={() => setFormTopic(tp)}
                          className="text-[10px] px-2 py-0.5 rounded bg-[#F9FAFB] hover:bg-[#F0FDFA] text-[#6B7280] hover:text-[#0F766E] border border-[#E5E7EB]"
                        >
                          {tp}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Kaynak Adı (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={formSourceName}
                    onChange={(e) => setFormSourceName(e.target.value)}
                    placeholder="Örn: 3D Yayınları / Apotemi"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm min-h-[44px]"
                  />
                </div>
              </div>

              {/* Question Counts + Duration + Date */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Çözülen Soru
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formSolved}
                    onChange={(e) => setFormSolved(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Doğru (Opsiyonel)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formCorrect}
                    onChange={(e) => setFormCorrect(e.target.value)}
                    placeholder="—"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Yanlış (Opsiyonel)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formWrong}
                    onChange={(e) => setFormWrong(e.target.value)}
                    placeholder="—"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Boş (Otomatik)
                  </label>
                  <div className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-sm tabular-nums text-[#6B7280] min-h-[44px] flex items-center">
                    {computedPreviewEmpty !== null ? `${computedPreviewEmpty} boş` : '—'}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Çalışma Süresi (dk) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formDuration}
                    onChange={(e) => setFormDuration(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm tabular-nums min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Çalışma Tarihi *
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Başlangıç Saati (Opsiyonel)
                  </label>
                  <input
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Bitiş Saati (Opsiyonel)
                  </label>
                  <input
                    type="time"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm min-h-[44px]"
                  />
                </div>
              </div>

              {/* Efficiency & Difficulty */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1.5">
                    Verim Değerlendirmesi (1–5)
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([1, 2, 3, 4, 5] as const).map((score) => (
                      <button
                        key={score}
                        type="button"
                        onClick={() => setFormEfficiency(score)}
                        className={`min-h-[44px] rounded-xl text-xs font-bold border transition ${
                          formEfficiency === score
                            ? 'bg-[#D97706] text-white border-[#D97706]'
                            : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB] hover:border-[#D97706]'
                        }`}
                      >
                        {score}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1.5">
                    Zorluk Seviyesi
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Kolay', 'Orta', 'Zor'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setFormDifficulty(lvl)}
                        className={`min-h-[44px] rounded-xl text-xs font-bold border transition ${
                          formDifficulty === lvl
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB] hover:border-[#0F766E]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Personal Notes */}
              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Kişisel Çalışma Notu
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Kullandığın kaynak, zorlandığın soru tipi veya sonraki tekrar notu..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm resize-none"
                />
              </div>

              {/* Optional Proof Image or PDF Upload */}
              <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#0F766E]" />
                    İsteğe Bağlı Çalışma Kanıtı (Görsel / PDF)
                  </span>
                  <span className="text-[11px] text-[#6B7280]">PNG, JPG, WebP, PDF · Maks. 10 MB</span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => handleSelectProofFile(e.target.files?.[0])}
                />

                {proofPreview ? (
                  <div className="space-y-2.5">
                    <div className="relative rounded-xl overflow-hidden border border-[#E5E7EB] bg-white">
                      {isPdfAttachment(proofPreview, proofFile?.name) ? (
                        <div className="p-4 flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] text-[#0F766E] flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[#111827] truncate">
                              {proofFile?.name || 'PDF Belgesi'}
                            </div>
                            <div className="text-[11px] text-[#6B7280]">
                              PDF kanıt belgesi yüklenmeye hazır
                            </div>
                          </div>
                        </div>
                      ) : (
                        <img
                          src={proofPreview}
                          alt="Kanıt önizleme"
                          className="w-full max-h-44 object-contain"
                        />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#6B7280] truncate">{proofFile?.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-semibold text-[#0F766E]"
                        >
                          Değiştir
                        </button>
                        <button
                          type="button"
                          onClick={handleClearProof}
                          className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-semibold flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Kaldır
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[48px] py-3 rounded-xl border border-dashed border-[#0F766E] bg-white text-xs font-semibold text-[#0F766E] flex items-center justify-center gap-2 hover:bg-[#F0FDFA] transition"
                  >
                    <Upload className="w-4 h-4" />
                    Kanıt Görseli veya PDF Seç
                  </button>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#F3F4F6] text-[#6B7280] font-semibold text-sm border border-[#E5E7EB]"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm disabled:opacity-60 flex items-center justify-center gap-2 transition"
                >
                  <Award className="w-4 h-4" />
                  {(() => {
                    if (saving) return 'Kaydediliyor...';
                    const studyRule = getXpRuleByEventKey(xpEconomyConfig, 'study_log_approval');
                    const studyApprovalXp = studyRule && studyRule.active ? Math.max(0, studyRule.xpAmount) : 0;
                    return studyApprovalXp > 0
                      ? `Çalışma Kaydını Kaydet (Onayda +${studyApprovalXp} XP)`
                      : 'Çalışma Kaydını Kaydet';
                  })()}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Standalone Proof Upload Modal */}
      {showProofModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between">
              <h3 className="text-base font-bold">Çalışma Kanıtı Yükle</h3>
              <button
                type="button"
                onClick={() => setShowProofModal(false)}
                className="p-1.5 rounded-lg bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUploadStandaloneProof} className="p-5 space-y-4">
              {standaloneError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{standaloneError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Açıklama / Başlık *
                </label>
                <input
                  type="text"
                  required
                  value={standaloneTitle}
                  onChange={(e) => setStandaloneTitle(e.target.value)}
                  placeholder="Örn: Fizik Optik Testi Çözüldü (45 Soru)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Ders</label>
                  <select
                    value={standaloneSubject}
                    onChange={(e) => setStandaloneSubject(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm bg-white"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.name}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Konu</label>
                  <input
                    type="text"
                    value={standaloneTopic}
                    onChange={(e) => setStandaloneTopic(e.target.value)}
                    placeholder="Örn: Optik"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#0F766E] focus:outline-none text-sm"
                  />
                </div>
              </div>

              <input
                ref={standaloneFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                className="hidden"
                onChange={(e) => handleSelectStandaloneFile(e.target.files?.[0])}
              />

              <div
                onClick={() => standaloneFileInputRef.current?.click()}
                className="border-2 border-dashed border-[#D1D5DB] hover:border-[#0F766E] rounded-2xl p-5 text-center cursor-pointer transition bg-[#F9FAFB]"
              >
                {standalonePreview ? (
                  <div className="space-y-2">
                    {isPdfAttachment(standalonePreview, standaloneFile?.name) ? (
                      <div className="py-3 flex flex-col items-center gap-1.5">
                        <FileText className="w-8 h-8 text-[#0F766E]" />
                        <span className="text-xs font-semibold text-[#111827]">
                          {standaloneFile?.name}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={standalonePreview}
                        alt="Kanıt Önizleme"
                        className="max-h-40 mx-auto rounded-xl object-contain"
                      />
                    )}
                    <span className="text-xs font-semibold text-[#0F766E] block">
                      {standaloneFile?.name} (Değiştirmek için tıklayın)
                    </span>
                  </div>
                ) : (
                  <>
                    <Upload className="w-7 h-7 text-[#6B7280] mx-auto mb-2" />
                    <span className="text-xs font-semibold text-[#111827] block">
                      Görsel veya PDF dosyası seçmek için tıklayın
                    </span>
                    <span className="text-[11px] text-[#6B7280] mt-1 block">
                      PNG, JPG, WebP, PDF (Maks. 10 MB)
                    </span>
                  </>
                )}
              </div>

              <div className="flex gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setShowProofModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB] font-semibold text-xs"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={standaloneUploading}
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs disabled:opacity-60 transition"
                >
                  {standaloneUploading ? 'Yükleniyor...' : 'Kanıtı Gönder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Proof Image / PDF Inspection Modal */}
      {inspectProofUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/75 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden border border-[#E5E7EB] shadow-2xl">
            <div className="px-5 py-3.5 bg-white border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between gap-3">
              <span className="font-bold text-sm truncate">{inspectProofUrl.title}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={inspectProofUrl.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={inspectProofUrl.fileName || undefined}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F0FDFA] text-[#0F766E] text-xs font-semibold inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Aç / İndir
                </a>
                <button
                  type="button"
                  onClick={() => setInspectProofUrl(null)}
                  className="p-1.5 rounded-lg bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280] transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#F9FAFB] flex items-center justify-center max-h-[75vh]">
              {isPdfAttachment(inspectProofUrl.url, inspectProofUrl.fileName || inspectProofUrl.title) ? (
                <iframe
                  src={inspectProofUrl.url}
                  title={inspectProofUrl.title}
                  className="w-full h-[65vh] rounded-xl border border-[#E5E7EB] bg-white"
                />
              ) : (
                <img
                  src={inspectProofUrl.url}
                  alt={inspectProofUrl.title}
                  className="max-h-[65vh] object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
      {/* Controlled Delete Confirmation Modal */}
      {confirmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="calisma-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#E5E7EB] shadow-2xl overflow-hidden p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 id="calisma-delete-title" className="font-bold text-base text-[#111827]">
                  {confirmDeleteTarget.kind === 'log'
                    ? 'Çalışma Kaydını Silmek İstiyor musunuz?'
                    : 'Çalışma Kanıtını Silmek İstiyor musunuz?'}
                </h4>
                <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                  <strong>{confirmDeleteTarget.label}</strong> kalıcı olarak silinecektir. Bu işleme bağlı ve başka yerde kullanılmayan depolama dosyaları da temizlenir; kazanılmış XP bakiyeniz değişmez.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E5E7EB]">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition disabled:opacity-60"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
              >
                {deleting ? 'Siliniyor...' : 'Evet, Kalıcı Olarak Sil'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
