import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Eye,
  History,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  StudentProfile,
  XpEconomyConfig,
  XpManagementLog,
  XpTopUpOrder,
  XpTransaction,
} from '../../types';
import { DEFAULT_XP_ECONOMY_CONFIG } from '../../config/leagueAndXpConfig';
import type { SafeDeleteResult } from '../../services/supabasePersistence';
import {
  getXpTopUpReceiptSignedUrl,
  XP_TOPUP_STATUS_META,
} from '../../services/xpTopUpService';
import {
  createDefaultPortfolioFilterState,
  matchesPortfolioDateRange,
  matchesPortfolioStudentFilter,
  PortfolioFilterBar,
  PortfolioFilterState,
} from './PortfolioFilterBar';

interface CoachXpManagementSectionProps {
  student: StudentProfile;
  coachStudents?: Partial<StudentProfile>[];
  coachName: string;
  xpLogs: XpManagementLog[];
  portfolioXpTransactions?: XpTransaction[];
  xpEconomyConfig?: XpEconomyConfig;
  xpTopUpOrders?: XpTopUpOrder[];
  xpTopUpSchemaReady?: boolean;
  requestedSubTab?: 'history' | 'grant' | 'revoke' | 'topup_requests';
  onConsumeRequestedSubTab?: () => void;
  onMarkTopUpUnderReview?: (orderId: string, note?: string) => Promise<{ ok: boolean; error?: string }>;
  onApproveTopUpOrder?: (
    orderId: string,
    bankConfirmed: boolean,
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRejectTopUpOrder?: (orderId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  onGrantXp: (
    amount: number,
    reason: string,
    targetStudentId?: string,
    ruleId?: string
  ) => void;
  onRevokeXp: (amount: number, reason: string, targetStudentId?: string) => void;
  onReverseXpTransaction?: (
    tx: XpTransaction,
    targetStudentId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteXpLog?: (logId: string) => Promise<SafeDeleteResult>;
}

interface UnifiedXpMovement {
  id: string;
  studentId: string;
  studentName: string;
  studentObj: Partial<StudentProfile> | null;
  actionType: 'grant' | 'revoke' | 'reversal' | 'rule';
  amount: number;
  label: string;
  reason: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
  relatedEntityLabel: string;
  ruleTitle: string;
  reversalOfId?: string;
  rawTx: XpTransaction;
}

const ENTITY_LABEL_MAP: Record<string, string> = {
  study_log: 'Çalışma Kaydı',
  study_proof: 'Kanıt Onayı',
  study_task: 'Görev',
  exam_result: 'Deneme',
  daily_question: 'Günün Sorusu',
  pomodoro: 'Odak Oturumu',
  reward_claim: 'Ödül Talebi',
  manual: 'Manuel İşlem',
  reversal: 'Ters Kayıt',
};

export function CoachXpManagementSection({
  student,
  coachStudents = [],
  coachName,
  xpLogs,
  portfolioXpTransactions = [],
  xpEconomyConfig = DEFAULT_XP_ECONOMY_CONFIG,
  xpTopUpOrders = [],
  xpTopUpSchemaReady = true,
  requestedSubTab,
  onConsumeRequestedSubTab,
  onMarkTopUpUnderReview,
  onApproveTopUpOrder,
  onRejectTopUpOrder,
  onGrantXp,
  onRevokeXp,
  onReverseXpTransaction,
}: CoachXpManagementSectionProps) {
  const [tab, setTab] = useState<'history' | 'grant' | 'revoke' | 'topup_requests'>(
    requestedSubTab || 'history'
  );
  const [targetStudentId, setTargetStudentId] = useState<string>(
    student.id || coachStudents[0]?.id || ''
  );
  const [amount, setAmount] = useState<number>(100);
  const [selectedRuleId, setSelectedRuleId] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [filter, setFilter] = useState<PortfolioFilterState>(() =>
    createDefaultPortfolioFilterState()
  );
  const [reversalTarget, setReversalTarget] = useState<UnifiedXpMovement | null>(null);
  const [reversalReason, setReversalReason] = useState<string>('');
  const [reversingId, setReversingId] = useState<string | null>(null);

  // XP Paketi Havale/EFT Talepleri durumu
  const [topUpStatusFilter, setTopUpStatusFilter] = useState<'pending' | 'completed' | 'all'>('pending');
  const [bankConfirmedMap, setBankConfirmedMap] = useState<Record<string, boolean>>({});
  const [reviewNoteMap, setReviewNoteMap] = useState<Record<string, string>>({});
  const [rejectReasonMap, setRejectReasonMap] = useState<Record<string, string>>({});
  const [rejectOpenId, setRejectOpenId] = useState<string | null>(null);
  const [topUpBusyId, setTopUpBusyId] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<{
    title: string;
    url: string;
    mime?: string | null;
  } | null>(null);

  useEffect(() => {
    if (requestedSubTab) {
      setTab(requestedSubTab);
      onConsumeRequestedSubTab?.();
    }
  }, [requestedSubTab, onConsumeRequestedSubTab]);

  const pendingTopUpCount = useMemo(
    () =>
      xpTopUpOrders.filter(
        (o) =>
          o.status === 'submitted' || o.status === 'under_review' || o.status === 'bank_verified'
      ).length,
    [xpTopUpOrders]
  );

  const filteredTopUpOrders = useMemo(() => {
    return xpTopUpOrders.filter((o) => {
      if (topUpStatusFilter === 'pending') {
        return o.status === 'submitted' || o.status === 'under_review' || o.status === 'bank_verified';
      }
      if (topUpStatusFilter === 'completed') {
        return o.status === 'xp_loaded' || o.status === 'rejected' || o.status === 'cancelled';
      }
      return true;
    });
  }, [xpTopUpOrders, topUpStatusFilter]);

  const availableStudents = useMemo(() => {
    const map = new Map<string, Partial<StudentProfile>>();
    coachStudents.forEach((cs) => {
      if (cs.id) map.set(cs.id, cs);
    });
    if (student.id && !map.has(student.id)) {
      map.set(student.id, student);
    }
    return Array.from(map.values());
  }, [coachStudents, student]);

  useEffect(() => {
    if (!targetStudentId || !availableStudents.some((s) => s.id === targetStudentId)) {
      setTargetStudentId(student.id || availableStudents[0]?.id || '');
    }
  }, [availableStudents, student.id, targetStudentId]);

  const targetStudent = useMemo(
    () =>
      availableStudents.find((s) => s.id === targetStudentId) ||
      (student.id ? student : null),
    [availableStudents, targetStudentId, student]
  );

  const targetSpendableXp = Number(targetStudent?.xp ?? 0);
  const targetEarnedXp = Number(targetStudent?.earned_xp_total ?? 0);

  const coachLimits = xpEconomyConfig.coachLimits;
  const activeRules = useMemo(
    () => xpEconomyConfig.rules.filter((r) => r.active),
    [xpEconomyConfig.rules]
  );

  // Merge portfolioXpTransactions + xpLogs (avoiding duplicate IDs)
  const unifiedMovements: UnifiedXpMovement[] = useMemo(() => {
    const studentMap = new Map<string, Partial<StudentProfile>>();
    availableStudents.forEach((s) => {
      if (s.id) studentMap.set(s.id, s);
    });
    const ruleMap = new Map<string, string>();
    xpEconomyConfig.rules.forEach((r) => ruleMap.set(r.id, r.title));

    const resultMap = new Map<string, UnifiedXpMovement>();

    portfolioXpTransactions.forEach((tx) => {
      const sid = tx.user_id || student.id || '';
      const stObj = studentMap.get(sid) || null;
      const isReversal = Boolean(tx.reversal_of_id) || tx.event_key === 'xp_reversal';
      const actionType: UnifiedXpMovement['actionType'] = isReversal
        ? 'reversal'
        : tx.source === 'koc_xp_ekleme'
        ? 'grant'
        : tx.source === 'koc_xp_geri_alma' || tx.amount < 0
        ? 'revoke'
        : 'rule';

      resultMap.set(tx.id, {
        id: tx.id,
        studentId: sid,
        studentName: stObj?.full_name || student.full_name || 'Öğrenci',
        studentObj: stObj,
        actionType,
        amount: tx.amount,
        label: tx.label,
        reason: tx.reason || tx.label,
        actorName:
          tx.actor_name ||
          (tx.source === 'koc_xp_ekleme' || tx.source === 'koc_xp_geri_alma'
            ? coachName
            : 'Sistem'),
        actorRole:
          tx.actor_role === 'admin'
            ? 'Süper Yönetici'
            : tx.actor_role === 'coach' ||
              tx.source === 'koc_xp_ekleme' ||
              tx.source === 'koc_xp_geri_alma'
            ? 'Koç'
            : 'Öğrenci / Sistem',
        createdAt: tx.created_at,
        relatedEntityLabel: tx.related_entity_type
          ? ENTITY_LABEL_MAP[tx.related_entity_type] || tx.related_entity_type
          : tx.source === 'koc_xp_ekleme' || tx.source === 'koc_xp_geri_alma'
          ? 'Manuel İşlem'
          : 'Otomatik Kural',
        ruleTitle: (tx.rule_id && ruleMap.get(tx.rule_id)) || '—',
        reversalOfId: tx.reversal_of_id,
        rawTx: tx,
      });
    });

    xpLogs.forEach((log) => {
      if (resultMap.has(log.id)) return;
      const sid = log.student_id || student.id || '';
      const stObj = studentMap.get(sid) || null;
      const signedAmount =
        log.type === 'revoke' ? -Math.abs(log.amount) : Math.abs(log.amount);
      const rawTx: XpTransaction = {
        id: log.id,
        user_id: sid,
        action_key: log.id,
        source: log.type === 'revoke' ? 'koc_xp_geri_alma' : 'koc_xp_ekleme',
        label: log.reason,
        amount: signedAmount,
        created_at: log.created_at,
        actor_id: log.coach_id,
        actor_name: log.coach_name,
        actor_role: log.actor_role || 'coach',
        reason: log.reason,
        rule_id: log.rule_id,
        related_entity_type: log.related_entity_type || 'manual',
        related_entity_id: log.related_entity_id,
        reversal_of_id: log.reversal_of_id,
      };
      resultMap.set(log.id, {
        id: log.id,
        studentId: sid,
        studentName: log.student_name || stObj?.full_name || 'Öğrenci',
        studentObj: stObj,
        actionType: log.type === 'reversal' ? 'reversal' : log.type,
        amount: signedAmount,
        label: log.reason,
        reason: log.reason,
        actorName: log.coach_name || coachName,
        actorRole: log.actor_role === 'admin' ? 'Süper Yönetici' : 'Koç',
        createdAt: log.created_at,
        relatedEntityLabel: log.related_entity_type
          ? ENTITY_LABEL_MAP[log.related_entity_type] || log.related_entity_type
          : 'Manuel İşlem',
        ruleTitle: (log.rule_id && ruleMap.get(log.rule_id)) || '—',
        reversalOfId: log.reversal_of_id,
        rawTx,
      });
    });

    return Array.from(resultMap.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  }, [portfolioXpTransactions, xpLogs, availableStudents, student, coachName, xpEconomyConfig.rules]);

  const reversedOriginalIds = useMemo(() => {
    const set = new Set<string>();
    unifiedMovements.forEach((m) => {
      if (m.reversalOfId) set.add(m.reversalOfId);
    });
    return set;
  }, [unifiedMovements]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayCoachGrantedXp = useMemo(() => {
    return unifiedMovements
      .filter(
        (m) =>
          m.actionType === 'grant' &&
          m.amount > 0 &&
          (m.createdAt || '').slice(0, 10) === todayIso
      )
      .reduce((acc, m) => acc + m.amount, 0);
  }, [unifiedMovements, todayIso]);

  const remainingDailyCap = Math.max(0, coachLimits.dailyGrantCap - todayCoachGrantedXp);

  const filteredMovements = useMemo(() => {
    const q = filter.searchQuery.trim().toLowerCase();
    return unifiedMovements.filter((m) => {
      if (m.studentObj && !matchesPortfolioStudentFilter(m.studentObj, filter)) {
        return false;
      }
      if (!m.studentObj && filter.studentId !== 'all' && m.studentId !== filter.studentId) {
        return false;
      }
      if (filter.itemStatus !== 'all' && m.actionType !== filter.itemStatus) {
        return false;
      }
      if (!matchesPortfolioDateRange(m.createdAt, filter)) {
        return false;
      }
      if (q) {
        const hay = [
          m.studentName,
          m.label,
          m.reason,
          m.actorName,
          m.ruleTitle,
          m.relatedEntityLabel,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedMovements, filter]);

  const kpis = useMemo(() => {
    const reversalCount = unifiedMovements.filter((m) => m.actionType === 'reversal').length;
    const totalPositive = unifiedMovements
      .filter((m) => m.amount > 0)
      .reduce((acc, m) => acc + m.amount, 0);
    return {
      studentCount: availableStudents.length,
      todayCoachGrantedXp,
      remainingDailyCap,
      totalMovements: unifiedMovements.length,
      totalPositive,
      reversalCount,
    };
  }, [
    availableStudents.length,
    todayCoachGrantedXp,
    remainingDailyCap,
    unifiedMovements,
  ]);

  const handleAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!targetStudentId || !targetStudent) {
      setErrorMsg('Lütfen işlem yapılacak öğrenciyi seçiniz.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setErrorMsg('Geçerli bir XP miktarı girin.');
      return;
    }
    if (!reason.trim() || reason.trim().length < 3) {
      setErrorMsg('Lütfen en az 3 karakterlik işlem gerekçesi yazın.');
      return;
    }

    if (tab === 'grant') {
      if (amount > coachLimits.maxGrantPerAction) {
        setErrorMsg(
          `Tek seferde en fazla ${coachLimits.maxGrantPerAction} XP verebilirsiniz (Yönetici sınırı).`
        );
        return;
      }
      if (amount > remainingDailyCap) {
        setErrorMsg(
          `Günlük koç XP verme limitiniz (${coachLimits.dailyGrantCap} XP) dolmak üzere. Bugün kalan hak: ${remainingDailyCap} XP.`
        );
        return;
      }
    }

    if (tab === 'revoke') {
      if (!coachLimits.allowCoachRevoke) {
        setErrorMsg(
          'Yönetici politikası gereği doğrudan XP geri alma kapalıdır. Hatalı işlemler için Ters Kayıt kullanın.'
        );
        return;
      }
      if (amount > targetSpendableXp) {
        setErrorMsg(
          `${targetStudent.full_name} öğrencisinin mevcut harcanabilir XP bakiyesi (${targetSpendableXp} XP) düşülecek miktardan az olamaz.`
        );
        return;
      }
    }

    setSubmitting(true);
    if (tab === 'grant') {
      onGrantXp(amount, reason.trim(), targetStudentId, selectedRuleId || undefined);
      setSuccessMsg(
        `${targetStudent.full_name} hesabına ${amount} XP eklendi. Güncel harcanabilir bakiye: ${
          targetSpendableXp + amount
        } XP.`
      );
    } else {
      onRevokeXp(amount, reason.trim(), targetStudentId);
      setSuccessMsg(
        `${targetStudent.full_name} hesabından ${amount} XP geri alındı. Güncel bakiye: ${Math.max(
          0,
          targetSpendableXp - amount
        )} XP.`
      );
    }

    setReason('');
    setSelectedRuleId('');
    setAmount(Math.min(100, coachLimits.maxGrantPerAction));
    setTimeout(() => setSubmitting(false), 450);
  };

  const handleConfirmReversal = async () => {
    if (!reversalTarget || !onReverseXpTransaction) return;
    const trimmed = reversalReason.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Ters kayıt için en az 3 karakter açıklama girmelisiniz.');
      return;
    }
    setReversingId(reversalTarget.id);
    setErrorMsg(null);
    const res = await onReverseXpTransaction(
      reversalTarget.rawTx,
      reversalTarget.studentId,
      trimmed
    );
    setReversingId(null);
    if (!res.ok) {
      setErrorMsg(res.error || 'Ters kayıt oluşturulamadı.');
      setReversalTarget(null);
      setReversalReason('');
      return;
    }
    setSuccessMsg(
      `${reversalTarget.studentName} için "${reversalTarget.label}" işlemine karşılık ters kayıt oluşturuldu.`
    );
    setReversalTarget(null);
    setReversalReason('');
  };

  const handleViewTopUpReceipt = async (order: XpTopUpOrder) => {
    setErrorMsg(null);
    if (order.receipt_preview_data_url) {
      setReceiptModal({
        title: `${order.student_name || 'Öğrenci'} · ${order.reference_code}`,
        url: order.receipt_preview_data_url,
        mime: order.receipt_mime,
      });
      return;
    }
    if (!order.receipt_path) return;
    setTopUpBusyId(order.id);
    try {
      const res = await getXpTopUpReceiptSignedUrl(order.receipt_path);
      if (!res.ok || !res.url) {
        setErrorMsg(res.error || 'Dekont bağlantısı açılamadı.');
        return;
      }
      setReceiptModal({
        title: `${order.student_name || 'Öğrenci'} · ${order.reference_code}`,
        url: res.url,
        mime: order.receipt_mime,
      });
    } finally {
      setTopUpBusyId(null);
    }
  };

  const handleApproveTopUp = async (order: XpTopUpOrder) => {
    if (!onApproveTopUpOrder) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!bankConfirmedMap[order.id]) {
      setErrorMsg('Ödeme tutarının banka hesabınıza geçtiğini doğrulama kutusunu işaretlemelisiniz.');
      return;
    }
    setTopUpBusyId(order.id);
    try {
      const res = await onApproveTopUpOrder(order.id, true, reviewNoteMap[order.id] || '');
      if (!res.ok) {
        setErrorMsg(res.error || 'XP paketi onaylanamadı.');
        return;
      }
      setSuccessMsg(
        `${order.student_name || 'Öğrenci'} için ${order.reference_code} onaylandı ve ${order.total_xp_snapshot.toLocaleString('tr-TR')} Harcanabilir XP yüklendi (Kalıcı Akademik XP/Lig puanı korunur).`
      );
      setBankConfirmedMap((prev) => ({ ...prev, [order.id]: false }));
    } finally {
      setTopUpBusyId(null);
    }
  };

  const handleRejectTopUp = async (order: XpTopUpOrder) => {
    if (!onRejectTopUpOrder) return;
    const reasonText = (rejectReasonMap[order.id] || '').trim();
    if (reasonText.length < 3) {
      setErrorMsg('Reddetme işlemi için en az 3 karakter gerekçe yazılmalıdır.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setTopUpBusyId(order.id);
    try {
      const res = await onRejectTopUpOrder(order.id, reasonText);
      if (!res.ok) {
        setErrorMsg(res.error || 'Talep reddedilemedi.');
        return;
      }
      setSuccessMsg(`${order.reference_code} talebi gerekçeli olarak reddedildi.`);
      setRejectOpenId(null);
    } finally {
      setTopUpBusyId(null);
    }
  };

  const handleMarkUnderReview = async (order: XpTopUpOrder) => {
    if (!onMarkTopUpUnderReview) return;
    setErrorMsg(null);
    setTopUpBusyId(order.id);
    try {
      const res = await onMarkTopUpUnderReview(order.id, reviewNoteMap[order.id] || '');
      if (!res.ok) {
        setErrorMsg(res.error || 'İncelemeye alınamadı.');
      } else {
        setSuccessMsg(`${order.reference_code} talebi incelemeye alındı.`);
      }
    } finally {
      setTopUpBusyId(null);
    }
  };

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      {/* Header Banner */}
      <div className="bg-[#0F766E] rounded-2xl p-5 sm:p-6 text-white border border-[#115E59] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#99F6E4] flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-[#FDE68A]" /> Ödül Ekonomisi & Portföy XP Merkezi
          </div>
          <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            XP Yönetimi & İşlem Denetimi (Tüm Yetkili Öğrenciler)
          </h3>
          <p className="text-xs sm:text-sm text-[#CCFBF1] max-w-2xl leading-relaxed">
            Yetkili tüm öğrencilerinizin XP hareketlerini inceleyin, yönetici limitleri dahilinde gerekçeli XP tanımlayın veya geçmiş işlemleri silmeden Ters Kayıt ile düzeltin.
          </p>
        </div>

        <div className="bg-white/10 border border-white/20 rounded-xl p-4 text-left sm:text-right min-w-[230px] shrink-0 tabular-nums">
          <div className="text-xs text-[#CCFBF1] font-medium">
            Seçili Hedef: {targetStudent?.full_name || 'Seçilmedi'}
          </div>
          <div className="text-2xl font-extrabold text-[#FFFBEB] mt-0.5">
            {targetSpendableXp} XP
          </div>
          <div className="text-[11px] text-[#CCFBF1] mt-1">
            Harcanabilir · Lig Puanı: {targetEarnedXp} XP
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] text-[#6B7280] font-medium">Yetkili Öğrenci</div>
          <div className="text-2xl font-extrabold text-[#111827] mt-1">{kpis.studentCount}</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Portföy kapsamı</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] text-[#6B7280] font-medium">Bugün Koç XP</div>
          <div className="text-2xl font-extrabold text-[#0F766E] mt-1">
            {kpis.todayCoachGrantedXp} XP
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            Günlük Limit: {coachLimits.dailyGrantCap} XP
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] text-[#6B7280] font-medium">Kalan Günlük Hak</div>
          <div className="text-2xl font-extrabold text-[#D97706] mt-1">
            {kpis.remainingDailyCap} XP
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            İşlem Başı Maks: {coachLimits.maxGrantPerAction} XP
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] text-[#6B7280] font-medium">Toplam Hareket</div>
          <div className="text-2xl font-extrabold text-[#111827] mt-1">{kpis.totalMovements}</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Kayıtlı XP işlemi</div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white rounded-2xl border border-[#E5E7EB] p-4">
          <div className="text-[11px] text-[#6B7280] font-medium">Ters Kayıt</div>
          <div className="text-2xl font-extrabold text-[#111827] mt-1">{kpis.reversalCount}</div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Silmeden düzeltme</div>
        </div>
      </div>

      {/* Main Card with Tabs */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap border-b border-[#E5E7EB] gap-4 sm:gap-6 text-xs sm:text-sm font-semibold">
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`pb-3 border-b-2 transition flex items-center gap-2 ${
              tab === 'history'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <History className="w-4 h-4" /> Tüm XP Hareketleri ({unifiedMovements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('grant')}
            className={`pb-3 border-b-2 transition flex items-center gap-2 ${
              tab === 'grant'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <Plus className="w-4 h-4" /> XP Ver / Ödüllendir
          </button>
          <button
            type="button"
            onClick={() => setTab('revoke')}
            className={`pb-3 border-b-2 transition flex items-center gap-2 ${
              tab === 'revoke'
                ? 'border-[#DC2626] text-[#DC2626]'
                : 'border-transparent text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <Minus className="w-4 h-4" /> XP Geri Al
          </button>
          <button
            type="button"
            onClick={() => setTab('topup_requests')}
            className={`pb-3 border-b-2 transition flex items-center gap-2 ${
              tab === 'topup_requests'
                ? 'border-[#D97706] text-[#B45309]'
                : 'border-transparent text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <Receipt className="w-4 h-4 text-[#D97706]" />
            XP Paketi Havale Talepleri
            {pendingTopUpCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                {pendingTopUpCount}
              </span>
            )}
          </button>
        </div>

        {successMsg && (
          <div className="p-4 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-xs text-[#0F766E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0F766E]" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {tab === 'topup_requests' ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Manuel Ödeme Doğrulama Kuralı</div>
                  <p className="mt-0.5 leading-relaxed">
                    Öğrencinin gönderdiği Havale/EFT dekontunu inceleyin. Banka hesabınıza ödeme tutarı gerçekten geçtiyse doğrulama kutusunu işaretleyip XP yükleyin. Bu işlem yalnızca öğrencinin <strong>Harcanabilir XP</strong> bakiyesini artırır; Kalıcı Akademik XP ve haftalık lig sırası değişmez.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 shrink-0">
                {(
                  [
                    { id: 'pending', label: `Bekleyenler (${pendingTopUpCount})` },
                    { id: 'completed', label: 'Sonuçlananlar' },
                    { id: 'all', label: `Tümü (${xpTopUpOrders.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTopUpStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition ${
                      topUpStatusFilter === f.id
                        ? 'bg-[#111827] text-white'
                        : 'bg-white text-[#6B7280] border border-[#E5E7EB]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {!xpTopUpSchemaReady && (
              <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                Canlı sipariş tablosu Supabase üzerinde henüz oluşturulmamış (`supabase_xp_topup_leaderboard_security_migration.sql`). Demo oturumunda ise tarayıcı sandbox talepleri görüntülenir.
              </div>
            )}

            {filteredTopUpOrders.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#F9FAFB] border border-dashed border-[#E5E7EB] text-center text-xs text-[#6B7280]">
                Bu filtrede görüntülenecek XP paketi havale talebi bulunmuyor.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTopUpOrders.map((order) => {
                  const statusMeta =
                    XP_TOPUP_STATUS_META[order.status] || XP_TOPUP_STATUS_META.submitted;
                  const canProcess =
                    order.status === 'submitted' ||
                    order.status === 'under_review' ||
                    order.status === 'bank_verified';
                  const hasReceipt = Boolean(order.receipt_path || order.receipt_preview_data_url);
                  const isBusy = topUpBusyId === order.id;

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-3 text-xs"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold px-2.5 py-1 rounded-lg bg-[#111827] text-white text-[11px]">
                            {order.reference_code}
                          </span>
                          <span className="font-bold text-[#111827] text-sm">
                            {order.student_name || 'Öğrenci'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                          {order.is_demo_sandbox && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-700 text-[10px] font-bold">
                              Demo Sandbox
                            </span>
                          )}
                        </div>
                        <div className="font-extrabold text-[#111827] tabular-nums">
                          {order.package_name_snapshot} ·{' '}
                          <span className="text-[#0F766E]">
                            +{order.total_xp_snapshot.toLocaleString('tr-TR')} XP
                          </span>{' '}
                          ({order.amount_try_snapshot} {order.currency || 'TRY'})
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6B7280] tabular-nums">
                        <span>
                          Ana: {order.base_xp_snapshot} XP + Bonus: {order.bonus_xp_snapshot} XP
                        </span>
                        <span>Talep Tarihi: {new Date(order.created_at).toLocaleString('tr-TR')}</span>
                        {order.transfer_reference && (
                          <span className="font-semibold text-[#111827]">
                            Havale Ref: {order.transfer_reference}
                          </span>
                        )}
                      </div>

                      {order.student_note && (
                        <div className="rounded-xl bg-white border border-[#E5E7EB] px-3 py-2 text-[11px] text-[#374151]">
                          Öğrenci Notu: {order.student_note}
                        </div>
                      )}

                      {order.rejection_reason && (
                        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[11px] text-[#B91C1C] font-semibold">
                          Red Gerekçesi: {order.rejection_reason}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {hasReceipt ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleViewTopUpReceipt(order)}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#0F766E] font-bold text-[11px] inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" /> Dekontu İncele
                          </button>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB] text-[11px] text-[#6B7280]">
                            Dekont yüklenmedi
                          </span>
                        )}

                        {order.status === 'submitted' && onMarkTopUpUnderReview && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleMarkUnderReview(order)}
                            className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 font-bold text-[11px]"
                          >
                            İncelemeye Al
                          </button>
                        )}
                      </div>

                      {canProcess && (
                        <div className="pt-3 border-t border-[#E5E7EB] space-y-2.5">
                          <label className="flex items-center gap-2 font-semibold text-[#111827] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(bankConfirmedMap[order.id])}
                              onChange={(e) =>
                                setBankConfirmedMap((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 accent-[#0F766E] rounded"
                            />
                            <span>
                              Banka hesabıma ödeme tutarının ({order.amount_try_snapshot} TL) geçtiğini doğruladım
                            </span>
                          </label>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={reviewNoteMap[order.id] ?? order.review_note ?? ''}
                              onChange={(e) =>
                                setReviewNoteMap((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.value,
                                }))
                              }
                              placeholder="İsteğe bağlı inceleme / dekont notu..."
                              className="flex-1 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                            />
                            <button
                              type="button"
                              disabled={isBusy || !bankConfirmedMap[order.id]}
                              onClick={() => void handleApproveTopUp(order)}
                              className="min-h-[38px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {isBusy
                                ? 'İşleniyor...'
                                : `Ödeme Hesabıma Geçti — ${order.total_xp_snapshot.toLocaleString('tr-TR')} XP'yi Yükle`}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setRejectOpenId((prev) => (prev === order.id ? null : order.id))
                              }
                              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#DC2626] font-bold text-xs inline-flex items-center justify-center gap-1.5"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reddet
                            </button>
                          </div>

                          {rejectOpenId === order.id && (
                            <div className="rounded-xl bg-white border border-[#FECACA] p-3 flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={rejectReasonMap[order.id] || ''}
                                onChange={(e) =>
                                  setRejectReasonMap((prev) => ({
                                    ...prev,
                                    [order.id]: e.target.value,
                                  }))
                                }
                                placeholder="Reddetme gerekçesi (Zorunlu, en az 3 karakter)..."
                                className="flex-1 rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#111827] focus:outline-none focus:border-[#DC2626]"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRejectTopUp(order)}
                                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-xs"
                              >
                                Reddi Onayla
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : tab === 'history' ? (
          <div className="space-y-4">
            <PortfolioFilterBar
              filter={filter}
              onChange={setFilter}
              students={availableStudents}
              statusLabel="İşlem Türü"
              statusOptions={[
                { value: 'grant', label: 'Koç XP Ekleme' },
                { value: 'revoke', label: 'XP Geri Alma' },
                { value: 'reversal', label: 'Ters Kayıt' },
                { value: 'rule', label: 'Otomatik Kural XP' },
              ]}
              searchPlaceholder="Öğrenci, gerekçe, kural veya işlem yapan ara..."
              resultSummary={`${filteredMovements.length} / ${unifiedMovements.length} işlem`}
            />

            {filteredMovements.length === 0 ? (
              <p className="text-xs text-[#6B7280] py-10 text-center bg-[#F9FAFB] rounded-xl border border-[#E5E7EB]">
                Seçili filtrelere uygun XP işlem kaydı bulunmuyor.
              </p>
            ) : (
              <>
                {/* Desktop Audit Table */}
                <div className="hidden lg:block overflow-x-auto border border-[#E5E7EB] rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280] font-semibold">
                        <th className="py-3 px-4">Öğrenci</th>
                        <th className="py-3 px-3">İşlem Türü</th>
                        <th className="py-3 px-3 text-right">+/- XP</th>
                        <th className="py-3 px-4">Neden / Açıklama</th>
                        <th className="py-3 px-3">Yapan Kişi</th>
                        <th className="py-3 px-3">Tarih</th>
                        <th className="py-3 px-3">İlgili Kayıt</th>
                        <th className="py-3 px-3">Kural</th>
                        <th className="py-3 px-4 text-right">Ters Kayıt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                      {filteredMovements.slice(0, 120).map((m) => {
                        const alreadyReversed = reversedOriginalIds.has(m.id);
                        const canReverse =
                          Boolean(onReverseXpTransaction) &&
                          m.actionType !== 'reversal' &&
                          !alreadyReversed &&
                          m.amount !== 0;

                        return (
                          <tr key={m.id} className="hover:bg-[#F9FAFB]">
                            <td className="py-3 px-4 font-bold text-[#111827] whitespace-nowrap">
                              {m.studentName}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  m.actionType === 'reversal'
                                    ? 'text-[#D97706]'
                                    : m.amount >= 0
                                    ? 'text-[#0F766E]'
                                    : 'text-[#DC2626]'
                                }`}
                              >
                                {m.actionType === 'reversal'
                                  ? 'Ters Kayıt'
                                  : m.actionType === 'grant'
                                  ? 'Koç Ödülü'
                                  : m.actionType === 'revoke'
                                  ? 'Geri Alma'
                                  : 'Kazanım'}
                              </span>
                            </td>
                            <td
                              className={`py-3 px-3 text-right font-mono font-bold whitespace-nowrap ${
                                m.amount >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                              }`}
                            >
                              {m.amount >= 0 ? `+${m.amount}` : m.amount} XP
                            </td>
                            <td className="py-3 px-4 text-[#111827] max-w-[260px]">
                              <div className="truncate font-medium" title={m.reason}>
                                {m.reason}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-[#6B7280] whitespace-nowrap">
                              {m.actorName} · {m.actorRole}
                            </td>
                            <td className="py-3 px-3 text-[#6B7280] whitespace-nowrap">
                              {new Date(m.createdAt).toLocaleDateString('tr-TR')}
                            </td>
                            <td className="py-3 px-3 text-[#6B7280] whitespace-nowrap">
                              {m.relatedEntityLabel}
                            </td>
                            <td className="py-3 px-3 text-[#6B7280] whitespace-nowrap">
                              {m.ruleTitle}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {alreadyReversed ? (
                                <span className="text-[11px] font-semibold text-[#D97706]">
                                  Terslendi
                                </span>
                              ) : m.actionType === 'reversal' ? (
                                <span className="text-[11px] text-[#6B7280]">İptal Kaydı</span>
                              ) : canReverse ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReversalTarget(m);
                                    setReversalReason('');
                                  }}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-[11px] font-bold inline-flex items-center gap-1 transition"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Ters Kayıt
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

                {/* Mobile Cards */}
                <div className="lg:hidden divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-2xl overflow-hidden">
                  {filteredMovements.slice(0, 60).map((m) => {
                    const alreadyReversed = reversedOriginalIds.has(m.id);
                    const canReverse =
                      Boolean(onReverseXpTransaction) &&
                      m.actionType !== 'reversal' &&
                      !alreadyReversed &&
                      m.amount !== 0;

                    return (
                      <div key={m.id} className="p-4 space-y-2 text-xs bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[#111827] truncate">
                              {m.studentName}
                            </div>
                            <div className="text-[11px] text-[#6B7280]">
                              {m.actorName} ({m.actorRole}) ·{' '}
                              {new Date(m.createdAt).toLocaleDateString('tr-TR')}
                            </div>
                          </div>
                          <span
                            className={`font-mono font-bold text-sm tabular-nums shrink-0 ${
                              m.amount >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                            }`}
                          >
                            {m.amount >= 0 ? `+${m.amount}` : m.amount} XP
                          </span>
                        </div>
                        <div className="text-[#111827] font-medium">{m.reason}</div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                          <span>
                            {m.relatedEntityLabel}
                            {m.ruleTitle !== '—' ? ` · ${m.ruleTitle}` : ''}
                          </span>
                          {alreadyReversed ? (
                            <span className="font-semibold text-[#D97706]">Terslendi</span>
                          ) : canReverse ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReversalTarget(m);
                                setReversalReason('');
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] font-bold inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Ters Kayıt / İptal Et
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : availableStudents.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-center space-y-1.5">
            <Wallet className="w-6 h-6 text-[#6B7280] mx-auto" />
            <p className="text-sm font-semibold text-[#111827]">
              Henüz hesabınıza bağlı bir öğrenci bulunmuyor.
            </p>
            <p className="text-xs text-[#6B7280]">
              Koç hesabınıza bağlı bir öğrenci eklendiğinde XP gönderme ve geri alma işlemleri
              aktif olacaktır.
            </p>
          </div>
        ) : (
          <form onSubmit={handleAction} className="space-y-4 max-w-xl">
            {tab === 'revoke' && !coachLimits.allowCoachRevoke && (
              <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#B45309]">
                Yönetici politikası şu anda doğrudan koç XP geri alma işlemini kapatmış durumda. Hatalı bir kaydı düzeltmek için <strong>Tüm XP Hareketleri</strong> sekmesinden <strong>Ters Kayıt</strong> oluşturabilirsiniz.
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827]">
                İşlem Yapılacak Öğrenci
              </label>
              <select
                value={targetStudentId}
                onChange={(e) => setTargetStudentId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] font-semibold focus:outline-none focus:border-[#0F766E]"
              >
                {availableStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} (@{st.username || 'ogrenci'}) · Harcanabilir: {st.xp ?? 0} XP · Lig: {st.earned_xp_total ?? 0} XP
                  </option>
                ))}
              </select>
            </div>

            {tab === 'grant' && activeRules.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#111827]">
                  Referans Kural (Opsiyonel)
                </label>
                <select
                  value={selectedRuleId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedRuleId(nextId);
                    const matchedRule = activeRules.find((r) => r.id === nextId);
                    if (matchedRule) {
                      setAmount(Math.min(matchedRule.xpAmount, coachLimits.maxGrantPerAction));
                      if (!reason.trim()) setReason(matchedRule.title);
                    }
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#111827] focus:outline-none focus:border-[#0F766E]"
                >
                  <option value="">Serbest Koç Ödülü (Özel Gerekçe)</option>
                  {activeRules.map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.title} ({rule.xpAmount} XP)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#111827]">
                  {tab === 'grant'
                    ? `Verilecek XP Miktarı (Maks ${coachLimits.maxGrantPerAction})`
                    : 'Geri Alınacak XP Miktarı'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={tab === 'grant' ? coachLimits.maxGrantPerAction : Math.max(1, targetSpendableXp)}
                  required
                  value={amount > 0 ? amount : ''}
                  onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-sm font-semibold text-[#111827] tabular-nums focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#111827]">
                  İşlem Sonrası Öngörülen Bakiye
                </label>
                <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-sm font-bold text-[#D97706] flex items-center justify-between">
                  <span>Yeni Bakiye:</span>
                  <span className="tabular-nums">
                    {tab === 'grant'
                      ? targetSpendableXp + amount
                      : Math.max(0, targetSpendableXp - amount)}{' '}
                    XP
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#111827]">
                İşlem Gerekçesi / Açıklama (Zorunlu)
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  tab === 'grant'
                    ? 'Örn: Haftalık soru hedefine ulaşma ve deneme artışı ödülü'
                    : 'Örn: İptal edilen ödül veya hatalı puan düzeltmesi'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs text-[#111827] resize-none focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || (tab === 'revoke' && !coachLimits.allowCoachRevoke)}
              className={`w-full min-h-[44px] py-3 rounded-xl text-white text-xs font-bold transition disabled:opacity-60 flex items-center justify-center gap-2 ${
                tab === 'grant'
                  ? 'bg-[#0F766E] hover:bg-[#115E59]'
                  : 'bg-[#DC2626] hover:bg-[#B91C1C]'
              }`}
            >
              {tab === 'grant' ? <Plus className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
              {submitting
                ? 'İşleniyor...'
                : tab === 'grant'
                ? `${amount} XP Ödül Gönder`
                : `${amount} XP Geri Al`}
            </button>
          </form>
        )}
      </div>

      {/* Non-Destructive XP Reversal Modal */}
      {reversalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reverse-xp-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FFFBEB] border-b border-[#FDE68A] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#B45309] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="reverse-xp-title">Ters Kayıt Oluştur (Geçmişi Silmeden İptal)</span>
              </div>
              <button
                type="button"
                disabled={Boolean(reversingId)}
                onClick={() => setReversalTarget(null)}
                className="p-1.5 rounded-lg hover:bg-[#FEF3C7] text-[#B45309]"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs space-y-1">
                <div className="font-bold text-[#111827]">
                  {reversalTarget.studentName} ·{' '}
                  {reversalTarget.amount >= 0
                    ? `+${reversalTarget.amount}`
                    : reversalTarget.amount}{' '}
                  XP
                </div>
                <div className="text-[#6B7280]">{reversalTarget.reason}</div>
                <div className="text-[11px] text-[#0F766E] font-semibold">
                  Orijinal kayıt korunur; denkleştirici ({-reversalTarget.amount >= 0 ? `+${-reversalTarget.amount}` : -reversalTarget.amount} XP) ters kayıt eklenir.
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">
                  Ters Kayıt Gerekçesi (Zorunlu)
                </label>
                <textarea
                  rows={3}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Örn: Yanlış öğrenciye tanımlanan XP düzeltmesi"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-xs text-[#111827] resize-none focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={Boolean(reversingId)}
                  onClick={() => setReversalTarget(null)}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(reversingId) || reversalReason.trim().length < 3}
                  onClick={() => void handleConfirmReversal()}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold transition disabled:opacity-60"
                >
                  {reversingId ? 'Kaydediliyor...' : 'Ters Kayıt Oluştur'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Receipt Preview Modal */}
      {receiptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-2xl border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
              <div className="font-bold text-sm text-[#111827] truncate">{receiptModal.title}</div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={receiptModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-bold"
                >
                  Yeni Sekmede Aç
                </a>
                <button
                  type="button"
                  onClick={() => setReceiptModal(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3F4F6] text-[#6B7280]"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#F9FAFB] flex items-center justify-center max-h-[70vh] overflow-auto">
              {receiptModal.mime === 'application/pdf' ? (
                <iframe
                  src={receiptModal.url}
                  title={receiptModal.title}
                  className="w-full h-[60vh] rounded-xl border border-[#E5E7EB] bg-white"
                />
              ) : (
                <img
                  src={receiptModal.url}
                  alt={receiptModal.title}
                  className="max-h-[60vh] w-auto rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
