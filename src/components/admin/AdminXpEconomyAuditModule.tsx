import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Coins,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminManagedProfile,
  CharacterCatalogItem,
  GameWorldConfig,
  LeagueStageConfig,
  RealXpEventKey,
  SubscriptionAuditLog,
  XpEconomyConfig,
  XpRuleConfig,
  XpTransaction,
} from '../../types';
import {
  DEFAULT_LEAGUE_STAGES,
  DEFAULT_XP_ECONOMY_CONFIG,
  REAL_XP_EVENT_LABELS,
  simulateXpEconomyImpact,
} from '../../config/leagueAndXpConfig';
import { mergeCharacterCatalog } from '../../config/fantasyAcademyCatalog';
import {
  calculateRecommendedItemPriceXp,
  classifyXpTransaction,
  simulate30DayEconomyBalance,
} from '../../config/xpEconomyPricing';
import {
  adjustStudentXpByAdmin,
  reverseStudentXpByAdmin,
  saveXpEconomyConfigByAdmin,
} from '../../services/commercialService';

interface AdminXpEconomyAuditModuleProps {
  actorId: string;
  actorEmail: string;
  actorName: string;
  config?: XpEconomyConfig;
  leagues?: LeagueStageConfig[];
  goldEnabled?: boolean;
  allProfiles: AdminManagedProfile[];
  adminXpTransactions?: XpTransaction[];
  adminXpTransactionsError?: string | null;
  gameWorldConfig?: GameWorldConfig;
  onApplyGameWorldCatalogPrices?: (
    nextCatalog: CharacterCatalogItem[],
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  auditLogs: SubscriptionAuditLog[];
  onRefreshCommercial: () => Promise<void>;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

interface AdminAuditLedgerRow {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  coachId: string;
  actionType: 'grant' | 'revoke' | 'reversal' | 'rule';
  amount: number;
  reason: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
  relatedEntity: string;
  ruleTitle: string;
  reversalOfId?: string;
  rawTx?: XpTransaction;
}

export function AdminXpEconomyAuditModule({
  actorId,
  actorEmail,
  actorName,
  config = DEFAULT_XP_ECONOMY_CONFIG,
  leagues = DEFAULT_LEAGUE_STAGES,
  goldEnabled = false,
  allProfiles,
  adminXpTransactions = [],
  adminXpTransactionsError = null,
  gameWorldConfig,
  onApplyGameWorldCatalogPrices,
  auditLogs,
  onRefreshCommercial,
  onFeedback,
}: AdminXpEconomyAuditModuleProps) {
  const [subTab, setSubTab] = useState<'rules' | 'reports' | 'direct-xp' | 'audit'>('rules');
  const [draft, setDraft] = useState<XpEconomyConfig>(config);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveReason, setSaveReason] = useState('');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);

  // XP Economy Preview Simulator state
  const [simLogs, setSimLogs] = useState(2);
  const [simProofs, setSimProofs] = useState(1);
  const [simTasks, setSimTasks] = useState(2);
  const [simPomodoros, setSimPomodoros] = useState(3);
  const [simDailyQuestions, setSimDailyQuestions] = useState(1);
  const [simWeeklyExams, setSimWeeklyExams] = useState(1);
  const [simStartingXp, setSimStartingXp] = useState(1200);

  // Super Admin Direct XP Management state
  const [directStudentSearch, setDirectStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [directOp, setDirectOp] = useState<'add' | 'remove'>('add');
  const [directAmountStr, setDirectAmountStr] = useState<string>('150');
  const [directReason, setDirectReason] = useState<string>('');
  const [directConfirmOpen, setDirectConfirmOpen] = useState(false);
  const [directSubmitting, setDirectSubmitting] = useState(false);
  const [directIdempotencyKey, setDirectIdempotencyKey] = useState<string>('');
  const [directLastResult, setDirectLastResult] = useState<{
    ok: boolean;
    message: string;
    ledgerWarning?: string;
  } | null>(null);

  // Price Calibration Apply modal
  const [confirmApplyPricesOpen, setConfirmApplyPricesOpen] = useState(false);
  const [applyingPrices, setApplyingPrices] = useState(false);

  // Audit filters
  const [searchQuery, setSearchQuery] = useState('');
  const [coachFilterId, setCoachFilterId] = useState<string>('all');
  const [studentFilterId, setStudentFilterId] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'grant' | 'revoke' | 'reversal' | 'rule'>(
    'all'
  );
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Reversal modal
  const [reversalRow, setReversalRow] = useState<AdminAuditLedgerRow | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversing, setReversing] = useState(false);

  useEffect(() => {
    if (!dirty) {
      setDraft(config);
    }
  }, [config, dirty]);

  const coaches = useMemo(
    () => allProfiles.filter((p) => p.role === 'coach'),
    [allProfiles]
  );
  const students = useMemo(
    () => allProfiles.filter((p) => p.role === 'student'),
    [allProfiles]
  );

  const catalogList = useMemo(
    () => mergeCharacterCatalog(gameWorldConfig?.characterCatalog),
    [gameWorldConfig?.characterCatalog]
  );

  const economyReport = useMemo(
    () =>
      simulate30DayEconomyBalance({
        catalog: catalogList,
        economy: draft,
        transactions: adminXpTransactions,
        profiles: allProfiles,
        hasCrossStudentAccess: !adminXpTransactionsError,
      }),
    [catalogList, draft, adminXpTransactions, allProfiles, adminXpTransactionsError]
  );

  const selectedDirectStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  const filteredDirectStudents = useMemo(() => {
    const q = directStudentSearch.trim().toLocaleLowerCase('tr-TR');
    if (!q) return students;
    return students.filter((s) =>
      `${s.full_name} ${s.email} ${s.username || ''}`.toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [students, directStudentSearch]);

  const parsedDirectAmount = Number(directAmountStr);
  const isValidPositiveInt =
    Number.isInteger(parsedDirectAmount) && parsedDirectAmount > 0 && parsedDirectAmount <= 1_000_000;
  const directPreXp = selectedDirectStudent ? selectedDirectStudent.xp || 0 : 0;
  const directPostXp =
    directOp === 'add' ? directPreXp + (isValidPositiveInt ? parsedDirectAmount : 0) : directPreXp - (isValidPositiveInt ? parsedDirectAmount : 0);
  const wouldGoNegative = directOp === 'remove' && isValidPositiveInt && directPostXp < 0;

  const selectedStudentTransactions = useMemo(() => {
    if (!selectedDirectStudent) return [];
    return adminXpTransactions
      .filter((tx) => tx.user_id === selectedDirectStudent.id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 30);
  }, [adminXpTransactions, selectedDirectStudent]);

  const handleOpenDirectConfirm = () => {
    if (!selectedDirectStudent) return;
    if (!isValidPositiveInt) {
      onFeedback({ type: 'error', text: 'XP miktarı 1 ile 1.000.000 arasında pozitif bir tam sayı olmalıdır.' });
      return;
    }
    if (wouldGoNegative) {
      onFeedback({ type: 'error', text: 'Harcanabilir XP bakiyesi eksiye düşemez.' });
      return;
    }
    if (directReason.trim().length < 3) {
      onFeedback({ type: 'error', text: 'Lütfen en az 3 karakterden oluşan zorunlu gerekçe yazın.' });
      return;
    }
    setDirectIdempotencyKey(`sa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
    setDirectConfirmOpen(true);
  };

  const handleConfirmDirectXp = async () => {
    if (!selectedDirectStudent || directSubmitting) return;
    setDirectSubmitting(true);
    try {
      const res = await adjustStudentXpByAdmin({
        actorId,
        actorEmail,
        actorName,
        studentId: selectedDirectStudent.id,
        operation: directOp,
        amount: parsedDirectAmount,
        reason: directReason.trim(),
        idempotencyKey: directIdempotencyKey,
      });
      if (!res.ok) {
        onFeedback({ type: 'error', text: res.error || 'XP işlemi uygulanamadı.' });
        setDirectLastResult({ ok: false, message: res.error || 'XP işlemi başarısız.' });
        return;
      }
      const msg = `${selectedDirectStudent.full_name} için Harcanabilir XP ${res.preXp} -> ${res.postXp} XP güncellendi (Kalıcı Akademik XP ve Sezon Skoru korundu).`;
      setDirectLastResult({ ok: true, message: msg, ledgerWarning: res.ledgerWarning });
      onFeedback({ type: 'success', text: msg });
      setDirectConfirmOpen(false);
      setDirectReason('');
      await onRefreshCommercial();
    } finally {
      setDirectSubmitting(false);
    }
  };

  const handleConfirmApplyRecommendedPrices = async () => {
    if (!onApplyGameWorldCatalogPrices || applyingPrices) return;
    setApplyingPrices(true);
    try {
      const medianDaily = economyReport.incomeProfile.medianDailyXp;
      const nextCatalog = catalogList.map((item) => {
        if (item.unlockType !== 'purchase') return item;
        const rec = calculateRecommendedItemPriceXp({
          rarity: item.rarity,
          slot: item.slot,
          unlockType: item.unlockType,
          medianDailyXp: medianDaily,
        });
        return { ...item, priceXp: rec };
      });
      const res = await onApplyGameWorldCatalogPrices(
        nextCatalog,
        `Ekonomi simülasyonu ile ${nextCatalog.filter((i) => i.unlockType === 'purchase').length} kozmetik fiyatı kalibre edildi (medyan ${medianDaily} XP/gün).`
      );
      if (!res.ok) {
        onFeedback({ type: 'error', text: res.error || 'Fiyatlar kataloğa yazılamadı.' });
        return;
      }
      setConfirmApplyPricesOpen(false);
      onFeedback({ type: 'success', text: 'Önerilen XP fiyatları kataloğa başarıyla yayınlandı.' });
    } finally {
      setApplyingPrices(false);
    }
  };

  const profileMap = useMemo(() => {
    const map = new Map<string, AdminManagedProfile>();
    allProfiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [allProfiles]);

  const ruleMap = useMemo(() => {
    const map = new Map<string, string>();
    draft.rules.forEach((r) => map.set(r.id, r.title));
    return map;
  }, [draft.rules]);

  // Merge adminXpTransactions + XP-related auditLogs without duplicates
  const ledgerRows: AdminAuditLedgerRow[] = useMemo(() => {
    const rows: AdminAuditLedgerRow[] = [];
    const seenIds = new Set<string>();

    adminXpTransactions.forEach((tx) => {
      const uid = tx.user_id || '';
      const prof = profileMap.get(uid);
      const isReversal = Boolean(tx.reversal_of_id) || tx.event_key === 'xp_reversal';
      const actionType: AdminAuditLedgerRow['actionType'] = isReversal
        ? 'reversal'
        : tx.source === 'koc_xp_ekleme'
        ? 'grant'
        : tx.source === 'koc_xp_geri_alma' || tx.amount < 0
        ? 'revoke'
        : 'rule';
      seenIds.add(tx.id);
      rows.push({
        id: tx.id,
        userId: uid,
        userName: prof?.full_name || 'Öğrenci',
        userRole: prof?.role === 'coach' ? 'Koç' : 'Öğrenci',
        coachId: prof?.coach_id || tx.actor_id || '',
        actionType,
        amount: tx.amount,
        reason: tx.reason || tx.label,
        actorName:
          tx.actor_name ||
          (tx.source === 'koc_xp_ekleme' || tx.source === 'koc_xp_geri_alma'
            ? 'Koç / Yönetici'
            : 'Sistem'),
        actorRole:
          tx.actor_role === 'admin'
            ? 'Süper Yönetici'
            : tx.actor_role === 'coach'
            ? 'Koç'
            : 'Sistem',
        createdAt: tx.created_at,
        relatedEntity: tx.related_entity_type || (tx.source.startsWith('koc_xp') ? 'manual' : 'auto'),
        ruleTitle: (tx.rule_id && ruleMap.get(tx.rule_id)) || '—',
        reversalOfId: tx.reversal_of_id,
        rawTx: tx,
      });
    });

    // Include Admin XP adjustments from subscription_audit_logs if not already captured via xp_transactions
    auditLogs.forEach((log) => {
      if (log.action === 'admin_user_updated' && log.metadata) {
        const xpDelta = Number((log.metadata as Record<string, unknown>).xp ?? NaN);
        // Note: updateUserControlByAdmin stores `xp: nextXp` in metadata, not xpDelta directly, unless check target_user_id
        if (log.target_user_id && log.reason && !seenIds.has(log.id)) {
          const prof = profileMap.get(log.target_user_id);
          if (!Number.isNaN(xpDelta)) {
            rows.push({
              id: `audit-${log.id}`,
              userId: log.target_user_id,
              userName: prof?.full_name || log.target_id,
              userRole: prof?.role === 'coach' ? 'Koç' : 'Öğrenci',
              coachId: prof?.coach_id || '',
              actionType: 'grant',
              amount: 0,
              reason: `Yönetici Güncellemesi (Bakiye: ${xpDelta} XP): ${log.reason}`,
              actorName: log.actor_email,
              actorRole: 'Süper Yönetici',
              createdAt: log.created_at,
              relatedEntity: 'audit_log',
              ruleTitle: 'Manuel Kontrol',
            });
          }
        }
      }
    });

    return rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [adminXpTransactions, auditLogs, profileMap, ruleMap]);

  const reversedOriginalIds = useMemo(() => {
    const set = new Set<string>();
    ledgerRows.forEach((r) => {
      if (r.reversalOfId) set.add(r.reversalOfId);
    });
    return set;
  }, [ledgerRows]);

  const coachSummaries = useMemo(() => {
    return coaches.map((coach) => {
      const assignedStudents = students.filter((s) => s.coach_id === coach.id);
      const studentIds = new Set(assignedStudents.map((s) => s.id));
      const coachTx = ledgerRows.filter(
        (r) =>
          r.coachId === coach.id ||
          studentIds.has(r.userId) ||
          r.rawTx?.actor_id === coach.id
      );
      const manualGrants = coachTx.filter(
        (r) => r.actionType === 'grant' && r.amount > 0
      );
      const totalManualGranted = manualGrants.reduce((acc, r) => acc + r.amount, 0);
      const avgEarnedXp =
        assignedStudents.length > 0
          ? Math.round(
              assignedStudents.reduce((acc, s) => acc + (s.earned_xp_total || 0), 0) /
                assignedStudents.length
            )
          : 0;
      return {
        coach,
        studentCount: assignedStudents.length,
        manualActionCount: manualGrants.length,
        totalManualGranted,
        avgEarnedXp,
      };
    });
  }, [coaches, students, ledgerRows]);

  // Real-data Abnormal XP Detection from ledger transactions & coach daily caps
  const xpAnomalies = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'daily_spike' | 'burst_10m' | 'coach_cap';
      severity: 'high' | 'warn';
      title: string;
      detail: string;
      filterStudentId?: string;
      filterCoachId?: string;
    }> = [];

    // 1) Student > 400 XP in a single day
    const dailyTotals = new Map<string, { uid: string; date: string; total: number }>();
    // 2) Group positive awards per student for 10-min burst check
    const posByStudent = new Map<string, Array<{ ts: number; amount: number; createdAt: string }>>();
    // 3) Coach manual grant cap today (>= 80% of dailyGrantCap)
    const todayIso = new Date().toISOString().slice(0, 10);
    const coachTodayGrant = new Map<string, number>();

    adminXpTransactions.forEach((tx) => {
      if (!tx || typeof tx.amount !== 'number' || tx.amount <= 0) return;
      if (tx.source === 'odul_iade') return;
      const uid = tx.user_id || '';
      const dateStr = (tx.created_at || '').slice(0, 10);
      if (uid && dateStr) {
        const key = `${uid}::${dateStr}`;
        const cur = dailyTotals.get(key) || { uid, date: dateStr, total: 0 };
        cur.total += tx.amount;
        dailyTotals.set(key, cur);

        const ts = Date.parse(tx.created_at);
        if (!Number.isNaN(ts)) {
          const arr = posByStudent.get(uid) || [];
          arr.push({ ts, amount: tx.amount, createdAt: tx.created_at });
          posByStudent.set(uid, arr);
        }
      }
      if (tx.source === 'koc_xp_ekleme' && dateStr === todayIso) {
        const prof = profileMap.get(uid);
        const cid = tx.actor_id || prof?.coach_id || '';
        if (cid) {
          coachTodayGrant.set(cid, (coachTodayGrant.get(cid) || 0) + tx.amount);
        }
      }
    });

    dailyTotals.forEach((entry) => {
      if (entry.total > 400) {
        const prof = profileMap.get(entry.uid);
        items.push({
          id: `spike-${entry.uid}-${entry.date}`,
          kind: 'daily_spike',
          severity: 'high',
          title: `Günlük XP Sıçraması: ${prof?.full_name || 'Öğrenci'}`,
          detail: `${entry.date} tarihinde toplam +${entry.total} XP kazanımı (> 400 XP eşiği).`,
          filterStudentId: entry.uid,
        });
      }
    });

    posByStudent.forEach((events, uid) => {
      if (events.length < 4) return;
      const sorted = [...events].sort((a, b) => a.ts - b.ts);
      let left = 0;
      let peakCount = 0;
      let peakTime = '';
      for (let right = 0; right < sorted.length; right += 1) {
        while (sorted[right].ts - sorted[left].ts > 10 * 60 * 1000) {
          left += 1;
        }
        const winCount = right - left + 1;
        if (winCount > peakCount) {
          peakCount = winCount;
          peakTime = sorted[right].createdAt;
        }
      }
      if (peakCount >= 4) {
        const prof = profileMap.get(uid);
        items.push({
          id: `burst-${uid}`,
          kind: 'burst_10m',
          severity: 'high',
          title: `10 Dakikada Seri XP: ${prof?.full_name || 'Öğrenci'}`,
          detail: `10 dakika içinde ${peakCount} pozitif XP işlemi tespit edildi (${new Date(
            peakTime
          ).toLocaleString('tr-TR')}).`,
          filterStudentId: uid,
        });
      }
    });

    const cap = Math.max(50, draft.coachLimits.dailyGrantCap || 2000);
    coachTodayGrant.forEach((grantedToday, cid) => {
      if (grantedToday >= cap * 0.8) {
        const coachProf = profileMap.get(cid);
        const pct = Math.round((grantedToday / cap) * 100);
        items.push({
          id: `cap-${cid}`,
          kind: 'coach_cap',
          severity: grantedToday >= cap ? 'high' : 'warn',
          title: `Koç Günlük Limit Uyarısı: ${coachProf?.full_name || 'Akademik Koç'}`,
          detail: `Bugün +${grantedToday} / ${cap} XP manuel dağıtım (%${pct} limit kullanımı).`,
          filterCoachId: cid,
        });
      }
    });

    return items;
  }, [adminXpTransactions, profileMap, draft.coachLimits.dailyGrantCap]);

  const filteredLedgerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledgerRows.filter((row) => {
      if (coachFilterId !== 'all') {
        const st = profileMap.get(row.userId);
        const belongsToCoach =
          row.coachId === coachFilterId ||
          st?.coach_id === coachFilterId ||
          row.rawTx?.actor_id === coachFilterId;
        if (!belongsToCoach) return false;
      }
      if (studentFilterId !== 'all' && row.userId !== studentFilterId) {
        return false;
      }
      if (typeFilter !== 'all' && row.actionType !== typeFilter) {
        return false;
      }
      if (dateFrom && row.createdAt.slice(0, 10) < dateFrom) return false;
      if (dateTo && row.createdAt.slice(0, 10) > dateTo) return false;
      if (q) {
        const hay = [
          row.userName,
          row.reason,
          row.actorName,
          row.ruleTitle,
          row.relatedEntity,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    ledgerRows,
    coachFilterId,
    studentFilterId,
    typeFilter,
    dateFrom,
    dateTo,
    searchQuery,
    profileMap,
  ]);

  const updateRule = (id: string, patch: Partial<XpRuleConfig>) => {
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleAddRule = () => {
    const newRule: XpRuleConfig = {
      id: `rule-custom-${Date.now()}`,
      eventKey: 'study_log_approval',
      title: 'Yeni XP Kuralı',
      description: 'Gerçek uygulama olayıyla tetiklenen özel XP kuralı.',
      role: 'student',
      xpAmount: 50,
      seasonPoints: 50,
      dailyLimit: 3,
      weeklyLimit: null,
      monthlyLimit: null,
      repeatable: true,
      requiresProofOrApproval: true,
      active: true,
    };
    setDirty(true);
    setDraft((prev) => ({
      ...prev,
      rules: [newRule, ...prev.rules],
    }));
    setEditingRuleId(newRule.id);
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    const res = await saveXpEconomyConfigByAdmin({
      actorId,
      actorEmail,
      actorName,
      config: draft,
      reason: saveReason.trim() || 'XP ekonomi kuralları ve koç sınırları güncellendi',
    });
    setSaving(false);
    if (!res.ok) {
      onFeedback({
        type: 'error',
        text: res.error || 'XP ekonomi ayarları kaydedilemedi.',
      });
      return;
    }
    setDirty(false);
    setSaveReason('');
    onFeedback({
      type: 'success',
      text: 'XP kuralları ve koç manuel işlem limitleri Supabase üzerine kaydedildi.',
    });
    await onRefreshCommercial();
  };

  const handleConfirmReversal = async () => {
    if (!reversalRow || !reversalRow.rawTx) return;
    if (reversalReason.trim().length < 3) {
      onFeedback({
        type: 'error',
        text: 'Ters kayıt işlemi için en az 3 karakter açıklama yazılmalıdır.',
      });
      return;
    }
    const targetProfile = profileMap.get(reversalRow.userId);
    setReversing(true);
    const res = await reverseStudentXpByAdmin({
      actorId,
      actorEmail,
      actorName,
      studentId: reversalRow.userId,
      currentSpendableXp: targetProfile?.xp ?? 0,
      originalTx: reversalRow.rawTx,
      reason: reversalReason.trim(),
    });
    setReversing(false);
    if (!res.ok) {
      onFeedback({
        type: 'error',
        text: res.error || 'Ters kayıt oluşturulamadı.',
      });
      return;
    }
    setReversalRow(null);
    setReversalReason('');
    onFeedback({
      type: 'success',
      text: `${reversalRow.userName} için ters kayıt oluşturuldu ve denetim günlüğüne işlendi.`,
    });
    await onRefreshCommercial();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-bold text-[#0F766E] flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[#D97706]" />
            XP Ekonomi Motoru & İşlem Denetimi
          </div>
          <h3 className="text-xl font-extrabold text-[#111827]">
            Gerçek Olay XP Kuralları, Koç Limitleri ve Merkezi Denetim
          </h3>
          <p className="text-xs text-[#6B7280] max-w-2xl">
            Kurallar yalnızca uygulamadaki gerçek aksiyonlara bağlanır. Koçların verebileceği XP sınırlarını yönetin ve tüm hareketleri silmeden Ters Kayıt ile denetleyin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('rules')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              subTab === 'rules'
                ? 'bg-[#0F766E] text-white'
                : 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <Sliders className="w-4 h-4" />
            XP Kuralları & Koç Limitleri
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              subTab === 'reports'
                ? 'bg-[#0F766E] text-white'
                : 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Ekonomi Raporları &amp; Fiyat Kalibrasyonu
          </button>
          <button
            type="button"
            onClick={() => setSubTab('direct-xp')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              subTab === 'direct-xp'
                ? 'bg-[#111827] text-white'
                : 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <Coins className="w-4 h-4" />
            Süper Yönetici XP Yönetimi
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              subTab === 'audit'
                ? 'bg-[#0F766E] text-white'
                : 'bg-[#F9FAFB] border border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Koç Portföyü &amp; XP Denetimi ({ledgerRows.length})
          </button>
        </div>
      </div>

      {subTab === 'rules' && (
        <div className="space-y-6">
          {/* Save Strip */}
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#6B7280]">
              {draft.rules.filter((r) => r.active).length} aktif XP kuralı · Tek seferde koç üst sınırı:{' '}
              <strong className="text-[#111827] tabular-nums">
                {draft.coachLimits.maxGrantPerAction} XP
              </strong>{' '}
              · Günlük koç limiti:{' '}
              <strong className="text-[#111827] tabular-nums">
                {draft.coachLimits.dailyGrantCap} XP
              </strong>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={saveReason}
                onChange={(e) => setSaveReason(e.target.value)}
                placeholder="Güncelleme gerekçesi..."
                className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs text-[#111827]"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveConfig()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Kaydediliyor...' : dirty ? 'Kuralları Kaydet *' : 'Kuralları Kaydet'}
              </button>
            </div>
          </div>

          {/* Coach Manual Limits Card */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div>
              <h4 className="text-base font-extrabold text-[#111827]">
                Koç Manuel XP Yetki Limitleri
              </h4>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Koçların öğrencilere manuel XP gönderirken uyacağı sistem üst limitlerini belirleyin.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-[#111827] mb-1">
                  Tek İşlemde Maksimum XP
                </label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={draft.coachLimits.maxGrantPerAction}
                  onChange={(e) => {
                    setDirty(true);
                    setDraft((prev) => ({
                      ...prev,
                      coachLimits: {
                        ...prev.coachLimits,
                        maxGrantPerAction: Math.max(10, Number(e.target.value) || 100),
                      },
                    }));
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827] font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#111827] mb-1">
                  Günlük Koç XP Verme Tavanı
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={draft.coachLimits.dailyGrantCap}
                  onChange={(e) => {
                    setDirty(true);
                    setDraft((prev) => ({
                      ...prev,
                      coachLimits: {
                        ...prev.coachLimits,
                        dailyGrantCap: Math.max(50, Number(e.target.value) || 500),
                      },
                    }));
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[#111827] font-bold tabular-nums"
                />
              </div>

              <div className="flex items-end">
                <label className="w-full min-h-[42px] rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2 flex items-center justify-between gap-2 font-semibold text-[#111827]">
                  <span>Koç XP Geri Alma İzni</span>
                  <input
                    type="checkbox"
                    checked={draft.coachLimits.allowCoachRevoke}
                    onChange={(e) => {
                      setDirty(true);
                      setDraft((prev) => ({
                        ...prev,
                        coachLimits: {
                          ...prev.coachLimits,
                          allowCoachRevoke: e.target.checked,
                        },
                      }));
                    }}
                    className="accent-[#0F766E] w-4 h-4"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* XP Rules CRUD */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Gerçek Uygulama Olaylarına Bağlı XP Kuralları ({draft.rules.length})
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Her kural gerçek bir aksiyona (çalışma kaydı, kanıt onayı, görev, deneme, günün sorusu vb.) bağlıdır; pasife alınan kurallar XP üretmez.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddRule}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" /> Yeni XP Kuralı Ekle
              </button>
            </div>

            <div className="space-y-3">
              {draft.rules.map((rule) => {
                const isEditing = editingRuleId === rule.id;
                return (
                  <div
                    key={rule.id}
                    className={`rounded-2xl border p-4 space-y-3 transition ${
                      rule.active
                        ? 'bg-[#F9FAFB] border-[#E5E7EB]'
                        : 'bg-white border-dashed border-[#D1D5DB] opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-extrabold text-sm text-[#111827]">
                            {rule.title}
                          </span>
                          <span className="font-bold text-[#0F766E] tabular-nums">
                            · +{rule.xpAmount} Kalıcı XP
                          </span>
                          <span className="font-bold text-[#D97706] tabular-nums">
                            · +{rule.seasonPoints ?? rule.xpAmount} Sezon Puanı
                          </span>
                          <span className="text-[#6B7280]">
                            · {REAL_XP_EVENT_LABELS[rule.eventKey]}
                          </span>
                          <span className="text-[#6B7280]">
                            · {rule.role === 'coach' ? 'Koç' : 'Öğrenci'}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B7280] mt-0.5 truncate">
                          {rule.description}
                          {rule.dailyLimit ? ` · Günlük maks ${rule.dailyLimit}` : ''}
                          {rule.weeklyLimit ? ` · Haftalık maks ${rule.weeklyLimit}` : ''}
                          {rule.monthlyLimit ? ` · Aylık maks ${rule.monthlyLimit}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB]">
                          <input
                            type="checkbox"
                            checked={rule.active}
                            onChange={(e) => updateRule(rule.id, { active: e.target.checked })}
                            className="accent-[#0F766E]"
                          />
                          Aktif
                        </label>
                        <button
                          type="button"
                          onClick={() => setEditingRuleId(isEditing ? null : rule.id)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-xs font-bold text-[#111827] transition"
                        >
                          {isEditing ? 'Kapat' : 'Düzenle'}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="pt-3 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">Kural Adı</label>
                          <input
                            type="text"
                            value={rule.title}
                            onChange={(e) => updateRule(rule.id, { title: e.target.value })}
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Bağlı Uygulama Olayı
                          </label>
                          <select
                            value={rule.eventKey}
                            onChange={(e) =>
                              updateRule(rule.id, { eventKey: e.target.value as RealXpEventKey })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                          >
                            {(Object.keys(REAL_XP_EVENT_LABELS) as RealXpEventKey[]).map((key) => (
                              <option key={key} value={key}>
                                {REAL_XP_EVENT_LABELS[key]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">Rol</label>
                          <select
                            value={rule.role}
                            onChange={(e) =>
                              updateRule(rule.id, { role: e.target.value as 'student' | 'coach' })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                          >
                            <option value="student">Öğrenci</option>
                            <option value="coach">Akademik Koç</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Kalıcı & Ödül XP Miktarı
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={
                              rule.eventKey === 'study_log_create' || rule.eventKey === 'exam_entry'
                            }
                            value={rule.xpAmount}
                            onChange={(e) =>
                              updateRule(rule.id, {
                                xpAmount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] font-bold tabular-nums disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Sezon Puanı Katkısı
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={
                              rule.eventKey === 'study_log_create' || rule.eventKey === 'exam_entry'
                            }
                            value={rule.seasonPoints ?? rule.xpAmount}
                            onChange={(e) =>
                              updateRule(rule.id, {
                                seasonPoints: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#D97706] font-bold tabular-nums disabled:opacity-60"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Günlük Limit
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={rule.dailyLimit ?? ''}
                            placeholder="Sınırsız"
                            onChange={(e) =>
                              updateRule(rule.id, {
                                dailyLimit:
                                  e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Haftalık Limit
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={rule.weeklyLimit ?? ''}
                            placeholder="Sınırsız"
                            onChange={(e) =>
                              updateRule(rule.id, {
                                weeklyLimit:
                                  e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Aylık Limit
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={rule.monthlyLimit ?? ''}
                            placeholder="Sınırsız"
                            onChange={(e) =>
                              updateRule(rule.id, {
                                monthlyLimit:
                                  e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col justify-end gap-1.5">
                          <label className="inline-flex items-center gap-2 text-[#111827]">
                            <input
                              type="checkbox"
                              checked={rule.repeatable}
                              onChange={(e) => updateRule(rule.id, { repeatable: e.target.checked })}
                              className="accent-[#0F766E]"
                            />
                            Tekrarlanabilir
                          </label>
                          <label className="inline-flex items-center gap-2 text-[#111827]">
                            <input
                              type="checkbox"
                              checked={rule.requiresProofOrApproval}
                              onChange={(e) =>
                                updateRule(rule.id, {
                                  requiresProofOrApproval: e.target.checked,
                                })
                              }
                              className="accent-[#0F766E]"
                            />
                            Kanıt / Onay Şartı
                          </label>
                        </div>

                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Başlangıç Tarihi
                          </label>
                          <input
                            type="date"
                            value={rule.startDate || ''}
                            onChange={(e) =>
                              updateRule(rule.id, { startDate: e.target.value || undefined })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-[#111827] mb-1">
                            Bitiş Tarihi
                          </label>
                          <input
                            type="date"
                            value={rule.endDate || ''}
                            onChange={(e) =>
                              updateRule(rule.id, { endDate: e.target.value || undefined })
                            }
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827] tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-[#111827] mb-1">Açıklama</label>
                          <input
                            type="text"
                            value={rule.description}
                            onChange={(e) => updateRule(rule.id, { description: e.target.value })}
                            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-[#111827]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Currency Separation & Live XP Simulator */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Birim Ayrımı & Canlı Ekonomi Özeti
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Kalıcı XP seviye ve lig eşiklerini, Harcanabilir XP ödül mağazasını, Sezon Puanı dönem sıralamasını belirler.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 tabular-nums text-xs">
                <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <div className="text-[#6B7280]">Toplam Kalıcı XP</div>
                  <div className="text-lg font-extrabold text-[#111827] mt-0.5">
                    {students.reduce((a, s) => a + (s.earned_xp_total || 0), 0).toLocaleString('tr-TR')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <div className="text-[#6B7280]">Harcanabilir XP</div>
                  <div className="text-lg font-extrabold text-[#0F766E] mt-0.5">
                    {students.reduce((a, s) => a + (s.xp || 0), 0).toLocaleString('tr-TR')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <div className="text-[#6B7280]">Altın (Gold) Bakiyesi</div>
                  <div className="text-lg font-extrabold text-[#D97706] mt-0.5">
                    {students.reduce((a, s) => a + (s.gold || 0), 0).toLocaleString('tr-TR')}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5">
                  <div className="text-[#6B7280]">Altın Ekonomisi</div>
                  <div className="text-sm font-extrabold text-[#111827] mt-1">
                    {goldEnabled ? 'Aktif (Kullanıcı Yönetimi)' : 'Pasif (XP Odaklı)'}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  XP Önizleme Simülatörü (Mevcut Taslak Kurallarla)
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Günlük/haftalık limitler hesaba katılarak örnek bir öğrencinin aylık projeksiyonunu test edin. Hiçbir kullanıcı verisi değiştirilmez.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Günlük Onaylı Kayıt</label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={simLogs}
                    onChange={(e) => setSimLogs(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Günlük Kanıt Onayı</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={simProofs}
                    onChange={(e) => setSimProofs(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Günlük Görev</label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={simTasks}
                    onChange={(e) => setSimTasks(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Günlük Pomodoro</label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={simPomodoros}
                    onChange={(e) => setSimPomodoros(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Günün Sorusu</label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={simDailyQuestions}
                    onChange={(e) => setSimDailyQuestions(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-[#6B7280] font-semibold mb-1">Haftalık Deneme</label>
                  <input
                    type="number"
                    min={0}
                    max={7}
                    value={simWeeklyExams}
                    onChange={(e) => setSimWeeklyExams(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[#6B7280] font-semibold mb-1">Başlangıç Kalıcı XP</label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={simStartingXp}
                    onChange={(e) => setSimStartingXp(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-bold text-[#111827]"
                  />
                </div>
              </div>

              {(() => {
                const sim = simulateXpEconomyImpact({
                  economy: draft,
                  leagues,
                  dailyLogsApproved: simLogs,
                  dailyProofsApproved: simProofs,
                  dailyTasksCompleted: simTasks,
                  dailyPomodoros: simPomodoros,
                  dailyQuestionsSolved: simDailyQuestions,
                  examsVerifiedPerWeek: simWeeklyExams,
                  currentLifetimeXp: simStartingXp,
                });
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#E5E7EB] text-xs tabular-nums">
                    <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] p-3">
                      <div className="text-[#0F766E] font-semibold">Günlük Kalıcı XP</div>
                      <div className="text-base font-extrabold text-[#111827]">
                        +{sim.dailyLifetimeXp} XP
                      </div>
                      <div className="text-[11px] text-[#6B7280]">+{sim.dailySeasonPoints} Sezon P.</div>
                    </div>
                    <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                      <div className="text-[#6B7280] font-semibold">Haftalık XP</div>
                      <div className="text-base font-extrabold text-[#111827]">
                        +{sim.weeklyLifetimeXp.toLocaleString('tr-TR')}
                      </div>
                      <div className="text-[11px] text-[#6B7280]">
                        +{sim.weeklySeasonPoints.toLocaleString('tr-TR')} Sezon P.
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                      <div className="text-[#6B7280] font-semibold">Aylık Projeksiyon</div>
                      <div className="text-base font-extrabold text-[#0F766E]">
                        +{sim.monthlyLifetimeXp.toLocaleString('tr-TR')}
                      </div>
                      <div className="text-[11px] text-[#6B7280]">
                        Toplam {sim.projectedEndOfMonthXp.toLocaleString('tr-TR')} XP
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3">
                      <div className="text-[#B45309] font-semibold">Lig Tahmini</div>
                      <div className="text-sm font-extrabold text-[#111827] mt-0.5 truncate">
                        {sim.currentLeagueName} → {sim.projectedLeagueName}
                      </div>
                      <div className="text-[11px] text-[#B45309]">4 haftalık tempo</div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {subTab === 'reports' && (
        <div className="space-y-6">
          {/* Honest RLS Disclosure if cross-student xp_transactions blocked */}
          {adminXpTransactionsError && (
            <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs text-[#92400E] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <div>
                <div className="font-extrabold">Veritabanı Çapraz İşlem Erişimi Kısıtlı (RLS)</div>
                <p className="mt-1">
                  Mevcut RLS politikası Süper Yöneticinin tüm öğrencilerin <code className="font-mono">xp_transactions</code> satırlarını okumasına izin vermiyor:{' '}
                  <span className="font-semibold">{adminXpTransactionsError}</span>.
                  Bu nedenle dolaşımdaki XP rakamları gerçek <code className="font-mono">profiles.xp</code> verisinden hesaplanırken, işlem bazlı harcama kırılımı tam erişim için <code className="font-mono">supabase_cosmetic_economy_superadmin.sql</code> onayını bekler.
                </p>
              </div>
            </div>
          )}

          {/* Academic Earning Velocity Profiles */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Gerçek Akademik XP Kazanım Modelleri &amp; 30 Günlük Denge
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">{economyReport.incomeProfile.dataBasisNote}</p>
              </div>
              <span
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border ${
                  economyReport.inflationRisk === 'Dengeli'
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                    : economyReport.inflationRisk === 'Düşük'
                    ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                }`}
              >
                Ekonomi Durumu: {economyReport.inflationRisk} ({economyReport.sinkToInflowRatio30d}x Vitrin/Gelir)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs tabular-nums">
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-4">
                <div className="font-semibold text-[#6B7280]">Düşük Tempo Öğrenci</div>
                <div className="text-lg font-extrabold text-[#111827] mt-1">
                  +{economyReport.incomeProfile.lowDailyXp.toLocaleString('tr-TR')} XP / gün
                </div>
                <div className="text-[11px] text-[#6B7280] mt-0.5">
                  30 gün: +{economyReport.incomeProfile.low30DayXp.toLocaleString('tr-TR')} XP
                </div>
              </div>
              <div className="rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] p-4">
                <div className="font-semibold text-[#0F766E]">Medyan / Düzenli Öğrenci (Baz)</div>
                <div className="text-lg font-extrabold text-[#115E59] mt-1">
                  +{economyReport.incomeProfile.medianDailyXp.toLocaleString('tr-TR')} XP / gün
                </div>
                <div className="text-[11px] text-[#0F766E] mt-0.5">
                  30 gün: +{economyReport.incomeProfile.median30DayXp.toLocaleString('tr-TR')} XP
                </div>
              </div>
              <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4">
                <div className="font-semibold text-[#B45309]">Yüksek Tempo Öğrenci</div>
                <div className="text-lg font-extrabold text-[#92400E] mt-1">
                  +{economyReport.incomeProfile.highDailyXp.toLocaleString('tr-TR')} XP / gün
                </div>
                <div className="text-[11px] text-[#B45309] mt-0.5">
                  30 gün: +{economyReport.incomeProfile.high30DayXp.toLocaleString('tr-TR')} XP
                </div>
              </div>
            </div>

            <p className="text-xs text-[#4B5563] bg-[#F9FAFB] rounded-xl p-3 border border-[#E5E7EB]">
              {economyReport.summaryText}
            </p>
          </div>

          {/* Observed Real Wallet & Ledger Breakdown */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <h4 className="text-base font-extrabold text-[#111827]">
              Gerçek Veri Ekonomi Raporu ({students.length} Öğrenci Profili · {adminXpTransactions.length} İşlem)
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs tabular-nums">
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                <div className="text-[#6B7280]">Dolaşımdaki XP</div>
                <div className="text-base font-extrabold text-[#111827] mt-1">
                  {economyReport.realObservedStats.totalSpendableXpInCirculation.toLocaleString('tr-TR')} XP
                </div>
                <div className="text-[10px] text-[#6B7280]">
                  Medyan: {economyReport.realObservedStats.medianStudentSpendableXp.toLocaleString('tr-TR')} XP
                </div>
              </div>
              <div className="rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] p-3">
                <div className="text-[#0F766E]">Akademik XP Girişi</div>
                <div className="text-base font-extrabold text-[#115E59] mt-1">
                  {economyReport.realObservedStats.hasCrossStudentAccess
                    ? `+${economyReport.realObservedStats.totalAcademicXpIssued.toLocaleString('tr-TR')}`
                    : 'RLS Kısıtlı'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#EEF2FF] border border-[#C7D2FE] p-3">
                <div className="text-[#3730A3]">Paket Yükleme XP</div>
                <div className="text-base font-extrabold text-[#312E81] mt-1">
                  {economyReport.realObservedStats.hasCrossStudentAccess
                    ? `+${economyReport.realObservedStats.totalTopUpXpIssued.toLocaleString('tr-TR')}`
                    : 'RLS Kısıtlı'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                <div className="text-[#4B5563]">Yönetici Net Düzeltme</div>
                <div className="text-base font-extrabold text-[#111827] mt-1">
                  {economyReport.realObservedStats.hasCrossStudentAccess
                    ? `${economyReport.realObservedStats.totalAdminAdjustedXpNet >= 0 ? '+' : ''}${economyReport.realObservedStats.totalAdminAdjustedXpNet.toLocaleString('tr-TR')}`
                    : 'RLS Kısıtlı'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-3">
                <div className="text-[#B45309]">Kozmetik Mağaza Çıkışı</div>
                <div className="text-base font-extrabold text-[#92400E] mt-1">
                  {economyReport.realObservedStats.hasCrossStudentAccess
                    ? `-${economyReport.realObservedStats.totalStoreSpendXp.toLocaleString('tr-TR')}`
                    : 'RLS Kısıtlı'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                <div className="text-[#4B5563]">Ödül Talebi Çıkışı</div>
                <div className="text-base font-extrabold text-[#111827] mt-1">
                  {economyReport.realObservedStats.hasCrossStudentAccess
                    ? `-${economyReport.realObservedStats.totalRewardSpendXp.toLocaleString('tr-TR')}`
                    : 'RLS Kısıtlı'}
                </div>
              </div>
            </div>

            {economyReport.realObservedStats.hasCrossStudentAccess && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                <div className="rounded-2xl border border-[#E5E7EB] p-4 space-y-2 text-xs">
                  <div className="font-extrabold text-[#111827]">En Çok Satın Alınan Kozmetikler</div>
                  {economyReport.realObservedStats.topPurchasedItems.length === 0 ? (
                    <div className="text-[#6B7280]">Henüz kaydedilmiş mağaza satın alması yok.</div>
                  ) : (
                    economyReport.realObservedStats.topPurchasedItems.map((it) => (
                      <div key={it.itemId} className="flex items-center justify-between py-1 border-b border-[#F3F4F6] last:border-0">
                        <span className="font-semibold text-[#111827]">{it.name}</span>
                        <span className="font-bold text-[#0F766E] tabular-nums">
                          {it.count} adet · {it.totalXp.toLocaleString('tr-TR')} XP
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className="rounded-2xl border border-[#E5E7EB] p-4 space-y-2 text-xs">
                  <div className="font-extrabold text-[#111827]">Hiç Satın Alınmayan Aktif Ürün Örnekleri</div>
                  {economyReport.realObservedStats.leastPurchasedActiveItems.length === 0 ? (
                    <div className="text-[#6B7280]">Tüm aktif ürünler en az 1 kez tercih edilmiş.</div>
                  ) : (
                    economyReport.realObservedStats.leastPurchasedActiveItems.slice(0, 6).map((it) => (
                      <div key={it.itemId} className="flex items-center justify-between py-1 border-b border-[#F3F4F6] last:border-0">
                        <span className="font-semibold text-[#111827]">{it.name}</span>
                        <span className="font-bold text-[#D97706] tabular-nums">
                          {it.priceXp.toLocaleString('tr-TR')} XP
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Rarity Pricing Calibration Table + Explicit Apply */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Nadirlik Bazlı Fiyat Kalibrasyon Tablosu ({economyReport.activePurchasableCount} Satın Alınabilir Eşya)
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Toplam Vitrin Değeri: <strong>{economyReport.totalPurchasableCatalogValueXp.toLocaleString('tr-TR')} XP</strong> · Fiyatlar açık onayınız olmadan otomatik değişmez.
                </p>
              </div>
              {onApplyGameWorldCatalogPrices && (
                <button
                  type="button"
                  onClick={() => setConfirmApplyPricesOpen(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" /> Önerilen Fiyatları Kataloğa Uygula
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[#6B7280] font-bold">
                    <th className="py-2.5 px-3">Nadirlik</th>
                    <th className="py-2.5 px-3">Eşya Sayısı</th>
                    <th className="py-2.5 px-3">Mevcut Ort. Fiyat</th>
                    <th className="py-2.5 px-3">Önerilen Ort. Fiyat</th>
                    <th className="py-2.5 px-3">Medyan Kazanım Süresi</th>
                    <th className="py-2.5 px-3">Hedef Bant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] tabular-nums">
                  {economyReport.rarityBreakdown.map((row) => (
                    <tr key={row.rarity}>
                      <td className="py-2.5 px-3 font-extrabold text-[#111827]">{row.label}</td>
                      <td className="py-2.5 px-3 text-[#4B5563]">{row.count}</td>
                      <td className="py-2.5 px-3 font-bold text-[#D97706]">
                        {row.avgPriceXp.toLocaleString('tr-TR')} XP
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#0F766E]">
                        {row.recommendedAvgXp.toLocaleString('tr-TR')} XP
                      </td>
                      <td className="py-2.5 px-3 text-[#111827]">{row.medianEarnDays} gün</td>
                      <td className="py-2.5 px-3 text-[#6B7280]">{row.targetRangeLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'direct-xp' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Student Picker & Form */}
            <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Süper Yönetici Doğrudan XP Ekleme / Çıkarma Merkezi
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Bu işlem yalnızca öğrencinin <strong>Harcanabilir XP (<code className="font-mono">profiles.xp</code>)</strong> bakiyesini değiştirir.
                  <strong> Kalıcı Akademik XP (<code className="font-mono">earned_xp_total</code>) ve Sezon / Haftalık Skoruna dokunulmaz.</strong>
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-[#111827] mb-1">Öğrenci Ara ve Seç</label>
                  <input
                    type="text"
                    value={directStudentSearch}
                    onChange={(e) => setDirectStudentSearch(e.target.value)}
                    placeholder="İsim veya e-posta ile filtrele..."
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] mb-2"
                  />
                  <select
                    value={selectedDirectStudent?.id || ''}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5E7EB] bg-white font-bold text-[#111827]"
                  >
                    {filteredDirectStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.full_name} ({st.email}) — {(st.xp || 0).toLocaleString('tr-TR')} XP
                      </option>
                    ))}
                  </select>
                </div>

                {selectedDirectStudent && (
                  <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                    <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] p-3">
                      <div className="text-[11px] text-[#0F766E] font-semibold">Harcanabilir XP</div>
                      <div className="text-base font-extrabold text-[#115E59]">
                        {(selectedDirectStudent.xp || 0).toLocaleString('tr-TR')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                      <div className="text-[11px] text-[#6B7280] font-semibold">Kalıcı Akademik XP</div>
                      <div className="text-base font-extrabold text-[#111827]">
                        {(selectedDirectStudent.earned_xp_total || 0).toLocaleString('tr-TR')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3">
                      <div className="text-[11px] text-[#6B7280] font-semibold">Haftalık / Sezon</div>
                      <div className="text-base font-extrabold text-[#111827]">
                        {(selectedDirectStudent.weekly_xp || 0).toLocaleString('tr-TR')}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[#111827] mb-1">İşlem Türü</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDirectOp('add')}
                        className={`min-h-[40px] rounded-xl font-bold border ${
                          directOp === 'add'
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#4B5563] border-[#E5E7EB]'
                        }`}
                      >
                        + XP Ekle
                      </button>
                      <button
                        type="button"
                        onClick={() => setDirectOp('remove')}
                        className={`min-h-[40px] rounded-xl font-bold border ${
                          directOp === 'remove'
                            ? 'bg-[#DC2626] text-white border-[#DC2626]'
                            : 'bg-white text-[#4B5563] border-[#E5E7EB]'
                        }`}
                      >
                        - XP Çıkar
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-[#111827] mb-1">XP Miktarı (Pozitif Tam Sayı)</label>
                    <input
                      type="number"
                      min={1}
                      max={1000000}
                      step={1}
                      value={directAmountStr}
                      onChange={(e) => setDirectAmountStr(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#E5E7EB] bg-white font-extrabold text-[#111827] tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#111827] mb-1">Zorunlu İşlem Gerekçesi</label>
                  <textarea
                    rows={3}
                    value={directReason}
                    onChange={(e) => setDirectReason(e.target.value)}
                    placeholder="Örn: Teknik telafi, yarışma ödülü düzeltmesi veya hatalı yükleme iadesi..."
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#111827]"
                  />
                </div>

                {/* Live Pre/Post Preview */}
                {selectedDirectStudent && (
                  <div
                    className={`rounded-2xl p-3.5 border text-xs tabular-nums ${
                      wouldGoNegative || !isValidPositiveInt
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#111827]'
                    }`}
                  >
                    <div className="font-bold">Önizleme:</div>
                    <div className="mt-1">
                      Harcanabilir XP:{' '}
                      <strong>{directPreXp.toLocaleString('tr-TR')} XP</strong> →{' '}
                      <strong>{directPostXp.toLocaleString('tr-TR')} XP</strong>
                      {wouldGoNegative && ' (HATA: Bakiye 0 altına inemez!)'}
                      {!isValidPositiveInt && ' (HATA: Pozitif tam sayı girin!)'}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!selectedDirectStudent || !isValidPositiveInt || wouldGoNegative || directReason.trim().length < 3}
                  onClick={handleOpenDirectConfirm}
                  className="w-full min-h-[44px] rounded-xl bg-[#111827] hover:bg-[#1F2937] disabled:opacity-50 text-white text-xs font-extrabold"
                >
                  Önizleme ve İkinci Onaya Geç
                </button>

                {directLastResult && (
                  <div
                    className={`rounded-2xl p-3.5 border text-xs ${
                      directLastResult.ok
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                    }`}
                  >
                    <div className="font-bold">{directLastResult.message}</div>
                    {directLastResult.ledgerWarning && (
                      <div className="mt-1 text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-2">
                        {directLastResult.ledgerWarning}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Selected Student Transaction Ledger */}
            <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Seçili Öğrencinin XP Hareket Geçmişi ({selectedStudentTransactions.length})
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {adminXpTransactionsError
                    ? 'RLS kısıtı nedeniyle öğrenci geçmişi tam listelenemiyor.'
                    : `${selectedDirectStudent?.full_name || 'Öğrenci'} için doğrulanmış XP işlem satırları.`}
                </p>
              </div>
              {selectedStudentTransactions.length === 0 ? (
                <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-6 text-center text-xs text-[#6B7280]">
                  Görüntülenebilen XP hareketi bulunamadı.
                </div>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {selectedStudentTransactions.map((tx) => {
                    const cls = classifyXpTransaction(tx);
                    return (
                      <div
                        key={tx.id}
                        className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#111827] truncate">{tx.label}</div>
                          <div className="text-[11px] text-[#6B7280]">
                            {new Date(tx.created_at).toLocaleString('tr-TR')} · {cls}
                            {tx.reason ? ` · ${tx.reason}` : ''}
                          </div>
                        </div>
                        <span
                          className={`font-extrabold tabular-nums shrink-0 ${
                            tx.amount >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                          }`}
                        >
                          {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} XP
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="space-y-6">
          {/* Abnormal XP Detection Card */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      xpAnomalies.length > 0 ? 'text-[#D97706]' : 'text-[#0F766E]'
                    }`}
                  />
                  Anormal XP Tespiti ({xpAnomalies.length})
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Günlük &gt;400 XP artışı, 10 dakikada ≥4 pozitif işlem ve koç günlük XP tavanının ≥%80 kullanımı otomatik izlenir.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                  xpAnomalies.length > 0
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                    : 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                }`}
              >
                {xpAnomalies.length > 0 ? `${xpAnomalies.length} Uyarı İncelenmeli` : 'Anomali Yok'}
              </span>
            </div>

            {xpAnomalies.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] text-xs font-semibold text-[#0F766E]">
                Aktif işlem zincirinde anormal XP artışı veya koç limit aşımı tespit edilmedi.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {xpAnomalies.map((an) => (
                  <div
                    key={an.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
                      an.severity === 'high'
                        ? 'bg-[#FEF2F2] border-[#FECACA]'
                        : 'bg-[#FFFBEB] border-[#FDE68A]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`font-bold ${
                          an.severity === 'high' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {an.title}
                      </div>
                      <div className="text-[11px] text-[#4B5563] mt-0.5">{an.detail}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (an.filterStudentId) {
                          setStudentFilterId(an.filterStudentId);
                          setCoachFilterId('all');
                        } else if (an.filterCoachId) {
                          setCoachFilterId(an.filterCoachId);
                          setStudentFilterId('all');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E7EB] hover:border-[#0F766E] text-[11px] font-bold text-[#111827] shrink-0"
                    >
                      Filtrele
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Coach Portfolio Summary */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#111827] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0F766E]" />
                  Koç Portföy ve Manuel XP Özeti ({coachSummaries.length} Koç)
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Tüm koçların bağlı öğrenci sayıları, ortalama lig XP&apos;si ve manuel XP işlem hacimleri.
                </p>
              </div>
              {coachFilterId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCoachFilterId('all')}
                  className="text-xs font-bold text-[#0F766E] hover:underline"
                >
                  Tüm Koçları Göster
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280] font-semibold">
                    <th className="py-3 px-4">Akademik Koç</th>
                    <th className="py-3 px-3 text-right">Bağlı Öğrenci</th>
                    <th className="py-3 px-3 text-right">Ort. Öğrenci Lig XP</th>
                    <th className="py-3 px-3 text-right">Manuel XP İşlem</th>
                    <th className="py-3 px-3 text-right">Toplam Manuel XP</th>
                    <th className="py-3 px-4 text-right">İnceleme</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                  {coachSummaries.map((cs) => (
                    <tr
                      key={cs.coach.id}
                      className={coachFilterId === cs.coach.id ? 'bg-[#F0FDFA]' : 'hover:bg-[#F9FAFB]'}
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#111827]">{cs.coach.full_name}</div>
                        <div className="text-[11px] text-[#6B7280]">{cs.coach.email}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[#111827]">
                        {cs.studentCount}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-[#0F766E]">
                        {cs.avgEarnedXp} XP
                      </td>
                      <td className="py-3 px-3 text-right text-[#111827]">
                        {cs.manualActionCount}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[#D97706]">
                        +{cs.totalManualGranted} XP
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setCoachFilterId((prev) =>
                              prev === cs.coach.id ? 'all' : cs.coach.id
                            )
                          }
                          className="min-h-[34px] px-3 py-1 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#0F766E] text-[11px] font-bold text-[#111827] transition"
                        >
                          {coachFilterId === cs.coach.id ? 'Filtreyi Kaldır' : 'İşlemlerini Filtrele'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Global XP Audit Ledger */}
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#111827]">
                  Global XP İşlem ve Denetim Geçmişi ({filteredLedgerRows.length})
                </h4>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Geçmiş XP kayıtları asla silinmez; hatalı işlemler yalnızca Ters Kayıt ile denkleştirilir.
                </p>
              </div>
              <span className="text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Denetlenebilir Kayıt Zinciri
              </span>
            </div>

            {/* Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="sm:col-span-2 relative">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Öğrenci, yapan kişi, neden veya kural ara..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827]"
                />
              </div>
              <select
                value={coachFilterId}
                onChange={(e) => setCoachFilterId(e.target.value)}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827]"
              >
                <option value="all">Tüm Koçlar</option>
                {coaches.map((c) => (
                  <option key={c.id} value={c.id}>
                    Koç: {c.full_name}
                  </option>
                ))}
              </select>
              <select
                value={studentFilterId}
                onChange={(e) => setStudentFilterId(e.target.value)}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827]"
              >
                <option value="all">Tüm Öğrenciler</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(
                    e.target.value as 'all' | 'grant' | 'revoke' | 'reversal' | 'rule'
                  )
                }
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827]"
              >
                <option value="all">Tüm İşlem Türleri</option>
                <option value="grant">Manuel XP Ekleme</option>
                <option value="revoke">XP Geri Alma</option>
                <option value="reversal">Ters Kayıt</option>
                <option value="rule">Otomatik Kural XP</option>
              </select>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="min-h-[42px] px-2 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] tabular-nums"
                  title="Başlangıç"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="min-h-[42px] px-2 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] tabular-nums"
                  title="Bitiş"
                />
              </div>
            </div>

            {filteredLedgerRows.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-10 text-center bg-[#F9FAFB] rounded-xl border border-[#E5E7EB]">
                Seçili filtrelere uygun XP işlem kaydı bulunmuyor.
              </p>
            ) : (
              <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280] font-semibold">
                      <th className="py-3 px-4">Kullanıcı</th>
                      <th className="py-3 px-3">İşlem Türü</th>
                      <th className="py-3 px-3 text-right">+/- XP</th>
                      <th className="py-3 px-4">Neden</th>
                      <th className="py-3 px-3">Yapan Kişi</th>
                      <th className="py-3 px-3">Tarih</th>
                      <th className="py-3 px-3">Kural / Kayıt</th>
                      <th className="py-3 px-4 text-right">Ters Kayıt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                    {filteredLedgerRows.slice(0, 150).map((r) => {
                      const alreadyReversed = reversedOriginalIds.has(r.id);
                      const canReverse =
                        Boolean(r.rawTx) &&
                        r.actionType !== 'reversal' &&
                        !alreadyReversed &&
                        r.amount !== 0;

                      return (
                        <tr key={r.id} className="hover:bg-[#F9FAFB]">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-bold text-[#111827]">{r.userName}</div>
                            <div className="text-[11px] text-[#6B7280]">{r.userRole}</div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-semibold">
                            {r.actionType === 'reversal'
                              ? 'Ters Kayıt'
                              : r.actionType === 'grant'
                              ? 'Manuel Ekleme'
                              : r.actionType === 'revoke'
                              ? 'Geri Alma'
                              : 'Otomatik Kural'}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono font-bold whitespace-nowrap ${
                              r.amount >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                            }`}
                          >
                            {r.amount === 0
                              ? 'Bilgi'
                              : r.amount > 0
                              ? `+${r.amount} XP`
                              : `${r.amount} XP`}
                          </td>
                          <td className="py-3 px-4 max-w-[260px]">
                            <div className="truncate font-medium text-[#111827]" title={r.reason}>
                              {r.reason}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                            {r.actorName} · {r.actorRole}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                            {new Date(r.createdAt).toLocaleDateString('tr-TR')}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[#6B7280]">
                            {r.ruleTitle !== '—' ? r.ruleTitle : r.relatedEntity}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {alreadyReversed ? (
                              <span className="text-[11px] font-semibold text-[#D97706]">
                                Terslendi
                              </span>
                            ) : canReverse ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setReversalRow(r);
                                  setReversalReason('');
                                }}
                                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-[11px] font-bold inline-flex items-center gap-1 transition"
                              >
                                <RotateCcw className="w-3 h-3" /> Ters Kayıt
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#9CA3AF]">—</span>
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
        </div>
      )}

      {/* Admin Reversal Modal */}
      {reversalRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FFFBEB] border-b border-[#FDE68A] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#B45309] font-bold text-sm">
                <AlertTriangle className="w-4 h-4" />
                <span>Yönetici XP Ters Kaydı</span>
              </div>
              <button
                type="button"
                disabled={reversing}
                onClick={() => setReversalRow(null)}
                className="p-1.5 rounded-lg hover:bg-[#FEF3C7] text-[#B45309]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs space-y-1">
                <div className="font-bold text-[#111827]">
                  {reversalRow.userName} ·{' '}
                  {reversalRow.amount >= 0 ? `+${reversalRow.amount}` : reversalRow.amount} XP
                </div>
                <div className="text-[#6B7280]">{reversalRow.reason}</div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Ters Kayıt Gerekçesi (Zorunlu)
                </label>
                <textarea
                  rows={3}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Denetim günlüğüne işlenecek açıklama..."
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#111827]"
                />
              </div>
              <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={reversing}
                  onClick={() => setReversalRow(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] text-xs font-semibold text-[#111827]"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={reversing || reversalReason.trim().length < 3}
                  onClick={() => void handleConfirmReversal()}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold disabled:opacity-60"
                >
                  {reversing ? 'İşleniyor...' : 'Ters Kayıt Oluştur'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Second Confirmation Modal for Super Admin Direct XP Adjustment */}
      {directConfirmOpen && selectedDirectStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <div className="font-extrabold text-sm">İkinci Onay — Süper Yönetici XP İşlemi</div>
              <button
                type="button"
                disabled={directSubmitting}
                onClick={() => setDirectConfirmOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5 space-y-1.5">
                <div>
                  <span className="text-[#6B7280]">Öğrenci:</span>{' '}
                  <strong className="text-[#111827]">{selectedDirectStudent.full_name}</strong>
                </div>
                <div>
                  <span className="text-[#6B7280]">İşlem:</span>{' '}
                  <strong className={directOp === 'add' ? 'text-[#0F766E]' : 'text-[#DC2626]'}>
                    {directOp === 'add' ? `+${parsedDirectAmount}` : `-${parsedDirectAmount}`} Harcanabilir XP
                  </strong>
                </div>
                <div>
                  <span className="text-[#6B7280]">Bakiye Değişimi:</span>{' '}
                  <strong className="text-[#111827] tabular-nums">
                    {directPreXp.toLocaleString('tr-TR')} → {directPostXp.toLocaleString('tr-TR')} XP
                  </strong>
                </div>
                <div>
                  <span className="text-[#6B7280]">Gerekçe:</span>{' '}
                  <span className="text-[#111827]">{directReason}</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] p-3 text-[#0F766E] font-semibold">
                Garanti: Öğrencinin Kalıcı Akademik XP ({(selectedDirectStudent.earned_xp_total || 0).toLocaleString('tr-TR')}) ve Sezon/Haftalık skoru ({(selectedDirectStudent.weekly_xp || 0).toLocaleString('tr-TR')}) değiştirilmeyecektir.
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={directSubmitting}
                  onClick={() => setDirectConfirmOpen(false)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] text-[#111827] font-bold"
                >
                  İptal
                </button>
                <button
                  type="button"
                  disabled={directSubmitting}
                  onClick={() => void handleConfirmDirectXp()}
                  className={`flex-1 min-h-[42px] rounded-xl text-white font-extrabold disabled:opacity-60 ${
                    directOp === 'add' ? 'bg-[#0F766E] hover:bg-[#115E59]' : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                  }`}
                >
                  {directSubmitting ? 'Uygulanıyor...' : 'Kesin Onayla & Kaydet'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Applying Recommended Economy Prices */}
      {confirmApplyPricesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D16]/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] p-5 space-y-4 text-xs">
            <h5 className="text-sm font-extrabold text-[#111827]">
              Önerilen Ekonomi Fiyatlarını Kataloğa Yayınla
            </h5>
            <p className="text-[#4B5563]">
              Bu işlem katalogdaki satın alınabilir kozmetiklerin fiyatlarını medyan günlük{' '}
              <strong>{economyReport.incomeProfile.medianDailyXp} XP</strong> akademik kazanım bazına ve nadirlik hedeflerine göre kalibre edip doğrudan canlı oyun konfigürasyonuna yayınlayacaktır.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={applyingPrices}
                onClick={() => setConfirmApplyPricesOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#F3F4F6] font-bold text-[#111827]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={applyingPrices}
                onClick={() => void handleConfirmApplyRecommendedPrices()}
                className="px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-extrabold disabled:opacity-60"
              >
                {applyingPrices ? 'Yayınlanıyor...' : 'Onayla ve Yayınla'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
