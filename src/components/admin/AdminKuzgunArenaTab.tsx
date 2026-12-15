import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Database,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Unlock,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { AdminManagedProfile } from '../../types';
import {
  AiGeneratedQuestionCandidate,
  DEFAULT_KUZGUN_ARENA_SETTINGS,
  KUZGUN_SOURCE_META,
  KUZGUN_SUBJECT_MAP,
  KUZGUN_SUBJECTS,
  KuzgunArenaQuestion,
  KuzgunArenaSettings,
  KuzgunDifficulty,
  KuzgunDuelRecord,
  KuzgunExamTrack,
  KuzgunQuestionCount,
  KuzgunQuestionSourceType,
  KuzgunRepetitionPolicy,
  KuzgunSecondsPerQuestion,
  KuzgunSubjectId,
  parseBulkQuestionsText,
} from '../../config/kuzgunArenaConfig';

interface AdminKuzgunArenaTabProps {
  allProfiles: AdminManagedProfile[];
}

interface AdminArenaPayload {
  ok: boolean;
  error?: string;
  settings: KuzgunArenaSettings;
  questions: KuzgunArenaQuestion[];
  duels: KuzgunDuelRecord[];
  kpis: {
    totalDuels: number;
    completedCount: number;
    pendingCount: number;
    rejectedOrExpiredCount: number;
    totalXpVolume: number;
    totalQuestions: number;
    activeQuestions: number;
  };
}

const SOURCE_TYPES = Object.keys(KUZGUN_SOURCE_META) as KuzgunQuestionSourceType[];
const EXAM_TRACKS: KuzgunExamTrack[] = ['YKS', 'LGS', 'KPSS', 'GENEL'];
const DIFFICULTIES: KuzgunDifficulty[] = ['Kolay', 'Orta', 'Zor'];

const SAMPLE_BULK_JSON = JSON.stringify(
  [
    {
      exam_track: 'YKS',
      subject: 'tarih',
      source_type: 'ADMIN_UPLOADED_AUTHORIZED',
      difficulty: 'Orta',
      kazanim_tag: 'MEB Tarih 12 · Millî Mücadele',
      question_text: 'Büyük Taarruz ve Başkomutanlık Meydan Muharebesi hangi tarihte başlamıştır?',
      options: [
        '19 Mayıs 1919',
        '23 Nisan 1920',
        '26 Ağustos 1922',
        '24 Temmuz 1923',
        '29 Ekim 1923',
      ],
      correct_index: 2,
      short_explanation: 'Büyük Taarruz 26 Ağustos 1922’de Afyon Kocatepe’den başlatılmıştır.',
    },
  ],
  null,
  2
);

export function AdminKuzgunArenaTab({ allProfiles }: AdminKuzgunArenaTabProps) {
  const [subTab, setSubTab] = useState<'settings' | 'questions' | 'duels'>('settings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [settings, setSettings] = useState<KuzgunArenaSettings>(DEFAULT_KUZGUN_ARENA_SETTINGS);
  const [stakesText, setStakesText] = useState('0, 25, 50, 100, 250');
  const [maxStakeInput, setMaxStakeInput] = useState<string>('');
  const [questions, setQuestions] = useState<KuzgunArenaQuestion[]>([]);
  const [duels, setDuels] = useState<KuzgunDuelRecord[]>([]);
  const [kpis, setKpis] = useState<AdminArenaPayload['kpis']>({
    totalDuels: 0,
    completedCount: 0,
    pendingCount: 0,
    rejectedOrExpiredCount: 0,
    totalXpVolume: 0,
    totalQuestions: 0,
    activeQuestions: 0,
  });

  // Question filters
  const [qSearch, setQSearch] = useState('');
  const [qSubjectFilter, setQSubjectFilter] = useState<string>('ALL');
  const [qTrackFilter, setQTrackFilter] = useState<string>('ALL');
  const [qSourceFilter, setQSourceFilter] = useState<string>('ALL');
  const [qDiffFilter, setQDiffFilter] = useState<string>('ALL');
  const [qActiveFilter, setQActiveFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Single question form
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [qFormOpen, setQFormOpen] = useState(false);
  const [qFormTrack, setQFormTrack] = useState<KuzgunExamTrack>('YKS');
  const [qFormSubject, setQFormSubject] = useState<KuzgunSubjectId>('tarih');
  const [qFormSource, setQFormSource] = useState<KuzgunQuestionSourceType>('MAHAFAZA_ORIGINAL');
  const [qFormDiff, setQFormDiff] = useState<KuzgunDifficulty>('Orta');
  const [qFormKazanim, setQFormKazanim] = useState('MEB Kazanım Uyumlu');
  const [qFormText, setQFormText] = useState('');
  const [qFormOptions, setQFormOptions] = useState<string[]>(['', '', '', '', '']);
  const [qFormCorrectIdx, setQFormCorrectIdx] = useState(0);
  const [qFormExplanation, setQFormExplanation] = useState('');
  const [qFormActive, setQFormActive] = useState(true);

  // Bulk import state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkPreview, setBulkPreview] = useState<ReturnType<typeof parseBulkQuestionsText> | null>(
    null
  );

  // Gemini AI Question Generator state (preview & approval required)
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiTrack, setAiTrack] = useState<KuzgunExamTrack>('YKS');
  const [aiSubject, setAiSubject] = useState<KuzgunSubjectId>('tarih');
  const [aiTopic, setAiTopic] = useState('');
  const [aiDifficulty, setAiDifficulty] = useState<KuzgunDifficulty>('Orta');
  const [aiCount, setAiCount] = useState<10 | 20 | 30>(10);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCandidates, setAiCandidates] = useState<AiGeneratedQuestionCandidate[]>([]);
  const [aiSelectedIds, setAiSelectedIds] = useState<Set<string>>(new Set());
  const [aiRejectedCount, setAiRejectedCount] = useState(0);
  const [aiEditingTempId, setAiEditingTempId] = useState<string | null>(null);
  const [aiApproving, setAiApproving] = useState(false);

  // Duel & Moderation filters
  const [duelStatusFilter, setDuelStatusFilter] = useState<string>('ALL');
  const [studentModSearch, setStudentModSearch] = useState('');

  const getToken = useCallback(async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    const token = await getToken();
    if (!token) {
      setFeedback({ type: 'error', text: 'Süper Yönetici oturumu doğrulanamadı.' });
      setLoading(false);
      return;
    }
    try {
      const resp = await fetch('/api/admin/kuzgun-arena', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await resp.json().catch(() => null)) as AdminArenaPayload | null;
      if (!resp.ok || !json?.ok) {
        setFeedback({
          type: 'error',
          text: json?.error || 'Kuzgun Arenası yönetim verileri yüklenemedi.',
        });
      } else {
        setSettings(json.settings);
        setStakesText(json.settings.allowedStakeOptions.join(', '));
        setMaxStakeInput(
          json.settings.maxStakeXp === null || json.settings.maxStakeXp === undefined
            ? ''
            : String(json.settings.maxStakeXp)
        );
        setQuestions(json.questions || []);
        setDuels(json.duels || []);
        setKpis(json.kpis);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Sunucuya erişilemedi.' });
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSettings = async () => {
    setSaving(true);
    setFeedback(null);
    const token = await getToken();
    if (!token) {
      setSaving(false);
      return;
    }

    const parsedStakes = stakesText
      .split(/[,;\s]+/)
      .map((s) => Math.floor(Number(s.trim())))
      .filter((n) => Number.isFinite(n) && n >= 0);

    const trimmedMaxStake = maxStakeInput.trim();
    const resolvedMaxStakeXp: number | null =
      trimmedMaxStake === ''
        ? null
        : Number.isFinite(Number(trimmedMaxStake)) && Number(trimmedMaxStake) >= 0
        ? Math.floor(Number(trimmedMaxStake))
        : null;

    try {
      const resp = await fetch('/api/admin/kuzgun-arena/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          settings: {
            ...settings,
            maxStakeXp: resolvedMaxStakeXp,
            allowedStakeOptions: parsedStakes.length > 0 ? parsedStakes : [0, 25, 50, 100, 250],
          },
        }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Ayarlar kaydedilemedi.' });
      } else {
        setSettings(json.settings);
        setStakesText(json.settings.allowedStakeOptions.join(', '));
        setMaxStakeInput(
          json.settings.maxStakeXp === null || json.settings.maxStakeXp === undefined
            ? ''
            : String(json.settings.maxStakeXp)
        );
        setFeedback({
          type: 'success',
          text: 'Kuzgun Arenası ayarları, tekrar politikası ve ekonomi kuralları güncellendi.',
        });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Ayar kaydı sırasında bağlantı hatası.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleQuestionCount = (count: KuzgunQuestionCount) => {
    setSettings((prev) => {
      const exists = prev.allowedQuestionCounts.includes(count);
      const next = exists
        ? prev.allowedQuestionCounts.filter((c) => c !== count)
        : [...prev.allowedQuestionCounts, count].sort((a, b) => a - b);
      return {
        ...prev,
        allowedQuestionCounts: next.length > 0 ? next : [count],
      };
    });
  };

  const toggleSeconds = (sec: KuzgunSecondsPerQuestion) => {
    setSettings((prev) => {
      const exists = prev.allowedSecondsPerQuestion.includes(sec);
      const next = exists
        ? prev.allowedSecondsPerQuestion.filter((s) => s !== sec)
        : [...prev.allowedSecondsPerQuestion, sec].sort((a, b) => a - b);
      return {
        ...prev,
        allowedSecondsPerQuestion: next.length > 0 ? next : [sec],
      };
    });
  };

  const toggleSubject = (subj: KuzgunSubjectId) => {
    setSettings((prev) => {
      const exists = prev.activeSubjects.includes(subj);
      const next = exists
        ? prev.activeSubjects.filter((s) => s !== subj)
        : [...prev.activeSubjects, subj];
      return {
        ...prev,
        activeSubjects: next.length > 0 ? next : [subj],
      };
    });
  };

  const openNewQuestionForm = () => {
    setEditingQuestionId(null);
    setQFormTrack('YKS');
    setQFormSubject('tarih');
    setQFormSource('MAHAFAZA_ORIGINAL');
    setQFormDiff('Orta');
    setQFormKazanim('MEB Kazanım Uyumlu');
    setQFormText('');
    setQFormOptions(['', '', '', '', '']);
    setQFormCorrectIdx(0);
    setQFormExplanation('');
    setQFormActive(true);
    setQFormOpen(true);
  };

  const openEditQuestionForm = (q: KuzgunArenaQuestion) => {
    setEditingQuestionId(q.id);
    setQFormTrack(q.exam_track);
    setQFormSubject(q.subject);
    setQFormSource(q.source_type);
    setQFormDiff(q.difficulty);
    setQFormKazanim(q.kazanim_tag);
    setQFormText(q.question_text);
    const padded = [...q.options];
    while (padded.length < (q.exam_track === 'LGS' ? 4 : 5)) padded.push('');
    setQFormOptions(padded);
    setQFormCorrectIdx(q.correct_index);
    setQFormExplanation(q.short_explanation);
    setQFormActive(q.active);
    setQFormOpen(true);
  };

  const handleSaveSingleQuestion = async () => {
    setSaving(true);
    setFeedback(null);
    const token = await getToken();
    if (!token) {
      setSaving(false);
      return;
    }

    const trimmedOptions = qFormOptions
      .slice(0, qFormTrack === 'LGS' ? 4 : 5)
      .map((o) => o.trim())
      .filter(Boolean);

    const payload = {
      exam_track: qFormTrack,
      subject: qFormSubject,
      source_type: qFormSource,
      difficulty: qFormDiff,
      kazanim_tag: qFormKazanim.trim(),
      question_text: qFormText.trim(),
      options: trimmedOptions,
      correct_index: qFormCorrectIdx,
      short_explanation: qFormExplanation.trim(),
      active: qFormActive,
    };

    try {
      const endpoint = editingQuestionId
        ? `/api/admin/kuzgun-arena/questions/${encodeURIComponent(editingQuestionId)}`
        : '/api/admin/kuzgun-arena/questions';
      const resp = await fetch(endpoint, {
        method: editingQuestionId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Soru kaydedilemedi.' });
      } else {
        setQFormOpen(false);
        setFeedback({
          type: 'success',
          text: editingQuestionId ? 'Soru güncellendi.' : 'Yeni soru bankaya eklendi.',
        });
        await loadData();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Soru kaydedilirken hata oluştu.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleQuestionActive = async (q: KuzgunArenaQuestion) => {
    const token = await getToken();
    if (!token) return;
    try {
      const resp = await fetch(`/api/admin/kuzgun-arena/questions/${encodeURIComponent(q.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !q.active }),
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.ok) {
        setQuestions((prev) => prev.map((item) => (item.id === q.id ? json.question : item)));
      }
    } catch {
      // ignore
    }
  };

  const handlePreviewBulk = () => {
    const existingTexts = new Set(questions.map((q) => q.question_text));
    const parsed = parseBulkQuestionsText(bulkRawText, existingTexts);
    setBulkPreview(parsed);
  };

  const handleConfirmBulkImport = async () => {
    setSaving(true);
    setFeedback(null);
    const token = await getToken();
    if (!token) {
      setSaving(false);
      return;
    }
    try {
      const resp = await fetch('/api/admin/kuzgun-arena/questions/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rawText: bulkRawText }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Toplu içe aktarma başarısız.' });
      } else {
        setBulkRawText('');
        setBulkPreview(null);
        setBulkOpen(false);
        setFeedback({
          type: 'success',
          text: `${json.importedCount} yeni soru başarıyla eklendi (${json.duplicateCount || 0} mükerrer atlandı).`,
        });
        await loadData();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Toplu içe aktarma sırasında bağlantı hatası.' });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateAiQuestions = async () => {
    setAiGenerating(true);
    setAiError(null);
    setAiCandidates([]);
    setAiSelectedIds(new Set());
    setAiRejectedCount(0);
    setAiEditingTempId(null);

    const token = await getToken();
    if (!token) {
      setAiError('Süper Yönetici oturumu doğrulanamadı.');
      setAiGenerating(false);
      return;
    }

    try {
      const resp = await fetch('/api/admin/kuzgun/generate-questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          examTrack: aiTrack,
          subject: aiSubject,
          topic: aiTopic.trim(),
          difficulty: aiDifficulty,
          count: aiCount,
        }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setAiError(json?.error || 'Gemini AI ile soru üretilemedi.');
        return;
      }
      const list = (Array.isArray(json.candidates) ? json.candidates : []) as AiGeneratedQuestionCandidate[];
      setAiCandidates(list);
      setAiRejectedCount(Number(json.rejectedCount || 0));
      // Pre-select valid non-duplicate candidates for quick approval; admin still must review & click Approve
      setAiSelectedIds(
        new Set(list.filter((c) => !c.isDuplicate).map((c) => c.tempId))
      );
    } catch {
      setAiError('Gemini AI sunucusuna bağlanılamadı.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleRejectAiCandidate = (tempId: string) => {
    setAiCandidates((prev) => prev.filter((c) => c.tempId !== tempId));
    setAiSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(tempId);
      return next;
    });
    if (aiEditingTempId === tempId) {
      setAiEditingTempId(null);
    }
  };

  const handleUpdateAiCandidate = (
    tempId: string,
    patch: Partial<AiGeneratedQuestionCandidate>
  ) => {
    setAiCandidates((prev) =>
      prev.map((c) => (c.tempId === tempId ? { ...c, ...patch, source_type: 'MAHAFAZA_ORIGINAL' } : c))
    );
  };

  const handleApproveAiCandidates = async () => {
    const selected = aiCandidates.filter((c) => aiSelectedIds.has(c.tempId));
    if (selected.length === 0) {
      setAiError('Havuza eklemek için en az 1 soru seçmelisiniz.');
      return;
    }
    setAiApproving(true);
    setAiError(null);
    const token = await getToken();
    if (!token) {
      setAiError('Süper Yönetici oturumu doğrulanamadı.');
      setAiApproving(false);
      return;
    }
    try {
      const resp = await fetch('/api/admin/kuzgun-arena/questions/bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          enforceOriginalSource: true,
          approvedCandidates: selected.map((c) => ({
            exam_track: c.exam_track,
            subject: c.subject,
            source_type: 'MAHAFAZA_ORIGINAL',
            difficulty: c.difficulty,
            kazanim_tag: c.kazanim_tag,
            question_text: c.question_text,
            options: c.options,
            correct_index: c.correct_index,
            short_explanation: c.short_explanation,
            active: true,
          })),
        }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setAiError(json?.error || 'Onaylanan sorular havuza eklenemedi.');
        return;
      }
      setAiModalOpen(false);
      setAiCandidates([]);
      setAiSelectedIds(new Set());
      setFeedback({
        type: 'success',
        text: `${json.importedCount} adet AI üretimi Mahfaza Özgün Sorusu onaylanarak soru havuzuna eklendi${
          json.duplicateCount ? ` (${json.duplicateCount} mükerrer atlandı)` : ''
        }.`,
      });
      await loadData();
    } catch {
      setAiError('Sorular havuza eklenirken bağlantı hatası oluştu.');
    } finally {
      setAiApproving(false);
    }
  };

  const handleCancelDuel = async (duelId: string) => {
    const token = await getToken();
    if (!token) return;
    setFeedback(null);
    try {
      const resp = await fetch(`/api/admin/kuzgun-arena/duels/${encodeURIComponent(duelId)}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Düello iptal edilemedi.' });
      } else {
        setFeedback({ type: 'success', text: 'Düello iptal edildi (0 XP değişikliği).' });
        await loadData();
      }
    } catch {
      setFeedback({ type: 'error', text: 'İptal işlemi başarısız.' });
    }
  };

  const handleToggleUserRestriction = async (userId: string, currentlyRestricted: boolean) => {
    const token = await getToken();
    if (!token) return;
    setFeedback(null);
    try {
      const resp = await fetch(
        `/api/admin/kuzgun-arena/users/${encodeURIComponent(userId)}/restrict`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ restricted: !currentlyRestricted }),
        }
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.ok) {
        setFeedback({ type: 'error', text: json?.error || 'Kısıtlama durumu güncellenemedi.' });
      } else {
        setSettings(json.settings);
        setFeedback({
          type: 'success',
          text: !currentlyRestricted
            ? 'Öğrencinin Kuzgun Arenası erişimi kısıtlandı.'
            : 'Öğrencinin Kuzgun Arenası erişimi yeniden açıldı.',
        });
      }
    } catch {
      setFeedback({ type: 'error', text: 'İşlem sırasında bağlantı hatası.' });
    }
  };

  const filteredQuestions = useMemo(() => {
    const qLower = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (qSubjectFilter !== 'ALL' && q.subject !== qSubjectFilter) return false;
      if (qTrackFilter !== 'ALL' && q.exam_track !== qTrackFilter) return false;
      if (qSourceFilter !== 'ALL' && q.source_type !== qSourceFilter) return false;
      if (qDiffFilter !== 'ALL' && q.difficulty !== qDiffFilter) return false;
      if (qActiveFilter === 'ACTIVE' && !q.active) return false;
      if (qActiveFilter === 'INACTIVE' && q.active) return false;
      if (
        qLower &&
        !q.question_text.toLowerCase().includes(qLower) &&
        !q.kazanim_tag.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [questions, qSearch, qSubjectFilter, qTrackFilter, qSourceFilter, qDiffFilter, qActiveFilter]);

  const filteredDuels = useMemo(() => {
    if (duelStatusFilter === 'ALL') return duels;
    return duels.filter((d) => d.status === duelStatusFilter);
  }, [duels, duelStatusFilter]);

  const studentProfiles = useMemo(() => {
    const q = studentModSearch.trim().toLowerCase();
    return allProfiles
      .filter((p) => p.role === 'student')
      .filter(
        (p) =>
          !q ||
          (p.full_name || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [allProfiles, studentModSearch]);

  return (
    <div className="space-y-6">
      {/* Başlık & Alt Sekmeler */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#5B21B6]">
            Süper Yönetici · Kuzgun Arenası Kontrol Merkezi
          </div>
          <h2 className="text-xl font-black text-[#0F172A] flex items-center gap-2 mt-0.5">
            <Swords className="w-5 h-5 text-[#5B21B6]" />
            <span>Kuzgun Arenası Yönetimi</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Aynı koç grubu 1v1 düello kurallarını, MEB/MEBİ uyumlu soru bankasını ve canlı
            moderasyonu yönetin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-2xl bg-[#F7F8FC] border border-slate-200">
            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'settings'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Ayarlar &amp; Ekonomi</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('questions')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'questions'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Soru Bankası ({kpis.activeQuestions})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('duels')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'duels'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Canlı Düellolar &amp; Moderasyon</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yenile</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs font-bold border flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ======================================================================== */}
      {/* SUB-TAB 1: AYARLAR & EKONOMİ                                             */}
      {/* ======================================================================== */}
      {subTab === 'settings' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-6">
          {/* Global Anahtar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <div className="text-sm font-black text-[#0F172A]">
                Kuzgun Arenası Global Durumu
              </div>
              <div className="text-xs text-slate-500">
                Pasif yapıldığında öğrenciler yeni düello başlatamaz ve mevcut davetler beklemeye
                alınır.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSettings((prev) => ({ ...prev, enabled: !prev.enabled }))}
              className={`min-h-[42px] px-5 py-2 rounded-xl text-xs font-black transition ${
                settings.enabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
            >
              {settings.enabled ? 'Aktif (Yayında)' : 'Pasif (Bakımda)'}
            </button>
          </div>

          {/* Seçim Modları, Soru Sayıları, Süreler */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-4 rounded-2xl bg-[#F7F8FC] border border-slate-200 space-y-3">
              <div className="text-xs font-black text-[#0F172A]">Kategori Seçim Modları</div>
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.allowManualSelection}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, allowManualSelection: e.target.checked }))
                  }
                />
                <span>Manuel Ders Seçimi</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.allowWheelSelection}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, allowWheelSelection: e.target.checked }))
                  }
                />
                <span>Çark ile Rastgele Seçim</span>
              </label>
            </div>

            <div className="p-4 rounded-2xl bg-[#F7F8FC] border border-slate-200 space-y-3">
              <div className="text-xs font-black text-[#0F172A]">İzin Verilen Soru Sayıları</div>
              <div className="flex flex-wrap gap-2">
                {([7, 14, 21] as KuzgunQuestionCount[]).map((cnt) => {
                  const active = settings.allowedQuestionCounts.includes(cnt);
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => toggleQuestionCount(cnt)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {cnt} Soru
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#F7F8FC] border border-slate-200 space-y-3">
              <div className="text-xs font-black text-[#0F172A]">Soru Başına Süre Seçenekleri</div>
              <div className="flex flex-wrap gap-2">
                {([20, 40] as KuzgunSecondsPerQuestion[]).map((sec) => {
                  const active = settings.allowedSecondsPerQuestion.includes(sec);
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => toggleSeconds(sec)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'bg-[#0F172A] text-white border-[#0F172A]'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {sec} Saniye
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Adil Soru Rotasyonu & Tekrar Politikası */}
          <div className="p-5 rounded-2xl bg-[#F7F8FC] border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-[#0F172A]">
                  Adil Soru Rotasyonu ve Tekrar Politikası
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tek oyuncunun daha önce gördüğü sorular diğer oyuncuya karşı adalet gereği asla
                  seçilmez. Tekrar süresi yalnızca HER İKİ oyuncunun da gördüğü sorular için
                  uygulanır.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() =>
                  setSettings((p) => ({
                    ...p,
                    repetitionPolicy: 'ALLOW_REPEAT_AFTER_DAYS' as KuzgunRepetitionPolicy,
                  }))
                }
                className={`p-3.5 rounded-xl border text-left transition ${
                  settings.repetitionPolicy === 'ALLOW_REPEAT_AFTER_DAYS'
                    ? 'bg-white border-[#5B21B6] ring-2 ring-[#5B21B6]/15'
                    : 'bg-white/60 border-slate-200 hover:bg-white'
                }`}
              >
                <div className="text-xs font-black text-[#0F172A]">
                  Bekleme Süresi Sonrası Tekrar (Önerilen)
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Öncelik 1: İki oyuncunun da görmediği sorular. Yeterli yeni soru yoksa, ikisinin
                  de bekleme süresini aşan ortak soruları kullanılır.
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setSettings((p) => ({
                    ...p,
                    repetitionPolicy: 'STRICT_NO_REPEAT' as KuzgunRepetitionPolicy,
                  }))
                }
                className={`p-3.5 rounded-xl border text-left transition ${
                  settings.repetitionPolicy === 'STRICT_NO_REPEAT'
                    ? 'bg-white border-[#5B21B6] ring-2 ring-[#5B21B6]/15'
                    : 'bg-white/60 border-slate-200 hover:bg-white'
                }`}
              >
                <div className="text-xs font-black text-[#0F172A]">
                  Kesinlikle Tekrarsız (Strict)
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Yalnızca iki oyuncunun da daha önce hiç görmediği sorular seçilir. Yeni soru
                  yetmezse düello başlatılmaz.
                </div>
              </button>

              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Tekrar Bekleme Süresi (Gün)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={settings.repetitionPolicy !== 'ALLOW_REPEAT_AFTER_DAYS'}
                  value={settings.repetitionCooldownDays}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      repetitionCooldownDays: Math.max(
                        1,
                        Math.min(365, Math.floor(Number(e.target.value) || 30))
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 text-xs font-bold text-[#0F172A] tabular-nums"
                />
                <div className="text-[10px] text-slate-500">Varsayılan: 30 gün</div>
              </div>
            </div>
          </div>

          {/* Ekonomi & Serbest XP Bahsi & Anti-Farming Limitleri */}
          <div className="space-y-3">
            <label className="inline-flex items-center gap-2.5 text-xs font-bold text-[#0F172A] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowCustomStake}
                onChange={(e) =>
                  setSettings((p) => ({ ...p, allowCustomStake: e.target.checked }))
                }
              />
              <span>
                Serbest / Öğrenci Tanımlı XP Bahsine İzin Ver (öğrenciler bakiyeleri dahilinde
                istedikleri XP tutarını girebilir)
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Hızlı Bahis Kısayolları
                </label>
                <input
                  type="text"
                  value={stakesText}
                  onChange={(e) => setStakesText(e.target.value)}
                  placeholder="0, 25, 50, 100, 250"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#0F172A] tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Maksimum Bahis (Boş = Limitsiz)
                </label>
                <input
                  type="number"
                  min={0}
                  value={maxStakeInput}
                  onChange={(e) => setMaxStakeInput(e.target.value)}
                  placeholder="Limitsiz (bakiye sınırı)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#0F172A] tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Günlük Ödüllü Limit
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={settings.dailyStakedDuelLimit}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      dailyStakedDuelLimit: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#0F172A] tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Aynı Rakip Günlük Limit
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={settings.dailySameOpponentStakedLimit}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      dailySameOpponentStakedLimit: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#0F172A] tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Davet Süresi (Saat)
                </label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={settings.inviteExpiryHours}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      inviteExpiryHours: Math.max(1, Number(e.target.value) || 24),
                    }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#0F172A] tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Aktif Ders Kategorileri */}
          <div className="space-y-2.5">
            <div className="text-xs font-black text-[#0F172A]">Aktif Ders Kategorileri</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {KUZGUN_SUBJECTS.map((subj) => {
                const active = settings.activeSubjects.includes(subj.id);
                const count = questions.filter((q) => q.active && q.subject === subj.id).length;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => toggleSubject(subj.id)}
                    className={`p-3 rounded-2xl border text-left transition ${
                      active
                        ? 'bg-[#5B21B6]/10 border-[#5B21B6] text-[#0F172A]'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{subj.label}</div>
                    <div className="text-[11px] mt-0.5 tabular-nums">
                      {active ? 'Aktif' : 'Pasif'} · {count} soru
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSettings()}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-black inline-flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* SUB-TAB 2: SORU BANKASI (MEB / MEBİ UYUMLU)                              */}
      {/* ======================================================================== */}
      {subTab === 'questions' && (
        <div className="space-y-5">
          {/* Üst Araç Çubuğu & Filtreler */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Soru metni veya kazanım etiketi ara..."
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-[#0F172A]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAiModalOpen(true);
                    setAiError(null);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#5B21B6] to-[#4338CA] hover:opacity-95 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Yeni Soru Üret (AI)</span>
                </button>
                <button
                  type="button"
                  onClick={openNewQuestionForm}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tekli Soru Ekle</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkOpen((v) => !v);
                    setBulkPreview(null);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  <span>Toplu Soru Yükle (JSON / CSV)</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <select
                value={qSubjectFilter}
                onChange={(e) => setQSubjectFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F7F8FC] font-semibold"
              >
                <option value="ALL">Tüm Dersler</option>
                {KUZGUN_SUBJECTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={qTrackFilter}
                onChange={(e) => setQTrackFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F7F8FC] font-semibold"
              >
                <option value="ALL">Tüm Sınavlar</option>
                {EXAM_TRACKS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={qSourceFilter}
                onChange={(e) => setQSourceFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F7F8FC] font-semibold"
              >
                <option value="ALL">Tüm Kaynaklar</option>
                {SOURCE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {KUZGUN_SOURCE_META[st].label}
                  </option>
                ))}
              </select>
              <select
                value={qDiffFilter}
                onChange={(e) => setQDiffFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F7F8FC] font-semibold"
              >
                <option value="ALL">Tüm Zorluklar</option>
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={qActiveFilter}
                onChange={(e) => setQActiveFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F7F8FC] font-semibold"
              >
                <option value="ALL">Aktif &amp; Pasif</option>
                <option value="ACTIVE">Sadece Aktif</option>
                <option value="INACTIVE">Sadece Pasif</option>
              </select>
            </div>
          </div>

          {/* Toplu Soru Yükle Paneli */}
          {bulkOpen && (
            <div className="bg-white rounded-3xl border border-[#5B21B6]/30 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-[#0F172A]">
                    Toplu Soru İçe Aktar (JSON veya CSV Yapıştır)
                  </h3>
                  <p className="text-xs text-slate-500">
                    CSV başlıkları: exam_track,subject,source_type,difficulty,kazanim_tag,question_text,option_a,option_b,option_c,option_d,option_e,correct_index,short_explanation
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkRawText(SAMPLE_BULK_JSON)}
                  className="text-xs font-bold text-[#5B21B6] hover:underline"
                >
                  Örnek JSON Doldur
                </button>
              </div>

              <textarea
                rows={7}
                value={bulkRawText}
                onChange={(e) => {
                  setBulkRawText(e.target.value);
                  setBulkPreview(null);
                }}
                placeholder="JSON dizisi ([...]) veya CSV satırlarını buraya yapıştırın..."
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-[#F7F8FC] font-mono text-xs text-[#0F172A]"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handlePreviewBulk}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A]"
                >
                  Doğrula &amp; Önizle
                </button>
                {bulkPreview && bulkPreview.validQuestions.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleConfirmBulkImport()}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                  >
                    {saving
                      ? 'İçe Aktarılıyor...'
                      : `${bulkPreview.validQuestions.length} Geçerli Soruyu İçe Aktar`}
                  </button>
                )}
              </div>

              {bulkPreview && (
                <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 space-y-2 text-xs">
                  <div className="font-bold text-[#0F172A] tabular-nums">
                    Geçerli: {bulkPreview.validQuestions.length} · Mükerrer Atlanan:{' '}
                    {bulkPreview.duplicateCount} · Hatalı Satır: {bulkPreview.errors.length}
                  </div>
                  {bulkPreview.errors.slice(0, 6).map((err, i) => (
                    <div key={i} className="text-rose-700">
                      Satır {err.row}: {err.reason}
                    </div>
                  ))}
                  {bulkPreview.validQuestions.slice(0, 3).map((q, i) => (
                    <div key={i} className="text-slate-700 border-t border-slate-200 pt-1.5">
                      <strong>[{q.exam_track} · {KUZGUN_SUBJECT_MAP[q.subject]?.shortLabel}]</strong>{' '}
                      {q.question_text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tekli Soru Ekle / Düzenle Formu */}
          {qFormOpen && (
            <div className="bg-white rounded-3xl border border-slate-300 p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#0F172A]">
                  {editingQuestionId ? 'Soruyu Düzenle' : 'Yeni Soru Ekle'}
                </h3>
                <button type="button" onClick={() => setQFormOpen(false)}>
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <select
                  value={qFormTrack}
                  onChange={(e) => {
                    const next = e.target.value as KuzgunExamTrack;
                    setQFormTrack(next);
                    if (next === 'LGS' && qFormCorrectIdx > 3) setQFormCorrectIdx(0);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 font-semibold"
                >
                  {EXAM_TRACKS.map((t) => (
                    <option key={t} value={t}>
                      Sınav: {t}
                    </option>
                  ))}
                </select>
                <select
                  value={qFormSubject}
                  onChange={(e) => setQFormSubject(e.target.value as KuzgunSubjectId)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 font-semibold"
                >
                  {KUZGUN_SUBJECTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      Ders: {s.label}
                    </option>
                  ))}
                </select>
                <select
                  value={qFormSource}
                  onChange={(e) => setQFormSource(e.target.value as KuzgunQuestionSourceType)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 font-semibold"
                >
                  {SOURCE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {KUZGUN_SOURCE_META[st].label}
                    </option>
                  ))}
                </select>
                <select
                  value={qFormDiff}
                  onChange={(e) => setQFormDiff(e.target.value as KuzgunDifficulty)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 font-semibold"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      Zorluk: {d}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={qFormKazanim}
                onChange={(e) => setQFormKazanim(e.target.value)}
                placeholder="Kazanım etiketi (Örn: MEB Tarih 12 · Kurtuluş Savaşı)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold"
              />

              <textarea
                rows={3}
                value={qFormText}
                onChange={(e) => setQFormText(e.target.value)}
                placeholder="Soru metnini yazın..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Array.from({ length: qFormTrack === 'LGS' ? 4 : 5 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="qFormCorrect"
                      checked={qFormCorrectIdx === idx}
                      onChange={() => setQFormCorrectIdx(idx)}
                      aria-label={`Doğru şık ${['A', 'B', 'C', 'D', 'E'][idx]}`}
                    />
                    <span className="text-xs font-black text-[#0F172A] w-5">
                      {['A', 'B', 'C', 'D', 'E'][idx]}
                    </span>
                    <input
                      type="text"
                      value={qFormOptions[idx] || ''}
                      onChange={(e) => {
                        const copy = [...qFormOptions];
                        copy[idx] = e.target.value;
                        setQFormOptions(copy);
                      }}
                      placeholder={`${['A', 'B', 'C', 'D', 'E'][idx]} seçeneği`}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                ))}
              </div>

              <input
                type="text"
                value={qFormExplanation}
                onChange={(e) => setQFormExplanation(e.target.value)}
                placeholder="Kısa çözüm açıklaması (isteğe bağlı)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs"
              />

              <div className="flex items-center justify-between pt-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={qFormActive}
                    onChange={(e) => setQFormActive(e.target.checked)}
                  />
                  <span>Soru aktif (düellolarda seçilebilir)</span>
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSingleQuestion()}
                  className="px-5 py-2.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-black"
                >
                  {saving ? 'Kaydediliyor...' : 'Soruyu Kaydet'}
                </button>
              </div>
            </div>
          )}

          {/* Soru Listesi */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold text-slate-600 tabular-nums">
              Gösterilen: {filteredQuestions.length} / {questions.length} soru
            </div>
            <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {filteredQuestions.slice(0, 80).map((q) => {
                const src = KUZGUN_SOURCE_META[q.source_type];
                const subj = KUZGUN_SUBJECT_MAP[q.subject];
                return (
                  <div
                    key={q.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      !q.active ? 'opacity-55 bg-slate-50' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="text-[#5B21B6]">{subj?.label || q.subject}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-[#0F172A]">{q.exam_track}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{q.difficulty}</span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            src?.isOfficialVerified ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {src?.isOfficialVerified && <ShieldCheck className="w-3 h-3" />}
                          {src?.label}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-[#0F172A]">
                        {q.question_text}
                      </p>
                      <div className="text-[11px] text-slate-500">
                        Kazanım: {q.kazanim_tag} · Doğru:{' '}
                        <strong className="text-emerald-700">
                          {['A', 'B', 'C', 'D', 'E'][q.correct_index]} ({q.options[q.correct_index]})
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditQuestionForm(q)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Düzenle</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleQuestionActive(q)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                          q.active
                            ? 'border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                            : 'border-emerald-200 text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                        }`}
                      >
                        {q.active ? 'Pasifleştir' : 'Aktifleştir'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {/* Gemini AI Soru Üretici & Onay Önizleme Modalı */}
          {aiModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Gemini AI Soru Üretici"
              className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            >
              <div className="bg-white rounded-3xl border border-slate-200 max-w-4xl w-full p-6 space-y-5 shadow-2xl my-6 max-h-[90vh] flex flex-col">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 shrink-0">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B21B6]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Süper Yönetici · Tek Tıkla Gemini AI Soru Üreticisi</span>
                    </div>
                    <h3 className="text-lg font-black text-[#0F172A] mt-0.5">
                      MEB Kazanım Uyumlu Yeni Soru Üret &amp; Onayla
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Üretilen sorular doğrudan canlı havuza eklenmez; önizleyebilir,
                      düzenleyebilir, reddedebilir ve onayladıklarınızı{' '}
                      <strong className="text-[#0F172A]">Mahfaza Özgün Sorusu</strong> olarak
                      ekleyebilirsiniz.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={aiGenerating || aiApproving}
                    onClick={() => setAiModalOpen(false)}
                    className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
                    aria-label="Kapat"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Üretim Parametreleri */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 shrink-0 text-xs">
                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Sınav Türü</label>
                    <select
                      value={aiTrack}
                      disabled={aiGenerating}
                      onChange={(e) => setAiTrack(e.target.value as KuzgunExamTrack)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F7F8FC] font-bold text-[#0F172A]"
                    >
                      {EXAM_TRACKS.map((t) => (
                        <option key={t} value={t}>
                          {t} ({t === 'LGS' ? '4 Şık' : '5 Şık'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Ders</label>
                    <select
                      value={aiSubject}
                      disabled={aiGenerating}
                      onChange={(e) => setAiSubject(e.target.value as KuzgunSubjectId)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F7F8FC] font-bold text-[#0F172A]"
                    >
                      {KUZGUN_SUBJECTS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Zorluk</label>
                    <select
                      value={aiDifficulty}
                      disabled={aiGenerating}
                      onChange={(e) => setAiDifficulty(e.target.value as KuzgunDifficulty)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F7F8FC] font-bold text-[#0F172A]"
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-slate-700">Soru Adedi</label>
                    <select
                      value={aiCount}
                      disabled={aiGenerating}
                      onChange={(e) => setAiCount(Number(e.target.value) as 10 | 20 | 30)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-[#F7F8FC] font-bold text-[#0F172A] tabular-nums"
                    >
                      <option value={10}>10 Soru</option>
                      <option value={20}>20 Soru</option>
                      <option value={30}>30 Soru</option>
                    </select>
                  </div>

                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={aiGenerating || aiApproving}
                      onClick={() => void handleGenerateAiQuestions()}
                      className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-50 text-white text-xs font-black inline-flex items-center justify-center gap-1.5"
                    >
                      {aiGenerating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Üretiliyor...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>Gemini ile Üret</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="shrink-0">
                  <input
                    type="text"
                    disabled={aiGenerating}
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="Konu & MEB Kazanım odak açıklaması (isteğe bağlı — örn: Kurtuluş Savaşı Cepheleri, Türev Uygulamaları, Paragrafta Anlam)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#F7F8FC] text-xs font-medium text-[#0F172A]"
                  />
                </div>

                {aiError && (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-bold text-rose-800 flex items-center gap-2 shrink-0">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{aiError}</span>
                  </div>
                )}

                {/* Önizleme ve Onay Listesi */}
                <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                  {aiCandidates.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F7F8FC] p-8 text-center text-xs text-slate-500">
                      {aiGenerating
                        ? 'Gemini AI MEB müfredatına uygun özgün soruları hazırlıyor, lütfen bekleyin...'
                        : 'Parametreleri seçip "Gemini ile Üret" butonuna tıklayın. Üretilen sorular burada inceleme ve onayınız için listelenecektir.'}
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F7F8FC] border border-slate-200 rounded-xl px-4 py-2.5 tabular-nums">
                        <span className="font-bold text-[#0F172A]">
                          Önizleme: {aiCandidates.length} aday soru · Seçili: {aiSelectedIds.size}
                          {aiRejectedCount > 0 ? ` · Biçim dışı elenen: ${aiRejectedCount}` : ''}
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setAiSelectedIds(
                                new Set(
                                  aiCandidates.filter((c) => !c.isDuplicate).map((c) => c.tempId)
                                )
                              )
                            }
                            className="font-bold text-[#5B21B6] hover:underline"
                          >
                            Geçerlileri Seç
                          </button>
                          <button
                            type="button"
                            onClick={() => setAiSelectedIds(new Set())}
                            className="font-bold text-slate-500 hover:underline"
                          >
                            Seçimi Temizle
                          </button>
                        </div>
                      </div>

                      {aiCandidates.map((cand, idx) => {
                        const isSelected = aiSelectedIds.has(cand.tempId);
                        const isEditing = aiEditingTempId === cand.tempId;
                        const letters = ['A', 'B', 'C', 'D', 'E'];

                        return (
                          <div
                            key={cand.tempId}
                            className={`rounded-2xl border p-4 space-y-3 transition ${
                              cand.isDuplicate
                                ? 'border-rose-200 bg-rose-50/40'
                                : cand.isNearDuplicate
                                ? 'border-amber-200 bg-amber-50/40'
                                : isSelected
                                ? 'border-[#5B21B6]/40 bg-white'
                                : 'border-slate-200 bg-slate-50/60 opacity-75'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    setAiSelectedIds((prev) => {
                                      const next = new Set(prev);
                                      if (e.target.checked) next.add(cand.tempId);
                                      else next.delete(cand.tempId);
                                      return next;
                                    });
                                  }}
                                />
                                <span>
                                  #{idx + 1} · {cand.exam_track} ·{' '}
                                  {KUZGUN_SUBJECT_MAP[cand.subject]?.shortLabel} · {cand.difficulty}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                                  Mahfaza Özgün Sorusu
                                </span>
                              </label>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAiEditingTempId(isEditing ? null : cand.tempId)
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>{isEditing ? 'Bitir' : 'Düzenle'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectAiCandidate(cand.tempId)}
                                  className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-[11px] font-bold text-rose-700 inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Reddet</span>
                                </button>
                              </div>
                            </div>

                            {(cand.isDuplicate || cand.isNearDuplicate) && cand.duplicateReason && (
                              <div
                                className={`rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-1.5 ${
                                  cand.isDuplicate
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{cand.duplicateReason}</span>
                              </div>
                            )}

                            {isEditing ? (
                              <div className="space-y-2.5 pt-1 text-xs">
                                <input
                                  type="text"
                                  value={cand.kazanim_tag}
                                  onChange={(e) =>
                                    handleUpdateAiCandidate(cand.tempId, {
                                      kazanim_tag: e.target.value,
                                    })
                                  }
                                  placeholder="Kazanım etiketi"
                                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                                />
                                <textarea
                                  rows={2}
                                  value={cand.question_text}
                                  onChange={(e) =>
                                    handleUpdateAiCandidate(cand.tempId, {
                                      question_text: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {cand.options.map((opt, oIdx) => (
                                    <div key={oIdx} className="flex items-center gap-1.5">
                                      <input
                                        type="radio"
                                        name={`ai-correct-${cand.tempId}`}
                                        checked={cand.correct_index === oIdx}
                                        onChange={() =>
                                          handleUpdateAiCandidate(cand.tempId, {
                                            correct_index: oIdx,
                                          })
                                        }
                                      />
                                      <span className="font-black w-4">{letters[oIdx]}</span>
                                      <input
                                        type="text"
                                        value={opt}
                                        onChange={(e) => {
                                          const nextOpts = [...cand.options];
                                          nextOpts[oIdx] = e.target.value;
                                          handleUpdateAiCandidate(cand.tempId, {
                                            options: nextOpts,
                                          });
                                        }}
                                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                                      />
                                    </div>
                                  ))}
                                </div>
                                <input
                                  type="text"
                                  value={cand.short_explanation}
                                  onChange={(e) =>
                                    handleUpdateAiCandidate(cand.tempId, {
                                      short_explanation: e.target.value,
                                    })
                                  }
                                  placeholder="Kısa çözüm açıklaması"
                                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                                />
                              </div>
                            ) : (
                              <div className="space-y-2 text-xs">
                                <p className="font-bold text-[#0F172A] leading-relaxed">
                                  {cand.question_text}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {cand.options.map((opt, oIdx) => (
                                    <div
                                      key={oIdx}
                                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] ${
                                        oIdx === cand.correct_index
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-bold'
                                          : 'bg-[#F7F8FC] border-slate-200 text-slate-700'
                                      }`}
                                    >
                                      <span className="font-black mr-1">{letters[oIdx]})</span>
                                      {opt}
                                    </div>
                                  ))}
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  <strong className="text-slate-700">Kazanım:</strong>{' '}
                                  {cand.kazanim_tag} ·{' '}
                                  <strong className="text-slate-700">Açıklama:</strong>{' '}
                                  {cand.short_explanation}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>

                {/* Modal Alt Onay Çubuğu */}
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <span className="text-[11px] text-slate-500">
                    Onaylanan tüm AI soruları <strong>MAHAFAZA_ORIGINAL</strong> kaynak etiketi ve{' '}
                    <strong>aktif</strong> durumla eklenir.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={aiApproving}
                      onClick={() => setAiModalOpen(false)}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                    >
                      İptal
                    </button>
                    <button
                      type="button"
                      disabled={aiApproving || aiSelectedIds.size === 0}
                      onClick={() => void handleApproveAiCandidates()}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {aiApproving
                          ? 'Havuza Ekleniyor...'
                          : `Onayla ve Havuza Ekle (${aiSelectedIds.size} Soru)`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================================== */}
      {/* SUB-TAB 3: CANLI DÜELLO TAKİBİ & MODERASYON                              */}
      {/* ======================================================================== */}
      {subTab === 'duels' && (
        <div className="space-y-6">
          {/* 5 KPI Kartı */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500">Toplam Düello</div>
              <div className="text-2xl font-black text-[#0F172A] mt-1">{kpis.totalDuels}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500">Tamamlanan</div>
              <div className="text-2xl font-black text-emerald-700 mt-1">{kpis.completedCount}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500">Bekleyen</div>
              <div className="text-2xl font-black text-amber-600 mt-1">{kpis.pendingCount}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500">
                Reddedilen / Süresi Dolan
              </div>
              <div className="text-2xl font-black text-slate-700 mt-1">
                {kpis.rejectedOrExpiredCount}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-[11px] font-semibold text-slate-500">Toplam XP Hacmi</div>
              <div className="text-2xl font-black text-[#5B21B6] mt-1">
                {kpis.totalXpVolume} XP
              </div>
            </div>
          </div>

          {/* Filtrelenebilir Düello Tablosu */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-black text-[#0F172A]">Canlı Düello Kayıtları</h3>
              <select
                value={duelStatusFilter}
                onChange={(e) => setDuelStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-[#F7F8FC] text-xs font-bold"
              >
                <option value="ALL">Tüm Durumlar</option>
                <option value="pending_opponent">Bekleyen</option>
                <option value="completed">Tamamlanan</option>
                <option value="rejected">Reddedilen</option>
                <option value="expired">Süresi Dolan</option>
                <option value="cancelled">İptal Edilen</option>
              </select>
            </div>

            {filteredDuels.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Seçilen filtrede düello kaydı bulunmuyor.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-[#F7F8FC] text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Meydan Okuyan / Rakip</th>
                      <th className="px-4 py-3">Ders &amp; Kurallar</th>
                      <th className="px-4 py-3">Bahis</th>
                      <th className="px-4 py-3">Skor</th>
                      <th className="px-4 py-3">Durum &amp; Kazanan</th>
                      <th className="px-4 py-3 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDuels.map((d) => {
                      const winnerName =
                        d.winner_id === d.challenger_id
                          ? d.challenger_name
                          : d.winner_id === d.opponent_id
                          ? d.opponent_name
                          : d.is_tie
                          ? 'Berabere'
                          : '—';
                      return (
                        <tr key={d.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-bold text-[#0F172A]">
                            {d.challenger_name} vs {d.opponent_name}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {KUZGUN_SUBJECT_MAP[d.subject]?.shortLabel || d.subject} ·{' '}
                            {d.question_count} Soru · {d.seconds_per_question} sn
                          </td>
                          <td className="px-4 py-3 font-bold text-[#5B21B6]">
                            {d.stake_xp > 0 ? `${d.stake_xp} XP` : '0 XP'}
                          </td>
                          <td className="px-4 py-3 font-bold text-[#0F172A]">
                            {d.challenger_score} – {d.opponent_score ?? '?'}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-bold text-[#0F172A]">{d.status}</span>
                            {d.status === 'completed' && (
                              <span className="text-slate-500"> · {winnerName}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {d.status === 'pending_opponent' && (
                              <button
                                type="button"
                                onClick={() => void handleCancelDuel(d.id)}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Düelloyu İptal Et</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Öğrenci Moderasyon Paneli */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-[#0F172A]">
                  Öğrenci Arena Erişim Moderasyonu
                </h3>
                <p className="text-xs text-slate-500">
                  Kısıtlanan öğrenciler yeni düello başlatamaz ve rakip olarak seçilemez.
                </p>
              </div>
              <input
                type="text"
                value={studentModSearch}
                onChange={(e) => setStudentModSearch(e.target.value)}
                placeholder="Öğrenci adı veya e-posta ara..."
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs min-w-[220px]"
              />
            </div>

            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {studentProfiles.map((p) => {
                const isRestricted = settings.restrictedUserIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">
                        {p.full_name || 'Öğrenci'}{' '}
                        <span className="font-normal text-slate-500">({p.email})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Durum:{' '}
                        <strong className={isRestricted ? 'text-rose-600' : 'text-emerald-700'}>
                          {isRestricted ? 'Arenadan Kısıtlı' : 'Erişime Açık'}
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleUserRestriction(p.id, isRestricted)}
                      className={`px-3 py-1.5 rounded-xl font-bold border inline-flex items-center gap-1.5 shrink-0 ${
                        isRestricted
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      {isRestricted ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Erişimi Aç</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>Arenadan Kısıtla</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
