import { useState, useEffect } from 'react';
import {
  X,
  Mail,
  Lock,
  User,
  ArrowRight,
  GraduationCap,
  Compass,
  Phone,
  Building2,
  BookOpen,
  Eye,
  EyeOff,
  CheckCircle2,
  Key,
  AlertTriangle,
  Landmark,
  Copy,
  Check,
  ArrowLeft,
  Sparkles,
  Package,
  MapPin,
  Gift,
  CreditCard,
  ExternalLink,
  Target,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { MahfazaLogoMark } from './common/MahfazaLogoMark';
import {
  BillingTermMonths,
  CoachingBoxField,
  CommercialAddonId,
  CommercialBasePlanId,
  CommercialBillingTerm,
  CommercialServiceCatalog,
  LandingPreselectedPlan,
  PaymentRequest,
  PaymentSettings,
  SubscriptionPlan,
  UserRole,
  WelcomeCouponValidationResult,
} from '../types';
import {
  getActiveStoredWelcomeCouponCode,
  readLocalWelcomeWheelState,
  writeLocalWelcomeWheelState,
} from '../config/welcomeWheelConfig';
import {
  calculateCommercialQuote,
  DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  normalizeCommercialServiceCatalog,
} from '../config/commercialCatalog';
import {
  BILLING_TERM_META,
  BILLING_TERM_OPTIONS,
  COACHING_BOX_FIELD_OPTIONS,
  DEFAULT_SUBSCRIPTION_PLANS,
  formatPlanPrice,
  getPlanTermPricingBreakdown,
  mergeWithCanonicalPlans,
} from '../services/featureGate';
import {
  ALLOWED_RECEIPT_MIMES,
  createHavalePaymentRequest,
  createModularHavaleOrder,
  DEFAULT_PAYMENT_SETTINGS,
  embedCoachingBoxMetaInNote,
  loadPublicSubscriptionPlans,
  MAX_RECEIPT_BYTES,
  uploadPaymentReceiptFile,
} from '../services/commercialService';
import { WizardExamTrackPrefill } from '../config/netCalculatorConfig';
import {
  DEFAULT_LEGAL_AND_SHOPIER_SETTINGS,
  getPackageShopierUrl,
  LegalAndShopierSettings,
  LegalModalType,
  normalizeLegalAndShopierSettings,
} from '../config/legalAndShopierConfig';
import { LegalDocumentModal } from './LegalDocumentModal';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  initialInviteCode?: string | null;
  initialCouponCode?: string | null;
  initialExamTrack?: WizardExamTrackPrefill | null;
  preselectedPlan?: LandingPreselectedPlan | null;
  plans?: SubscriptionPlan[];
  onLoginSuccess: (user: any, role?: UserRole) => void;
  onQuickDemo?: (role: UserRole) => void;
}

export function AuthModal({
  isOpen,
  onClose,
  initialMode = 'login',
  initialInviteCode = null,
  initialCouponCode = null,
  initialExamTrack = null,
  preselectedPlan = null,
  plans: propPlans,
  onLoginSuccess,
  onQuickDemo,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<UserRole>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [examType, setExamType] = useState<'YKS' | 'LGS' | 'KPSS'>('YKS');
  const [phone, setPhone] = useState('');
  const [specialtyBranch, setSpecialtyBranch] = useState('');
  const [institution, setInstitution] = useState('');
  const [kvkkAccepted, setKvkkAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [verifiedCoachName, setVerifiedCoachName] = useState<string | null>(null);
  const [verifyingInvite, setVerifyingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [matchNotice, setMatchNotice] = useState<{
    ok: boolean;
    error?: string;
  } | null>(null);
  const [pendingSessionUser, setPendingSessionUser] = useState<{
    user: any;
    role: UserRole;
    hasSession: boolean;
  } | null>(null);

  // 3-Step Student Registration Wizard State
  const [studentWizardStep, setStudentWizardStep] = useState<1 | 2 | 3>(1);
  const [catalog, setCatalog] = useState<CommercialServiceCatalog>(DEFAULT_COMMERCIAL_SERVICE_CATALOG);
  const [livePlans, setLivePlans] = useState<SubscriptionPlan[]>(() =>
    mergeWithCanonicalPlans(propPlans || DEFAULT_SUBSCRIPTION_PLANS)
  );
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [selectedPlanOption, setSelectedPlanOption] = useState<
    'free' | 'landing_plan' | CommercialBasePlanId
  >('free');
  const [preselectedTerm, setPreselectedTerm] = useState<BillingTermMonths>(3);
  const [preselectedBoxField, setPreselectedBoxField] = useState<CoachingBoxField>('SAY');
  const [preselectedBoxAddress, setPreselectedBoxAddress] = useState('');
  const [wizardMockAddon, setWizardMockAddon] = useState(false);
  const [wizardTutoringTier, setWizardTutoringTier] = useState<'none' | 'tutoring_4x50' | 'tutoring_8x50'>('none');
  const [wizardBillingTerm, setWizardBillingTerm] = useState<CommercialBillingTerm>('3m');
  const [wizardNote, setWizardNote] = useState('');
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponValidation, setCouponValidation] = useState<WelcomeCouponValidationResult | null>(
    null
  );
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [appliedCouponSummary, setAppliedCouponSummary] = useState<{
    code: string;
    label: string;
    discountTry: number;
    originalSubtotalTry: number;
    finalTotalTry: number;
  } | null>(null);
  const [createdOrder, setCreatedOrder] = useState<PaymentRequest | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptUploadedOk, setReceiptUploadedOk] = useState(false);
  const [demoGateRole, setDemoGateRole] = useState<UserRole | null>(null);
  const [demoPasswordInput, setDemoPasswordInput] = useState('');
  const [demoPasswordError, setDemoPasswordError] = useState<string | null>(null);
  const [legalSettings, setLegalSettings] = useState<LegalAndShopierSettings>(
    DEFAULT_LEGAL_AND_SHOPIER_SETTINGS
  );
  const [activeLegalModal, setActiveLegalModal] = useState<LegalModalType | null>(null);
  const [distanceSalesAccepted, setDistanceSalesAccepted] = useState(false);
  const [step3PaymentMethod, setStep3PaymentMethod] = useState<'iban' | 'shopier'>('iban');
  const [targetGoalSummary, setTargetGoalSummary] = useState('');

  const verifyInviteCode = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setVerifiedCoachName(null);
      setInviteError(null);
      return;
    }
    setVerifyingInvite(true);
    setInviteError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('verify_coach_invite_code', {
        p_code: trimmed,
      });

      if (!rpcErr && data) {
        const res = data as any;
        if (res.valid) {
          setVerifiedCoachName(res.coach_name || 'Akademik Koç');
          setInviteError(null);
          return;
        } else {
          setVerifiedCoachName(null);
          setInviteError(res.message || 'Geçersiz veya bulunamadı.');
          return;
        }
      }

      // Graceful fallback to table select if RPC not installed yet
      const { data: tableData, error: tableErr } = await supabase
        .from('coach_invitations')
        .select('coach_id, profiles(full_name)')
        .eq('invite_code', trimmed)
        .maybeSingle();

      if (!tableErr && tableData) {
        const coachName = (tableData as any)?.profiles?.full_name || 'Akademik Koç';
        setVerifiedCoachName(coachName);
        setInviteError(null);
      } else {
        setVerifiedCoachName(null);
        setInviteError('Geçersiz veya bulunamadı.');
      }
    } catch {
      setVerifiedCoachName(null);
      setInviteError('Geçersiz veya bulunamadı.');
    } finally {
      setVerifyingInvite(false);
    }
  };

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfoMsg(null);
    setMatchNotice(null);
    setPendingSessionUser(null);
    setStudentWizardStep(1);
    setCreatedOrder(null);
    setReceiptUploadedOk(false);
    setDemoGateRole(null);
    setDemoPasswordInput('');
    setDemoPasswordError(null);
    setAppliedCouponSummary(null);
    setCouponValidation(null);
    setDistanceSalesAccepted(false);
    setStep3PaymentMethod('iban');
    const autoCoupon = (initialCouponCode || getActiveStoredWelcomeCouponCode() || '')
      .trim()
      .toUpperCase();
    setCouponCodeInput(autoCoupon);
    if (preselectedPlan) {
      setRole(preselectedPlan.roleTarget);
      setPreselectedTerm(preselectedPlan.termMonths);
      setPreselectedBoxField(preselectedPlan.boxField || 'SAY');
      setPreselectedBoxAddress(preselectedPlan.shippingAddress || '');
      if (preselectedPlan.boxField === 'KPSS') {
        setExamType('KPSS');
      }
      const isFreeSelected =
        preselectedPlan.planKey === 'student_free' || preselectedPlan.planKey === 'coach_free';
      setSelectedPlanOption(isFreeSelected ? 'free' : 'landing_plan');
      setTargetGoalSummary('');
    } else if (initialExamTrack) {
      setRole('student');
      setExamType(initialExamTrack.examType);
      if (initialExamTrack.boxField) {
        setPreselectedBoxField(initialExamTrack.boxField);
      }
      const combinedGoal =
        initialExamTrack.targetSummaryLabel ||
        [initialExamTrack.targetUniversity, initialExamTrack.targetDepartment]
          .filter(Boolean)
          .join(' — ');
      setTargetGoalSummary(combinedGoal);
      setSelectedPlanOption('coaching_base');
    } else {
      setSelectedPlanOption('free');
      setTargetGoalSummary('');
    }
    if (initialInviteCode) {
      setInviteCodeInput(initialInviteCode.trim().toUpperCase());
      setRole('student');
      verifyInviteCode(initialInviteCode.trim().toUpperCase());
    }
  }, [initialMode, isOpen, initialInviteCode, initialCouponCode, initialExamTrack, preselectedPlan]);

  useEffect(() => {
    if (propPlans && propPlans.length > 0) {
      setLivePlans(mergeWithCanonicalPlans(propPlans));
    }
  }, [propPlans]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void (async () => {
      try {
        const fetchedPlans = await loadPublicSubscriptionPlans();
        if (active && fetchedPlans.length > 0) {
          setLivePlans(mergeWithCanonicalPlans(fetchedPlans));
        }
      } catch {
        // default plans kept
      }
      try {
        const resp = await fetch('/api/commercial/catalog');
        if (resp.ok) {
          const json = (await resp.json()) as { ok?: boolean; catalog?: CommercialServiceCatalog };
          if (active && json.ok && json.catalog) {
            setCatalog(normalizeCommercialServiceCatalog(json.catalog));
          }
        }
      } catch {
        // default catalog kept
      }
      try {
        const { data } = await supabase.from('payment_settings').select('*').eq('id', 1).maybeSingle();
        if (active && data) {
          setPaymentSettings(data as PaymentSettings);
        }
      } catch {
        // ignore if RLS blocks unauthenticated read
      }
      try {
        const legalResp = await fetch('/api/public/legal-shopier-settings');
        if (legalResp.ok) {
          const legalJson = (await legalResp.json()) as {
            ok?: boolean;
            settings?: Partial<LegalAndShopierSettings>;
          };
          if (active && legalJson.ok && legalJson.settings) {
            setLegalSettings(normalizeLegalAndShopierSettings(legalJson.settings));
          }
        }
      } catch {
        // default legal settings kept
      }
    })();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const handleProceedAfterMatchNotice = () => {
    if (pendingSessionUser) {
      if (pendingSessionUser.hasSession) {
        onLoginSuccess(pendingSessionUser.user, pendingSessionUser.role);
        onClose();
      } else {
        setMode('login');
        setInfoMsg('Kaydınız tamamlandı, doğrudan giriş yapabilirsiniz.');
        setMatchNotice(null);
        setPendingSessionUser(null);
      }
    } else {
      onClose();
    }
  };

  const handleCloseModal = () => {
    if (pendingSessionUser && pendingSessionUser.hasSession) {
      onLoginSuccess(pendingSessionUser.user, pendingSessionUser.role);
      setPendingSessionUser(null);
      setMatchNotice(null);
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, pendingSessionUser]);

  const resolvedPreselectedPlan = preselectedPlan
    ? livePlans.find((p) => p.plan_key === preselectedPlan.planKey) || null
    : null;
  const preselectedBreakdown = resolvedPreselectedPlan
    ? getPlanTermPricingBreakdown(resolvedPreselectedPlan, preselectedTerm)
    : null;

  const wizardAddonIds: CommercialAddonId[] = (() => {
    const list: CommercialAddonId[] = [];
    if (wizardMockAddon && selectedPlanOption === 'coaching_base') {
      list.push('mock_club_addon');
    }
    if (wizardTutoringTier !== 'none') {
      list.push(wizardTutoringTier);
    }
    return list;
  })();

  const wizardQuote =
    selectedPlanOption === 'free' || selectedPlanOption === 'landing_plan'
      ? null
      : calculateCommercialQuote({
          catalog,
          basePlanId: selectedPlanOption,
          addonIds: wizardAddonIds,
          billingTerm: wizardBillingTerm,
          examType,
        });

  const activeOrderPlanId =
    selectedPlanOption === 'landing_plan'
      ? resolvedPreselectedPlan?.plan_key || ''
      : selectedPlanOption !== 'free'
      ? selectedPlanOption
      : '';
  const activeOrderSubtotalTry =
    selectedPlanOption === 'landing_plan'
      ? preselectedBreakdown?.totalPrice || 0
      : wizardQuote?.finalTotalTry || 0;

  useEffect(() => {
    const cleanCode = couponCodeInput.trim().toUpperCase();
    if (!isOpen || !cleanCode || !activeOrderPlanId || activeOrderSubtotalTry <= 0) {
      setCouponValidation(null);
      setValidatingCoupon(false);
      return;
    }
    let cancelled = false;
    setValidatingCoupon(true);
    const timer = setTimeout(() => {
      fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          planId: activeOrderPlanId,
          orderSubtotalTry: activeOrderSubtotalTry,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { ok?: boolean; validation?: WelcomeCouponValidationResult } | null) => {
          if (!cancelled) {
            setCouponValidation(json?.ok && json.validation ? json.validation : null);
          }
        })
        .catch(() => {
          if (!cancelled) setCouponValidation(null);
        })
        .finally(() => {
          if (!cancelled) setValidatingCoupon(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, couponCodeInput, activeOrderPlanId, activeOrderSubtotalTry]);

  if (!isOpen) return null;

  const handleCopyText = (val: string, key: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleUploadWizardReceipt = async (file: File | undefined) => {
    if (!file || !createdOrder || !pendingSessionUser?.user?.id) return;
    setError(null);
    if (!ALLOWED_RECEIPT_MIMES.includes(file.type)) {
      setError('Yalnızca PDF, JPG veya PNG formatında dekont yükleyebilirsiniz.');
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setError('Dekont dosyası en fazla 10 MB olabilir.');
      return;
    }
    setUploadingReceipt(true);
    const res = await uploadPaymentReceiptFile({
      userId: pendingSessionUser.user.id,
      userName: fullName.trim() || pendingSessionUser.user.email || 'Öğrenci',
      requestId: createdOrder.id,
      referenceCode: createdOrder.reference_code,
      file,
    });
    setUploadingReceipt(false);
    if (!res.ok) {
      setError(res.error || 'Dekont yüklenemedi. Panele geçip Paketlerimden tekrar deneyebilirsiniz.');
      return;
    }
    setReceiptUploadedOk(true);
    if (res.updatedRequest) {
      setCreatedOrder(res.updatedRequest);
    }
  };

  const handleStudentStep1Continue = () => {
    setError(null);
    if (!fullName.trim()) {
      setError('Lütfen Ad Soyad bilginizi giriniz.');
      return;
    }
    if (!email.trim()) {
      setError('Lütfen e-posta adresinizi giriniz.');
      return;
    }
    if (password.length < 6) {
      setError('Şifreniz en az 6 karakter olmalıdır.');
      return;
    }
    if (!kvkkAccepted) {
      setError('Devam etmek için KVKK Aydınlatma Metni ve Kullanım Koşullarını onaylamanız gerekir.');
      return;
    }
    setStudentWizardStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setMatchNotice(null);

    if (mode === 'register' && role === 'student' && studentWizardStep === 1) {
      handleStudentStep1Continue();
      return;
    }

    if (mode === 'register' && !kvkkAccepted) {
      setError('Devam etmek için KVKK Aydınlatma Metni ve Kullanım Koşullarını onaylamanız gerekir.');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'login') {
        const { data, error: err } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (err) throw err;
        const resolvedRole: UserRole =
          data.user?.user_metadata?.role === 'coach' ? 'coach' : 'student';
        onLoginSuccess(data.user, resolvedRole);
        onClose();
      } else {
        const signUpData =
          role === 'coach'
            ? {
                full_name: fullName.trim(),
                role: 'coach' as const,
                phone: phone.trim(),
                specialty_branch: specialtyBranch.trim(),
                institution: institution.trim(),
              }
            : {
                full_name: fullName.trim(),
                exam_type: examType,
                role: 'student' as const,
                ...(targetGoalSummary.trim()
                  ? { target_goal: targetGoalSummary.trim() }
                  : {}),
                ...(initialExamTrack?.targetUniversity
                  ? { target_university: initialExamTrack.targetUniversity }
                  : {}),
                ...(initialExamTrack?.targetDepartment
                  ? { target_department: initialExamTrack.targetDepartment }
                  : {}),
              };

        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: signUpData,
          },
        });
        if (err) throw err;

        const authUser = data.user;
        const hasSession = !!data.session;

        // Clean URL invite parameter
        try {
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch {
          // ignore if history API unavailable
        }

        if (authUser) {
          let matchFailureError: string | null = null;

          if (role === 'student' && inviteCodeInput.trim()) {
            try {
              const { data: matchData, error: matchRpcErr } = await supabase.rpc(
                'confirm_student_coach_match',
                {
                  p_student_id: authUser.id,
                  p_invite_code: inviteCodeInput.trim().toUpperCase(),
                }
              );

              if (matchRpcErr) {
                matchFailureError = matchRpcErr.message;
              } else {
                const res = matchData as any;
                if (res && res.ok === false) {
                  matchFailureError = res.error || 'Eşleşme tamamlanamadı.';
                }
              }
            } catch (mErr: unknown) {
              matchFailureError =
                mErr instanceof Error ? mErr.message : 'Koç eşleşmesi gerçekleştirilemedi.';
            }
          }

          // If student chose a paid flagship/subscription plan from Landing Page in Step 2
          if (
            role === 'student' &&
            selectedPlanOption === 'landing_plan' &&
            resolvedPreselectedPlan &&
            preselectedBreakdown &&
            !preselectedBreakdown.isFree
          ) {
            if (hasSession) {
              const composedNote =
                resolvedPreselectedPlan.plan_key === 'coaching_box'
                  ? embedCoachingBoxMetaInNote(wizardNote, {
                      boxField: preselectedBoxField,
                      shippingAddress: preselectedBoxAddress.trim() || undefined,
                    })
                  : wizardNote;

              let redeemedCouponForOrder: {
                code: string;
                label: string;
                discountTry: number;
                originalSubtotalTry: number;
                finalTotalTry: number;
              } | null = null;
              const cleanCoupon = couponCodeInput.trim().toUpperCase();
              const preselectedSubtotalTry = Number(preselectedBreakdown.totalPrice || 0);
              if (
                cleanCoupon &&
                couponValidation?.valid &&
                data.session?.access_token &&
                preselectedSubtotalTry > 0
              ) {
                try {
                  const redeemResp = await fetch('/api/coupons/redeem', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${data.session.access_token}`,
                    },
                    body: JSON.stringify({
                      code: cleanCoupon,
                      planId: resolvedPreselectedPlan.plan_key,
                      orderSubtotalTry: preselectedSubtotalTry,
                    }),
                  });
                  const redeemJson = (await redeemResp.json().catch(() => null)) as {
                    ok?: boolean;
                    validation?: WelcomeCouponValidationResult;
                  } | null;
                  if (redeemResp.ok && redeemJson?.ok && redeemJson.validation?.valid) {
                    redeemedCouponForOrder = {
                      code: redeemJson.validation.code,
                      label: redeemJson.validation.label || 'Hoş Geldin İndirimi',
                      discountTry: redeemJson.validation.discountTry,
                      originalSubtotalTry: preselectedSubtotalTry,
                      finalTotalTry: redeemJson.validation.finalTotalTry,
                    };
                    setAppliedCouponSummary(redeemedCouponForOrder);
                    const prevLocal = readLocalWelcomeWheelState() || {};
                    writeLocalWelcomeWheelState({ ...prevLocal, redeemed: true });
                  }
                } catch {
                  // Continue without discount if coupon redemption failed
                }
              }

              const orderRes = await createHavalePaymentRequest({
                userId: authUser.id,
                userEmail: email.trim(),
                userName: fullName.trim(),
                role: 'student',
                plan: resolvedPreselectedPlan,
                termMonths: preselectedTerm,
                userNote: composedNote,
                appliedCoupon: redeemedCouponForOrder,
              });
              if (orderRes.ok && orderRes.request) {
                setCreatedOrder(orderRes.request);
              } else if (!orderRes.ok) {
                setInfoMsg(
                  `Hesabınız oluşturuldu ancak sipariş kaydı başlatılamadı (${orderRes.error}). Panele girip Paketlerim üzerinden Havale/EFT talebi oluşturabilirsiniz.`
                );
              }
            } else {
              setInfoMsg(
                'Hesabınız oluşturuldu. Giriş yaptıktan sonra Paketlerim sekmesinden seçtiğiniz paket için Havale/EFT talebini tamamlayabilirsiniz.'
              );
            }

            setPendingSessionUser({
              user: authUser,
              role,
              hasSession,
            });
            if (matchFailureError) {
              setInfoMsg(
                `Hesabınız oluşturuldu (Koç davet kodu notu: ${matchFailureError}). Aşağıdaki ödeme bilgilerini inceleyip panele geçebilirsiniz.`
              );
            }
            setStudentWizardStep(3);
            return;
          }

          // If student chose a paid modular track in Step 2, create the Havale/EFT order & move to Step 3
          if (
            role === 'student' &&
            selectedPlanOption !== 'free' &&
            selectedPlanOption !== 'landing_plan' &&
            wizardQuote
          ) {
            if (hasSession) {
              const validCouponToSend =
                couponCodeInput.trim() && couponValidation?.valid
                  ? couponCodeInput.trim().toUpperCase()
                  : undefined;
              const orderRes = await createModularHavaleOrder({
                userId: authUser.id,
                userEmail: email.trim(),
                userName: fullName.trim(),
                basePlanId: selectedPlanOption,
                addonIds: wizardAddonIds,
                billingTerm: wizardBillingTerm,
                examType,
                userNote: wizardNote,
                catalog,
                couponCode: validCouponToSend,
              });
              if (orderRes.ok && orderRes.request) {
                setCreatedOrder(orderRes.request);
                if (validCouponToSend && couponValidation?.valid) {
                  setAppliedCouponSummary({
                    code: couponValidation.code,
                    label: couponValidation.label || 'Hoş Geldin İndirimi',
                    discountTry: couponValidation.discountTry,
                    originalSubtotalTry: wizardQuote.finalTotalTry,
                    finalTotalTry: orderRes.request.amount,
                  });
                  const prevLocal = readLocalWelcomeWheelState() || {};
                  writeLocalWelcomeWheelState({ ...prevLocal, redeemed: true });
                }
              } else if (!orderRes.ok) {
                setInfoMsg(
                  `Hesabınız oluşturuldu ancak sipariş kaydı başlatılamadı (${orderRes.error}). Panele girip Paketlerim üzerinden Havale/EFT talebi oluşturabilirsiniz.`
                );
              }
            } else {
              setInfoMsg(
                'Hesabınız oluşturuldu. Giriş yaptıktan sonra Paketlerim sekmesinden seçtiğiniz kombinasyon için Havale/EFT talebini tamamlayabilirsiniz.'
              );
            }

            setPendingSessionUser({
              user: authUser,
              role,
              hasSession,
            });
            if (matchFailureError) {
              setInfoMsg(
                `Hesabınız oluşturuldu (Koç davet kodu notu: ${matchFailureError}). Aşağıdaki ödeme bilgilerini inceleyip panele geçebilirsiniz.`
              );
            }
            setStudentWizardStep(3);
            return;
          }

          if (matchFailureError) {
            setMatchNotice({
              ok: false,
              error: matchFailureError,
            });
            setPendingSessionUser({
              user: authUser,
              role,
              hasSession,
            });
            return;
          }

          if (hasSession) {
            onLoginSuccess(authUser, role);
            onClose();
          } else {
            setMode('login');
            setInfoMsg('Kaydınız tamamlandı, doğrudan giriş yapabilirsiniz.');
          }
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Kimlik doğrulama sırasında bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const openDemoPasswordGate = (demoRole: UserRole) => {
    setError(null);
    setDemoGateRole(demoRole);
    setDemoPasswordInput('');
    setDemoPasswordError(null);
  };

  const closeDemoPasswordGate = () => {
    setDemoGateRole(null);
    setDemoPasswordInput('');
    setDemoPasswordError(null);
  };

  const handleDemoPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoGateRole) return;
    if (demoPasswordInput === '123456') {
      const targetRole = demoGateRole;
      closeDemoPasswordGate();
      handleDemoLogin(targetRole);
      return;
    }
    setDemoPasswordError('Hatalı şifre. Lütfen tekrar deneyin.');
  };

  const handleDemoLogin = (demoRole: UserRole) => {
    setError(null);
    if (onQuickDemo) {
      onQuickDemo(demoRole);
      onClose();
      return;
    }

    setLoading(true);
    setTimeout(() => {
      if (demoRole === 'coach') {
        onLoginSuccess(
          {
            id: 'demo-coach-01',
            email: 'ahmet.koc@mahfaza.co',
            isDemo: true,
            user_metadata: {
              full_name: 'Ahmet Hoca',
              role: 'coach',
            },
          },
          'coach'
        );
      } else {
        onLoginSuccess(
          {
            id: 'demo-student-01',
            email: 'zeynep.yilmaz@mahfaza.co',
            isDemo: true,
            user_metadata: {
              full_name: 'Zeynep Yılmaz',
              exam_type: 'YKS',
              role: 'student',
            },
          },
          'student'
        );
      }
      setLoading(false);
      onClose();
    }, 100);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'login' ? 'Giriş Yap' : 'Ücretsiz Kayıt Ol'}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleCloseModal();
        }
      }}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
    >
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#E5E7EB] my-auto max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="sticky top-0 z-10 bg-white px-6 pt-5 pb-4 border-b border-[#E5E7EB] shrink-0">
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Kapat"
            className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] flex items-center justify-center transition text-[#6B7280] hover:text-[#111827] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center gap-2 font-extrabold text-sm tracking-tight text-[#111827]">
            <MahfazaLogoMark className="w-7 h-7 shrink-0" />
            <span>
              MAHFAZA<span className="text-[#10B981]">.CO</span>
            </span>
          </div>

          <h2 className="text-xl font-extrabold mt-2 text-[#111827]">
            {matchNotice
              ? 'Kayıt Tamamlandı'
              : mode === 'login'
              ? 'Giriş Yap'
              : 'Ücretsiz Kayıt Ol'}
          </h2>
          <p className="text-[#6B7280] text-xs mt-1">
            {matchNotice
              ? 'Hesabınız oluşturuldu, koç eşleşme durumu aşağıda belirtilmiştir.'
              : mode === 'login'
              ? 'Öğrenci veya akademik koç hesabınıza erişin.'
              : 'Rolünüze özel Free paket kayıt sonrası otomatik tanımlanır.'}
          </p>

          {!matchNotice && !(mode === 'register' && role === 'student' && studentWizardStep === 3) && (
            <div className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setStudentWizardStep(1);
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-white text-[#111827] border border-[#E5E7EB]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Giriş Yap
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setStudentWizardStep(1);
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition ${
                  mode === 'register'
                    ? 'bg-white text-[#111827] border border-[#E5E7EB]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Ücretsiz Kayıt Ol
              </button>
            </div>
          )}

          {mode === 'register' && role === 'student' && !matchNotice && (
            <div className="mt-3 flex items-center gap-1.5 text-[10px] font-bold">
              {([
                { step: 1, label: '1. Hesap' },
                { step: 2, label: '2. Paket Seçimi' },
                { step: 3, label: '3. Havale / Onay' },
              ] as const).map((s) => (
                <div
                  key={s.step}
                  className={`flex-1 py-1 px-2 rounded-lg text-center border ${
                    studentWizardStep === s.step
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : studentWizardStep > s.step
                      ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]'
                      : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB]'
                  }`}
                >
                  {s.label}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-medium">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-medium">
              {infoMsg}
            </div>
          )}

          {mode === 'register' && role === 'student' && studentWizardStep === 3 ? (() => {
            const shopierPackageId = activeOrderPlanId || createdOrder?.plan_key || '';
            const activeShopierUrl = getPackageShopierUrl(legalSettings, shopierPackageId);
            const effectiveMethod = activeShopierUrl ? step3PaymentMethod : 'iban';

            return (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] space-y-1.5">
                  <div className="flex items-center gap-2 font-extrabold text-sm text-[#0F766E]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Hesabınız Oluşturuldu</span>
                  </div>
                  {createdOrder ? (
                    <div className="space-y-1.5">
                      <p className="text-[#111827] leading-relaxed">
                        <strong>{createdOrder.reference_code}</strong> referans kodlu{' '}
                        <strong>{formatPlanPrice(createdOrder.amount)}</strong> tutarındaki sipariş
                        kaydınız oluşturuldu. Ödemenizi tamamlayıp onayladığınızda paketiniz
                        aktifleşecektir.
                      </p>
                      {appliedCouponSummary && (
                        <div className="p-2.5 rounded-xl bg-white border border-emerald-200 text-[11px] space-y-0.5 tabular-nums">
                          <div className="flex justify-between text-slate-600">
                            <span>Ara Toplam</span>
                            <span>{formatPlanPrice(appliedCouponSummary.originalSubtotalTry)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-[#0F766E]">
                            <span>Hoş Geldin Kuponu ({appliedCouponSummary.code})</span>
                            <span>-{formatPlanPrice(appliedCouponSummary.discountTry)}</span>
                          </div>
                          <div className="flex justify-between font-extrabold text-[#111827] pt-1 border-t border-slate-100">
                            <span>Ödenecek Net Tutar</span>
                            <span>{formatPlanPrice(createdOrder.amount)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-[#111827] leading-relaxed">
                      Seçtiğiniz paket bilgileri kaydedildi. Paneldeki{' '}
                      <strong>Paketlerim &amp; Yükseltme</strong> alanından ödemenizi
                      tamamlayabilirsiniz.
                    </p>
                  )}
                </div>

                {/* Payment Method Switcher — Shopier shown ONLY when configured for this package */}
                {activeShopierUrl && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]">
                    <button
                      type="button"
                      onClick={() => setStep3PaymentMethod('iban')}
                      className={`py-2 px-2.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5 ${
                        effectiveMethod === 'iban'
                          ? 'bg-white text-[#111827] border border-[#E5E7EB] shadow-xs'
                          : 'text-[#6B7280] hover:text-[#111827]'
                      }`}
                    >
                      <Landmark className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                      <span>IBAN / Havale</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep3PaymentMethod('shopier')}
                      className={`py-2 px-2.5 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5 ${
                        effectiveMethod === 'shopier'
                          ? 'bg-white text-[#111827] border border-[#E5E7EB] shadow-xs'
                          : 'text-[#6B7280] hover:text-[#111827]'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5 text-[#5B21B6] shrink-0" />
                      <span>Kredi Kartı (Shopier)</span>
                    </button>
                  </div>
                )}

                {/* Mandatory Legal Consent Checkbox (Step 3) */}
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F7F8FC] border border-slate-200 text-[11px] text-[#334155] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={distanceSalesAccepted}
                    onChange={(e) => {
                      setDistanceSalesAccepted(e.target.checked);
                      if (e.target.checked) setError(null);
                    }}
                    className="mt-0.5 rounded border-slate-300 accent-[#0F766E]"
                  />
                  <span className="leading-relaxed">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setActiveLegalModal('mesafeli_satis');
                      }}
                      className="font-bold text-[#0F172A] underline decoration-[#5B21B6] underline-offset-2 hover:text-[#5B21B6]"
                    >
                      Mesafeli Satış Sözleşmesi&apos;ni
                    </button>{' '}
                    ve{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setActiveLegalModal('iptal_iade');
                      }}
                      className="font-bold text-[#0F172A] underline decoration-[#5B21B6] underline-offset-2 hover:text-[#5B21B6]"
                    >
                      İptal/İade Koşulları&apos;nı
                    </button>{' '}
                    okudum, onaylıyorum.
                  </span>
                </label>

                {effectiveMethod === 'shopier' && activeShopierUrl ? (
                  <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-[#111827]">
                        <CreditCard className="w-4 h-4 text-[#5B21B6]" />
                        <span>Kredi Kartı ile Öde (Shopier / Güvenli Link)</span>
                      </div>
                    </div>

                    {/* Visa / Mastercard / Troy badges */}
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-black tracking-wider">
                      <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[#1A1F71]">
                        VISA
                      </span>
                      <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[#EB001B]">
                        Mastercard
                      </span>
                      <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[#00A3E0]">
                        TROY
                      </span>
                      <span className="text-[#64748B] font-semibold tracking-normal">
                        256-bit SSL Güvenli Ödeme
                      </span>
                    </div>

                    {createdOrder && (
                      <div className="p-2.5 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-between gap-2">
                        <span>
                          Sipariş Referans Kodu:{' '}
                          <strong className="font-mono">{createdOrder.reference_code}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(createdOrder.reference_code, 'wiz-ref-shopier')}
                          className="text-[#5B21B6] font-bold"
                        >
                          {copiedKey === 'wiz-ref-shopier' ? 'Kopyalandı' : 'Kodu Kopyala'}
                        </button>
                      </div>
                    )}

                    {distanceSalesAccepted ? (
                      <a
                        href={activeShopierUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3 px-4 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                      >
                        <span>Güvenli Kart Ödemesine Geç</span>
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setError(
                            "Ödemeye geçmek için Mesafeli Satış Sözleşmesi ve İptal/İade Koşulları onay kutusunu işaretlemeniz gerekir."
                          )
                        }
                        className="w-full py-3 px-4 rounded-xl bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                      >
                        <span>Güvenli Kart Ödemesine Geç (Önce Sözleşmeyi Onaylayın)</span>
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}

                    <p className="text-[11px] text-[#475569] leading-relaxed bg-white p-3 rounded-xl border border-slate-200">
                      {legalSettings.shopierPostPaymentNote}
                    </p>
                  </div>
                ) : (
                  <>
                    {paymentSettings.iban && (
                      <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2.5">
                        <div className="flex items-center gap-2 font-bold text-[#111827]">
                          <Landmark className="w-4 h-4 text-[#0F766E]" />
                          <span>Resmi Havale / EFT Hesap Bilgileri</span>
                        </div>
                        <div className="text-[11px] text-[#6B7280]">
                          <div>
                            Banka: <strong className="text-[#111827]">{paymentSettings.bank_name}</strong>
                          </div>
                          <div>
                            Alıcı:{' '}
                            <strong className="text-[#111827]">{paymentSettings.account_holder}</strong>
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#111827] break-all">
                            {paymentSettings.iban}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(paymentSettings.iban, 'wiz-iban')}
                            className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-bold shrink-0 inline-flex items-center gap-1"
                          >
                            {copiedKey === 'wiz-iban' ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Kopyala
                          </button>
                        </div>
                        {createdOrder && (
                          <div className="p-2.5 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-between gap-2">
                            <span>
                              Açıklama Kodu:{' '}
                              <strong className="font-mono">{createdOrder.reference_code}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(createdOrder.reference_code, 'wiz-ref')}
                              className="text-[#0F766E] font-bold"
                            >
                              {copiedKey === 'wiz-ref' ? 'Kopyalandı' : 'Kodu Kopyala'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {createdOrder && pendingSessionUser?.hasSession && !receiptUploadedOk && (
                      <label
                        onClick={(e) => {
                          if (!distanceSalesAccepted) {
                            e.preventDefault();
                            setError(
                              "Dekont yüklemeden önce Mesafeli Satış Sözleşmesi ve İptal/İade Koşulları'nı onaylamanız gerekir."
                            );
                          }
                        }}
                        className={`block w-full py-2.5 px-4 rounded-xl font-bold text-center transition ${
                          distanceSalesAccepted
                            ? 'bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer'
                            : 'bg-slate-200 text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        {uploadingReceipt ? 'Dekont Yükleniyor...' : 'Şimdi Dekont Yükle (PDF/JPG/PNG)'}
                        <input
                          type="file"
                          accept=".pdf,image/jpeg,image/png"
                          className="hidden"
                          disabled={uploadingReceipt || !distanceSalesAccepted}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleUploadWizardReceipt(f);
                          }}
                        />
                      </label>
                    )}

                    {receiptUploadedOk && (
                      <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] font-bold text-center">
                        Dekontunuz yüklendi ve inceleme sırasına alındı.
                      </div>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (!distanceSalesAccepted) {
                      setError(
                        "Devam etmek için Mesafeli Satış Sözleşmesi'ni ve İptal/İade Koşulları'nı onaylamanız gerekir."
                      );
                      return;
                    }
                    handleProceedAfterMatchNotice();
                  }}
                  className="w-full py-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  <span>Panele Devam Et</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })() : matchNotice && !matchNotice.ok ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] space-y-2.5">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-xs text-[#92400E]">
                      Hesabınız Oluşturuldu
                    </div>
                    <p className="text-xs text-[#B45309] leading-relaxed">
                      Hesabınız oluşturuldu ancak koç eşleşmesi tamamlanamadı (
                      <span className="font-semibold text-[#92400E]">
                        {matchNotice.error || 'Geçersiz veya süresi dolmuş davet kodu.'}
                      </span>
                      ). Profilim sekmesinden davet kodunuzu tekrar girebilirsiniz.
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleProceedAfterMatchNotice}
                className="w-full py-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-semibold text-xs transition flex items-center justify-center gap-2"
              >
                <span>Panele Devam Et</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && role === 'student' && studentWizardStep === 2 ? (
              <div className="space-y-3 text-xs">
                <div className="font-bold text-[#111827] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#0F766E]" />
                  <span>Adım 2: Başlangıç Paketini Seç</span>
                </div>

                <div className="space-y-2">
                  {resolvedPreselectedPlan && preselectedBreakdown && !preselectedBreakdown.isFree && (
                    <button
                      type="button"
                      onClick={() => setSelectedPlanOption('landing_plan')}
                      className={`w-full p-3 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                        selectedPlanOption === 'landing_plan'
                          ? 'bg-[#F0FDFA] border-[#0F766E] ring-1 ring-[#0F766E]'
                          : 'bg-[#F9FAFB] border-[#E5E7EB]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-[#111827]">
                          <Package className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                          <span className="truncate">{resolvedPreselectedPlan.name}</span>
                        </div>
                        <div className="text-[11px] text-[#6B7280] truncate">
                          {BILLING_TERM_META[preselectedTerm].label}
                          {resolvedPreselectedPlan.plan_key === 'coaching_box'
                            ? ` · Alan: ${preselectedBoxField}`
                            : ''}
                        </div>
                      </div>
                      <span className="font-extrabold text-[#0F766E] tabular-nums shrink-0">
                        {formatPlanPrice(preselectedBreakdown.totalPrice)}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedPlanOption('free')}
                    className={`w-full p-3 rounded-xl border text-left transition flex items-center justify-between ${
                      selectedPlanOption === 'free'
                        ? 'bg-[#F0FDFA] border-[#0F766E] ring-1 ring-[#0F766E]'
                        : 'bg-[#F9FAFB] border-[#E5E7EB]'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-[#111827]">Ücretsiz Başlangıç (Free)</div>
                      <div className="text-[11px] text-[#6B7280]">Temel takip ve odak odası ile başla</div>
                    </div>
                    <span className="font-extrabold text-[#111827]">0 ₺</span>
                  </button>

                  {catalog.basePlans
                    .filter((p) => p.active && p.visible)
                    .map((bp) => {
                      const active = selectedPlanOption === bp.id;
                      return (
                        <button
                          key={bp.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlanOption(bp.id);
                            if (bp.includesMockClub) setWizardMockAddon(false);
                          }}
                          className={`w-full p-3 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-[#F0FDFA] border-[#0F766E] ring-1 ring-[#0F766E]'
                              : 'bg-[#F9FAFB] border-[#E5E7EB]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#111827]">{bp.name}</div>
                            <div className="text-[11px] text-[#6B7280] truncate">{bp.tagline}</div>
                          </div>
                          <span className="font-extrabold text-[#0F766E] tabular-nums shrink-0">
                            {formatPlanPrice(bp.monthlyPriceTry)}/ay
                          </span>
                        </button>
                      );
                    })}
                </div>

                {selectedPlanOption === 'landing_plan' && resolvedPreselectedPlan && preselectedBreakdown && (
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2.5">
                    <div className="space-y-1">
                      <div className="font-semibold text-[#111827]">Ödeme Dönemi:</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {BILLING_TERM_OPTIONS.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setPreselectedTerm(t)}
                            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold ${
                              preselectedTerm === t
                                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                : 'bg-white text-[#111827] border-[#E5E7EB]'
                            }`}
                          >
                            {BILLING_TERM_META[t].shortLabel}
                            {BILLING_TERM_META[t].discountLabel
                              ? ` (${BILLING_TERM_META[t].discountLabel})`
                              : ''}
                          </button>
                        ))}
                      </div>
                    </div>

                    {resolvedPreselectedPlan.plan_key === 'coaching_box' && (
                      <div className="space-y-2 pt-1">
                        <div className="font-semibold text-[#111827]">Kutu Alanı Seçimi:</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {COACHING_BOX_FIELD_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setPreselectedBoxField(opt.id)}
                              className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-left ${
                                preselectedBoxField === opt.id
                                  ? 'bg-[#111827] text-white border-[#111827]'
                                  : 'bg-white text-[#111827] border-[#E5E7EB]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <div className="relative">
                          <MapPin className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-2.5" />
                          <input
                            type="text"
                            value={preselectedBoxAddress}
                            onChange={(e) => setPreselectedBoxAddress(e.target.value)}
                            placeholder="Kargo teslimat adresi (opsiyonel, sonra da eklenebilir)"
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}

                    <div className="p-3 rounded-xl bg-white border border-[#99F6E4] space-y-1.5 tabular-nums">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-black text-base text-[#0F172A]">
                            {formatPlanPrice(preselectedBreakdown.effectiveMonthlyPrice)}
                          </span>
                          <span className="text-[11px] font-semibold text-[#64748B]">/ ay</span>
                        </div>
                        {preselectedTerm > 1 && preselectedBreakdown.discountPercent > 0 && (
                          <span className="text-[10px] font-extrabold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] px-1.5 py-0.5 rounded">
                            %{preselectedBreakdown.discountPercent} İndirim
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-[#E2E8F0]">
                        <span className="font-semibold text-[#475569]">
                          {preselectedTerm === 1
                            ? '1 Aylık Toplam Ödeme:'
                            : `${preselectedTerm} Aylık Toplam Ödeme:`}
                        </span>
                        <span className="font-extrabold text-[#0F766E]">
                          {couponValidation?.valid
                            ? formatPlanPrice(couponValidation.finalTotalTry)
                            : formatPlanPrice(preselectedBreakdown.finalPeriodPrice)}
                        </span>
                      </div>
                      {preselectedTerm > 1 && preselectedBreakdown.discountAmount > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-bold text-[#047857]">
                          <span>Dönem Kazancı</span>
                          <span>{formatPlanPrice(preselectedBreakdown.discountAmount)} dönem avantajı</span>
                        </div>
                      )}
                      {couponValidation?.valid && (
                        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 pt-1 border-t border-emerald-100">
                          <span>Hoş Geldin İndirimi ({couponValidation.code})</span>
                          <span>-{formatPlanPrice(couponValidation.discountTry)}</span>
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      value={wizardNote}
                      onChange={(e) => setWizardNote(e.target.value)}
                      placeholder="İsteğe bağlı ödeme notu..."
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs"
                    />
                  </div>
                )}

                {selectedPlanOption !== 'free' && selectedPlanOption !== 'landing_plan' && (
                  <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2.5">
                    {selectedPlanOption === 'coaching_base' && (
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-semibold text-[#111827]">
                          + Deneme Kulübü Eklentisi
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[#0F766E] font-bold">+1.500 ₺/ay</span>
                          <input
                            type="checkbox"
                            checked={wizardMockAddon}
                            onChange={(e) => setWizardMockAddon(e.target.checked)}
                            className="accent-[#0F766E]"
                          />
                        </div>
                      </label>
                    )}

                    <div className="space-y-1">
                      <div className="font-semibold text-[#111827]">Birebir Özel Ders Eklentisi:</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          { id: 'none', label: 'Yok', sub: '+0 ₺' },
                          { id: 'tutoring_4x50', label: '4×50 dk', sub: '+5.490 ₺/ay' },
                          { id: 'tutoring_8x50', label: '8×50 dk', sub: '+10.490 ₺/ay' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setWizardTutoringTier(opt.id)}
                            className={`p-2 rounded-lg border text-center ${
                              wizardTutoringTier === opt.id
                                ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                : 'bg-white text-[#111827] border-[#E5E7EB]'
                            }`}
                          >
                            <div className="font-bold">{opt.label}</div>
                            <div className="text-[10px] opacity-85">{opt.sub}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="font-semibold text-[#111827]">Ödeme Dönemi ({examType}):</div>
                      <div className="flex flex-wrap gap-1">
                        {catalog.periodRules
                          .filter((r) => r.active)
                          .map((r) => (
                            <button
                              key={r.term}
                              type="button"
                              onClick={() => setWizardBillingTerm(r.term)}
                              className={`px-2 py-1 rounded-lg border text-[11px] font-bold ${
                                wizardBillingTerm === r.term
                                  ? 'bg-[#111827] text-white border-[#111827]'
                                  : 'bg-white text-[#111827] border-[#E5E7EB]'
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                      </div>
                    </div>

                    {wizardQuote && (
                      <div className="p-2.5 rounded-xl bg-white border border-[#99F6E4] space-y-1.5">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-bold text-[#111827]">
                              {wizardQuote.billingTermLabel}
                            </div>
                            <div className="text-[10px] text-[#6B7280]">
                              Aylık {formatPlanPrice(wizardQuote.monthlyTotalTry)}
                              {wizardQuote.totalTutoringCredits > 0
                                ? ` · +${wizardQuote.totalTutoringCredits} ders`
                                : ''}
                            </div>
                          </div>
                          <div className="font-extrabold text-sm text-[#0F766E] tabular-nums">
                            {couponValidation?.valid
                              ? formatPlanPrice(couponValidation.finalTotalTry)
                              : formatPlanPrice(wizardQuote.finalTotalTry)}
                          </div>
                        </div>
                        {couponValidation?.valid && (
                          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 pt-1 border-t border-emerald-100 tabular-nums">
                            <span>Hoş Geldin İndirimi ({couponValidation.code})</span>
                            <span>-{formatPlanPrice(couponValidation.discountTry)}</span>
                          </div>
                        )}
                      </div>
                    )}

                    <input
                      type="text"
                      value={wizardNote}
                      onChange={(e) => setWizardNote(e.target.value)}
                      placeholder="İsteğe bağlı ödeme notu..."
                      className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs"
                    />
                  </div>
                )}

                {/* Welcome Wheel Coupon Input & Server Validation (Paid Plans) */}
                {selectedPlanOption !== 'free' && (
                  <div className="p-3 rounded-xl bg-white border border-[#E5E7EB] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#111827] inline-flex items-center gap-1.5">
                        <Gift className="w-3.5 h-3.5 text-[#0F766E]" />
                        Hoş Geldin Kupon Kodu
                      </span>
                      {couponCodeInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setCouponCodeInput('');
                            setCouponValidation(null);
                          }}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-700"
                        >
                          Temizle
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={couponCodeInput}
                      onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                      placeholder="Örn: MHF-HG-XXXXXX"
                      className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus:bg-white focus:border-[#0F766E] focus:outline-none px-3 py-2 text-xs font-mono font-bold text-[#111827]"
                    />
                    {validatingCoupon && (
                      <div className="text-[11px] text-[#6B7280]">Kupon sunucuda doğrulanıyor...</div>
                    )}
                    {!validatingCoupon && couponValidation?.valid && (
                      <div className="p-2 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-[11px] font-bold text-[#0F766E] flex items-center justify-between gap-2">
                        <span>{couponValidation.label || 'Hoş Geldin İndirimi'} uygulandı</span>
                        <span className="tabular-nums">-{formatPlanPrice(couponValidation.discountTry)}</span>
                      </div>
                    )}
                    {!validatingCoupon && couponCodeInput.trim() && couponValidation && !couponValidation.valid && (
                      <div className="text-[11px] font-medium text-[#DC2626]">
                        {couponValidation.error || 'Kupon bu paket için geçerli değil.'}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setStudentWizardStep(1)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] font-semibold inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Geri
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-bold flex items-center justify-center gap-2 transition disabled:opacity-60"
                  >
                    {loading ? (
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : selectedPlanOption === 'free' ? (
                      <>
                        <span>Ücretsiz Hesap Oluştur</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        <span>Kaydol &amp; Havale Bilgilerini Gör</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
            {mode === 'register' && (
              <>
                {resolvedPreselectedPlan && preselectedBreakdown && !preselectedBreakdown.isFree && (
                  <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                        Seçilen Paket
                      </div>
                      <div className="font-extrabold text-[#111827] truncate">
                        {resolvedPreselectedPlan.name} · {BILLING_TERM_META[preselectedTerm].shortLabel}
                      </div>
                    </div>
                    <div className="font-extrabold text-[#0F766E] tabular-nums shrink-0">
                      {formatPlanPrice(preselectedBreakdown.totalPrice)}
                    </div>
                  </div>
                )}

                {targetGoalSummary && role === 'student' && (
                  <div className="p-3 rounded-xl bg-[#F7F8FC] border border-[#5B21B6]/25 flex items-start gap-2.5 text-xs">
                    <Target className="w-4 h-4 text-[#5B21B6] shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B21B6]">
                        Seçilen Akademik Hedef ({initialExamTrack?.trackLabel || examType})
                      </div>
                      <div className="font-bold text-[#0F172A] break-words">
                        {targetGoalSummary}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('student')}
                    className={`p-3 rounded-xl border text-left transition ${
                      role === 'student'
                        ? 'bg-[#F0FDFA] border-[#0F766E]'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs text-[#111827]">
                      <GraduationCap
                        className={`w-4 h-4 ${
                          role === 'student' ? 'text-[#0F766E]' : 'text-[#6B7280]'
                        }`}
                      />
                      Öğrenci
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('coach')}
                    className={`p-3 rounded-xl border text-left transition ${
                      role === 'coach'
                        ? 'bg-[#F0FDFA] border-[#0F766E]'
                        : 'bg-[#F9FAFB] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs text-[#111827]">
                      <Compass
                        className={`w-4 h-4 ${
                          role === 'coach' ? 'text-[#0F766E]' : 'text-[#6B7280]'
                        }`}
                      />
                      Akademik Koç
                    </div>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">
                    Ad Soyad
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Adınız Soyadınız"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                    />
                  </div>
                </div>

                {role === 'student' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#111827] mb-1.5">
                      Hedef Sınav
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['YKS', 'LGS', 'KPSS'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setExamType(t)}
                          className={`py-2 rounded-xl font-bold text-xs border transition ${
                            examType === t
                              ? 'bg-[#0F766E] text-white border-[#0F766E]'
                              : 'bg-[#F9FAFB] text-[#111827] border-[#E5E7EB] hover:bg-[#F3F4F6]'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-3">
                      <label className="block text-xs font-semibold text-[#111827]">
                        Koç Davet Kodu (İsteğe Bağlı)
                      </label>
                      <div className="relative">
                        <Key className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                        <input
                          type="text"
                          value={inviteCodeInput}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setInviteCodeInput(val);
                            verifyInviteCode(val);
                          }}
                          placeholder="Örn: MHF-A1B2C3D4"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs font-mono text-[#111827]"
                        />
                      </div>
                      {verifyingInvite && (
                        <div className="text-[11px] text-[#6B7280]">Koç davet kodu doğrulanıyor...</div>
                      )}
                      {verifiedCoachName && (
                        <div className="p-2.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Doğrulanan Koç: {verifiedCoachName}</span>
                        </div>
                      )}
                      {inviteError && inviteCodeInput.trim() && !verifyingInvite && (
                        <div className="text-[11px] text-[#DC2626] font-medium">
                          {inviteError}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#111827] mb-1">
                          Telefon
                        </label>
                        <div className="relative">
                          <Phone className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                          <input
                            type="tel"
                            required
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="05XX XXX XX XX"
                            className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs text-[#111827]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#111827] mb-1">
                          Branş / Uzmanlık
                        </label>
                        <div className="relative">
                          <BookOpen className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                          <input
                            type="text"
                            required
                            value={specialtyBranch}
                            onChange={(e) => setSpecialtyBranch(e.target.value)}
                            placeholder="Örn: Matematik / YKS"
                            className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs text-[#111827]"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#111827] mb-1">
                        Kurum (Opsiyonel)
                      </label>
                      <div className="relative">
                        <Building2 className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                        <input
                          type="text"
                          value={institution}
                          onChange={(e) => setInstitution(e.target.value)}
                          placeholder="Bağımsız Koçluk / Etüt Merkezi"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-xs text-[#111827]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#111827] mb-1">
                E-posta Adresi
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@mahfaza.co"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827] mb-1">Şifre</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] focus:bg-white focus:border-[#0F766E] focus:outline-none text-sm text-[#111827]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                  className="absolute right-3 top-2.5 p-1 text-[#6B7280] hover:text-[#111827] transition"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <label className="flex items-start gap-2.5 text-xs text-[#6B7280] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={kvkkAccepted}
                  onChange={(e) => setKvkkAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-[#E5E7EB] accent-[#0F766E]"
                />
                <span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveLegalModal('kvkk');
                    }}
                    className="font-bold text-[#111827] underline underline-offset-2 hover:text-[#5B21B6]"
                  >
                    KVKK Aydınlatma Metni
                  </button>{' '}
                  ve{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveLegalModal('mesafeli_satis');
                    }}
                    className="font-bold text-[#111827] underline underline-offset-2 hover:text-[#5B21B6]"
                  >
                    Kullanım &amp; Mesafeli Satış Koşulları
                  </button>
                  &apos;nı kabul ediyorum.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  {mode === 'login'
                    ? 'Giriş Yap'
                    : role === 'student'
                    ? 'Devam Et · Paket Seçimi'
                    : 'Ücretsiz Hesap Oluştur'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
              </>
            )}
          </form>
          )}

          {/* Minimal Bottom Demo Entry (Sole place for Demo Student & Demo Coach) */}
          {!matchNotice && (
            <div className="pt-3 border-t border-[#E5E7EB] space-y-2">
              <div className="text-[11px] text-[#6B7280]">
                Hızlı İnceleme (İzole Tarayıcı Demo Oturumları):
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openDemoPasswordGate('student')}
                  disabled={loading}
                  className="py-2 px-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#111827] border border-[#E5E7EB] font-semibold text-xs transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <GraduationCap className="w-4 h-4 text-[#0F766E]" />
                  Demo Öğrenci
                </button>
                <button
                  type="button"
                  onClick={() => openDemoPasswordGate('coach')}
                  disabled={loading}
                  className="py-2 px-3 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#111827] border border-[#E5E7EB] font-semibold text-xs transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Compass className="w-4 h-4 text-[#111827]" />
                  Demo Koç
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {demoGateRole && (
        <div
          className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-password-modal-title"
          onClick={closeDemoPasswordGate}
        >
          <div
            className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center">
                  <Lock className="w-4 h-4 text-[#0F766E]" />
                </div>
                <div>
                  <h3
                    id="demo-password-modal-title"
                    className="text-sm font-bold text-[#111827]"
                  >
                    {demoGateRole === 'coach' ? 'Demo Koç Girişi' : 'Demo Öğrenci Girişi'}
                  </h3>
                  <p className="text-[11px] text-[#6B7280]">
                    Devam etmek için demo şifresini doğrulayın
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDemoPasswordGate}
                aria-label="Kapat"
                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDemoPasswordSubmit} className="p-5 space-y-4">
              <div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    value={demoPasswordInput}
                    onChange={(e) => {
                      setDemoPasswordInput(e.target.value);
                      if (demoPasswordError) setDemoPasswordError(null);
                    }}
                    placeholder="Demo şifresini girin"
                    autoFocus
                    autoComplete="off"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 transition"
                  />
                </div>
                {demoPasswordError && (
                  <p className="mt-2 text-xs font-medium text-[#DC2626]" role="alert">
                    {demoPasswordError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeDemoPasswordGate}
                  className="px-4 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB] text-xs font-semibold transition"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition"
                >
                  Giriş Yap
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LegalDocumentModal
        activeModal={activeLegalModal}
        settings={legalSettings}
        onClose={() => setActiveLegalModal(null)}
        onSwitchModal={(next) => setActiveLegalModal(next)}
      />
    </div>
  );
}
