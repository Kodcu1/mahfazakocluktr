import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ArrowRight,
  Clock,
  BarChart3,
  ShieldCheck,
  Menu,
  X,
  Sparkles,
  Award,
  BookOpen,
  Users,
  Compass,
  MessageSquare,
  TrendingUp,
  ChevronDown,
  Layers,
  FileText,
  Zap,
  Check,
  Package,
  Truck,
  MapPin,
  Phone,
  FlaskConical,
} from 'lucide-react';
import {
  BILLING_TERM_META,
  BILLING_TERM_OPTIONS,
  COACHING_BOX_FIELD_OPTIONS,
  DEFAULT_SUBSCRIPTION_PLANS,
  formatPlanPrice,
  getPlanCategory,
  getPlanTermPricingBreakdown,
  mergeWithCanonicalPlans,
} from '../services/featureGate';
import { loadPublicSubscriptionPlans } from '../services/commercialService';
import {
  BillingTermMonths,
  CoachingBoxField,
  LandingPreselectedPlan,
  PlanCategory,
  SubscriptionPlan,
} from '../types';
import { WizardExamTrackPrefill } from '../config/netCalculatorConfig';
import { LiveCalculatorSnapshot } from '../config/targetDepartmentSimulatorConfig';
import { PublicNetCalculatorSection } from './PublicNetCalculatorSection';
import { TargetDepartmentSimulatorSection } from './TargetDepartmentSimulatorSection';
import { LegalDocumentModal } from './LegalDocumentModal';
import { MahfazaLogoMark } from './common/MahfazaLogoMark';
import {
  buildTelHref,
  buildWhatsAppHref,
  DEFAULT_LEGAL_AND_SHOPIER_SETTINGS,
  hasPublicTaxInfo,
  LegalAndShopierSettings,
  LegalModalType,
  normalizeLegalAndShopierSettings,
} from '../config/legalAndShopierConfig';

const WHATSAPP_APPOINTMENT_URL =
  'https://wa.me/905539879931?text=Merhaba%2C%20Mahfaza%20Ko%C3%A7luk%20i%C3%A7in%20%C3%BCcretsiz%20birebir%20akademik%20analiz%20ve%20%C3%B6n%20g%C3%B6r%C3%BC%C5%9Fme%20randevusu%20almak%20istiyorum.';
const CONTACT_PHONE_HREF = 'tel:+905539879931';
const CONTACT_PHONE_DISPLAY = '0553 987 9931';

const FOUNDER_LINKEDIN_URL = 'https://www.linkedin.com/in/serkankocakviking';
const SERKAN_EXPERTISE_TAGS = [
  'Tarih & Sınav Koçluğu',
  'Viking & Osmanlı Tarihi',
  'Eğitim Teknolojileri',
] as const;
const AYSEGUL_EXPERTISE_TAGS = [
  'Fen Bilimleri Eğitimi',
  'LGS Hazırlık & Rehberlik',
  'Akademik Takip',
] as const;

function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.52 3.48A11.82 11.82 0 0 0 12.06 0C5.49 0 .14 5.34.14 11.91c0 2.1.55 4.15 1.59 5.96L0 24l6.3-1.65a11.88 11.88 0 0 0 5.75 1.47h.01c6.57 0 11.92-5.34 11.92-11.91 0-3.18-1.24-6.17-3.46-8.43ZM12.06 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.74.98 1-3.64-.24-.37a9.83 9.83 0 0 1-1.52-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.45-4.44 9.88-9.89 9.88Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
    </svg>
  );
}

function LinkedInIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125ZM7.119 20.452H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
    </svg>
  );
}

interface LandingPageProps {
  plans?: SubscriptionPlan[];
  onOpenAuth: (
    mode: 'login' | 'register',
    preselected?: LandingPreselectedPlan,
    examTrack?: WizardExamTrackPrefill
  ) => void;
  onOpenFrekans: () => void;
  onOpenDenemeSinavi?: () => void;
}

export function LandingPage({
  plans: propPlans,
  onOpenAuth,
  onOpenFrekans,
  onOpenDenemeSinavi,
}: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [livePlans, setLivePlans] = useState<SubscriptionPlan[]>(() =>
    mergeWithCanonicalPlans(propPlans || DEFAULT_SUBSCRIPTION_PLANS)
  );
  const [pricingTab, setPricingTab] = useState<PlanCategory>('coaching_box');
  const [termMonths, setTermMonths] = useState<BillingTermMonths>(3);
  const [selectedBoxField, setSelectedBoxField] = useState<CoachingBoxField>('SAY');
  const [boxShippingAddress, setBoxShippingAddress] = useState('');
  const [showcaseField, setShowcaseField] = useState<CoachingBoxField>('SAY');
  const [activeTabFeature, setActiveTabFeature] = useState<'student' | 'coach'>('student');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [liveCalculatorSnapshot, setLiveCalculatorSnapshot] =
    useState<LiveCalculatorSnapshot | null>(null);
  const [legalSettings, setLegalSettings] = useState<LegalAndShopierSettings>(
    DEFAULT_LEGAL_AND_SHOPIER_SETTINGS
  );
  const [activeLegalModal, setActiveLegalModal] = useState<LegalModalType | null>(null);

  useEffect(() => {
    if (propPlans && propPlans.length > 0) {
      setLivePlans(mergeWithCanonicalPlans(propPlans));
    }
  }, [propPlans]);

  useEffect(() => {
    let mounted = true;
    void loadPublicSubscriptionPlans().then((fetched) => {
      if (mounted && Array.isArray(fetched) && fetched.length > 0) {
        setLivePlans(mergeWithCanonicalPlans(fetched));
      }
    });
    void fetch('/api/public/legal-shopier-settings')
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((json: { ok?: boolean; settings?: Partial<LegalAndShopierSettings> } | null) => {
        if (mounted && json?.ok && json.settings) {
          setLegalSettings(normalizeLegalAndShopierSettings(json.settings));
        }
      })
      .catch(() => {
        // Default legal settings stay active
      });
    return () => {
      mounted = false;
    };
  }, []);

  const visiblePlans = useMemo(
    () =>
      livePlans
        .filter((p) => p.active && getPlanCategory(p) === pricingTab)
        .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)),
    [livePlans, pricingTab]
  );

  const activeShowcaseFieldMeta = useMemo(
    () =>
      COACHING_BOX_FIELD_OPTIONS.find((opt) => opt.id === showcaseField) ||
      COACHING_BOX_FIELD_OPTIONS[0],
    [showcaseField]
  );

  const faqs = [
    {
      q: 'Mahfaza.co nedir ve kimler için tasarlanmıştır?',
      a: 'Mahfaza; LGS, YKS ve KPSS öğrencilerinin çalışma programlarını, günlük çalışma kayıtlarını, kanıt yüklemelerini ve branş bazlı deneme analizlerini tek merkezde toplayan, akademik koçlarla şeffaf ve ölçülebilir bir köprü kuran EdTech platformudur.',
    },
    {
      q: 'Öğrenci hesabı nasıl oluşturulur ve koçumla nasıl eşleşirim?',
      a: 'Ücretsiz Kayıt Ol butonunu kullanarak öğrenci rolüyle saniyeler içinde hesap oluşturabilirsiniz. Profil sayfanızda veya kayıt esnasında akademik koçunuzun size ilettiği özel davet kodunu (Örn: MHF-XXXXXX) girerek anında 360° takip sistemiyle eşleşirsiniz.',
    },
    {
      q: 'Ücretsiz plan (Free) neleri kapsar?',
      a: 'Her iki rol için de sunulan Free plan; temel çalışma takibi, günlük görevler, sınırlı deneme kayıtları ve platformun temel özelliklerini taahhütsüz ve ücretsiz olarak test etmenizi sağlar.',
    },
    {
      q: 'Deneme sonuçları ve branş netleri nasıl takip edilir?',
      a: 'Denemeler & Gelişim merkezinden TYT, AYT veya LGS denemelerinizi girersiniz. Sistem Türkçe, Matematik, Fen ve Sosyal branşlarının D/Y/B netlerini otomatik hesaplar, grafiklerle gelişiminizi ve eksik konularınızı gösterir.',
    },
    {
      q: 'Çalışma kanıtları koçuma nasıl iletilir?',
      a: 'Öğrenciler tamamladıkları görevler veya çalışma oturumları için fotoğraf, ekran görüntüsü veya PDF kanıt yükler. Koçlar bu kanıtları Çalışma & Kanıt Onay merkezinde inceleyerek onaylar ve XP ödüllerini aktifleştirir.',
    },
    {
      q: 'Paket yükseltme ve ödeme süreçleri nasıl işler?',
      a: 'Hesap & Paketler ekranından Pro veya Elite paketlere geçiş yapabilirsiniz. Havale/EFT ile ödeme bildiriminiz ve dekont yüklemeniz Süper Yönetici güvencesiyle incelenerek paketiniz hızlıca aktifleştirilir.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827] selection:bg-[#0F766E]/20 selection:text-[#0F766E]">
      {/* A. ÜST NAVİGASYON */}
      <header className="sticky top-0 z-55 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-8">
          <a
            href="#"
            className="text-xl font-black tracking-tight text-[#111827] whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <MahfazaLogoMark className="w-9 h-9 shrink-0 drop-shadow-xs" />
            <span>
              MAHFAZA<span className="text-[#10B981]">.CO</span>
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-5 text-sm font-semibold text-[#64748B]">
            <a
              href="/deneme-sinavi"
              onClick={(e) => {
                if (onOpenDenemeSinavi) {
                  e.preventDefault();
                  onOpenDenemeSinavi();
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#0B6E75] border border-emerald-200 font-bold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#0F766E]" />
              Deneme Sınavı
            </a>
            <a href="#net-hesapla" className="hover:text-[#5B21B6] transition whitespace-nowrap shrink-0">
              Net Hesapla
            </a>
            <a href="#ozellikler" className="hover:text-[#111827] transition whitespace-nowrap shrink-0">
              Özellikler
            </a>
            <a href="#ogrenciler" className="hover:text-[#111827] transition whitespace-nowrap shrink-0">
              Öğrenciler
            </a>
            <a href="#koclar" className="hover:text-[#111827] transition whitespace-nowrap shrink-0">
              Akademik Koçlar
            </a>
            <button
              type="button"
              onClick={onOpenFrekans}
              className="hover:text-[#0F766E] transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5 text-[#0F766E]" /> Frekans
            </button>
            <a href="#paketler" className="hover:text-[#111827] transition whitespace-nowrap shrink-0">
              Paketler
            </a>
            <a href="#hakkimizda" className="hover:text-[#111827] transition whitespace-nowrap shrink-0">
              Hakkımızda
            </a>
            <a href="#sss" className="hover:text-[#111827] transition whitespace-nowrap shrink-0">
              SSS
            </a>
          </nav>

          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2.5 rounded-xl font-bold text-xs text-[#111827] hover:bg-[#F1F5F9] transition whitespace-nowrap"
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-5 py-2.5 rounded-xl font-bold text-xs bg-[#0F766E] hover:bg-[#115E59] text-white shadow-lg shadow-[#0F766E]/20 transition inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Ücretsiz Başla
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <a
              href="/deneme-sinavi"
              onClick={(e) => {
                if (onOpenDenemeSinavi) {
                  e.preventDefault();
                  onOpenDenemeSinavi();
                }
              }}
              className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#0B6E75] border border-emerald-200 font-bold text-xs transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#0F766E]" />
              Deneme Sınavı
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Menüyü Aç"
              className="p-2.5 rounded-xl text-[#111827] hover:bg-[#F1F5F9] border border-[#E2E8F0] transition"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-[#E2E8F0] px-6 py-5 space-y-4 text-sm shadow-xl">
            <a
              href="#net-hesapla"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#5B21B6]"
            >
              Net Hesapla
            </a>
            <a
              href="#ozellikler"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#111827]"
            >
              Özellikler
            </a>
            <a
              href="#ogrenciler"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#111827]"
            >
              Öğrenciler
            </a>
            <a
              href="#koclar"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#111827]"
            >
              Akademik Koçlar
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenFrekans();
              }}
              className="block font-semibold text-[#0F766E]"
            >
              Frekans Topluluğu
            </button>
            <a
              href="#paketler"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#111827]"
            >
              Paketler
            </a>
            <a
              href="#hakkimizda"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#111827]"
            >
              Hakkımızda
            </a>
            <a
              href="#sss"
              onClick={() => setMobileMenuOpen(false)}
              className="block font-semibold text-[#111827]"
            >
              Sık Sorulan Sorular
            </a>
            <div className="pt-4 border-t border-[#E2E8F0] grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('login');
                }}
                className="py-3 rounded-xl font-bold text-xs text-[#111827] bg-[#F1F5F9] border border-[#E2E8F0]"
              >
                Giriş Yap
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('register');
                }}
                className="py-3 rounded-xl font-bold text-xs text-white bg-[#0F766E]"
              >
                Ücretsiz Başla
              </button>
            </div>
          </div>
        )}
      </header>

      {/* B. HERO SECTION */}
      <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-32 bg-gradient-to-b from-[#FFFFFF] via-[#F8FAFC] to-[#F1F5F9] border-b border-[#E2E8F0]">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-96 bg-gradient-to-r from-[#0F766E]/10 via-[#14B8A6]/10 to-[#7C3AED]/10 blur-3xl pointer-events-none -z-10" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          <div className="lg:col-span-6 space-y-8">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0F766E]/10 border border-[#0F766E]/20 text-[#0F766E] text-xs font-bold tracking-wide">
              <Sparkles className="w-3.5 h-3.5" /> LGS · YKS · KPSS Akıllı Akademik Koçluk
            </div>

            <h1
              className="text-4xl sm:text-6xl font-black text-[#111827] tracking-tight leading-[1.08]"
              style={{ textWrap: 'balance' }}
            >
              Çalışmanı Yönet. Gelişimini Gör. <span className="text-[#0F766E]">Hedefine Ulaş.</span>
            </h1>

            <p className="text-base sm:text-lg text-[#64748B] leading-relaxed max-w-xl font-normal">
              Mahfaza; öğrencilerin çalışma düzenini, deneme sonuçlarını ve akademik gelişimini tek merkezde toplar. Akademik koçlar ise öğrencilerini ölçülebilir verilerle takip eder.
            </p>

            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="px-7 py-4 rounded-2xl bg-[#0D7A6F] hover:bg-[#0F766E] text-white font-bold text-sm shadow-xl shadow-[#0D7A6F]/25 transition-all transform hover:-translate-y-0.5 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  Ücretsiz Başla
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href={WHATSAPP_APPOINTMENT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group px-5 py-3.5 rounded-2xl bg-white hover:bg-[#F0FDF4] text-[#0F172A] border border-[#0D7A6F]/30 hover:border-[#10B981] font-bold text-sm shadow-sm transition-all transform hover:-translate-y-0.5 inline-flex items-center gap-2.5 whitespace-nowrap"
                >
                  <span className="w-6 h-6 rounded-lg bg-[#10B981]/15 text-[#0D7A6F] group-hover:bg-[#10B981] group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                    <WhatsAppIcon className="w-3.5 h-3.5" />
                  </span>
                  <span>Ücretsiz Ön Görüşme Al</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#F0FDF4] border border-[#10B981]/30 text-[#0D7A6F] text-[10px] font-extrabold tracking-tight">
                    Haftalık 5 Kontenjan
                  </span>
                </a>
              </div>
              <div>
                <a
                  href="#ozellikler"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#64748B] hover:text-[#0F172A] transition"
                >
                  Platformu Keşfet
                  <ChevronDown className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="pt-6 border-t border-[#E2E8F0] grid grid-cols-3 gap-4 text-xs font-semibold text-[#64748B]">
              <div className="space-y-1">
                <div className="text-xl font-black text-[#111827] tabular-nums">100%</div>
                <div>Şeffaf Koçluk</div>
              </div>
              <div className="space-y-1">
                <div className="text-xl font-black text-[#111827] tabular-nums">360°</div>
                <div>Gelişim Takibi</div>
              </div>
              <div className="space-y-1">
                <div className="text-xl font-black text-[#111827] tabular-nums">PDF</div>
                <div>Anında Raporlama</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative mx-auto max-w-lg lg:max-w-none">
              <div className="absolute -inset-1 rounded-3xl bg-gradient-to-tr from-[#0F766E] via-[#14B8A6] to-[#7C3AED] opacity-25 blur-xl -z-10" />

              <div className="bg-white rounded-3xl border border-[#E2E8F0] shadow-2xl p-6 sm:p-7 space-y-6">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                      Z
                    </div>
                    <div>
                      <div className="text-xs text-[#64748B]">Öğrenci Paneli Önizlemesi</div>
                      <div className="text-base font-black text-[#111827]">Zeynep Yılmaz (YKS Sayısal)</div>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#0F766E]/10 text-[#0F766E] text-xs font-bold tabular-nums">
                    Elmas Lig · 4.850 XP
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div className="bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0] space-y-1">
                    <div className="text-[11px] font-semibold text-[#64748B]">Haftalık Çalışma</div>
                    <div className="text-xl font-black text-[#111827] tabular-nums">34s 15dk</div>
                    <div className="text-[10px] text-[#0F766E] font-bold">Hedefin %92&apos;si tamam</div>
                  </div>

                  <div className="bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0] space-y-1">
                    <div className="text-[11px] font-semibold text-[#64748B]">Son TYT Denemesi</div>
                    <div className="text-xl font-black text-[#0F766E] tabular-nums">102.50 Net</div>
                    <div className="text-[10px] text-[#64748B]">Geçene göre +4.75 net</div>
                  </div>
                </div>

                <div className="space-y-3 bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0]">
                  <div className="flex items-center justify-between text-xs font-bold text-[#111827]">
                    <span>Günlük Görev İlerlemesi</span>
                    <span className="text-[#0F766E] tabular-nums">5 / 6 Tamamlandı</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div className="w-[85%] h-full bg-gradient-to-r from-[#0F766E] to-[#14B8A6] rounded-full" />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 text-xs text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                    <ShieldCheck className="w-4 h-4 text-[#0F766E]" /> Koç Onaylı Çalışma Kanıtı Aktif
                  </span>
                  <span className="font-mono text-[11px] text-[#0F766E]">Mahfaza.co 2.0</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* C. GÜVEN VE ÜRÜN DEĞERİ ALANI */}
      <section className="py-12 bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
              <Clock className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm text-[#111827]">Planlı Çalışma Takibi</h3>
            <p className="text-xs text-[#64748B]">Günlük ve haftalık ders programları ile zamanınızı en verimli şekilde yönetin.</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
              <BarChart3 className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm text-[#111827]">Branş Bazlı Deneme Analizi</h3>
            <p className="text-xs text-[#64748B]">D/Y/B netlerini girin, sınav türüne göre eksik olduğunuz konuları anında tespit edin.</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm text-[#111827]">Akademik Koç Değerlendirmesi</h3>
            <p className="text-xs text-[#64748B]">Koçunuz çalışmalarınızı onaylar, ödev atar ve veli toplantı raporlarını PDF olarak hazırlar.</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm text-[#111827]">Ölçülebilir Gelişim</h3>
            <p className="text-xs text-[#64748B]">XP ve altın ödül sistemiyle motivasyonunuzu yüksek tutarak zirveye tırmanın.</p>
          </div>
        </div>
      </section>

      {/* C2. YKS • LGS • KPSS NET HESAPLAMA ARACI */}
      <PublicNetCalculatorSection
        onOpenWizardWithTrack={(track) => onOpenAuth('register', undefined, track)}
        onSummaryChange={setLiveCalculatorSnapshot}
      />

      {/* C3. HEDEF BÖLÜM & NET SİMÜLATÖRÜ */}
      <TargetDepartmentSimulatorSection
        liveCalculatorSnapshot={liveCalculatorSnapshot}
        onOpenWizardWithTrack={(track) => onOpenAuth('register', undefined, track)}
      />

      {/* D. PLATFORM NASIL ÇALIŞIR? */}
      <section className="py-20 bg-[#F8FAFC] border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <div className="text-xs font-bold text-[#0F766E] uppercase tracking-wider">3 Adımda Başarıya Giden Yol</div>
            <h2 className="text-3xl sm:text-4xl font-black text-[#111827]">Mahfaza Nasıl Çalışır?</h2>
            <p className="text-sm text-[#64748B]">Karmaşık takip tabloları yerine akıcı ve birbirine entegre 3 temel adım.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
            <div className="bg-white rounded-3xl border border-[#E2E8F0] p-8 space-y-4 relative shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#0F766E] text-white flex items-center justify-center font-black text-lg shadow-md shadow-[#0F766E]/30">
                1
              </div>
              <h3 className="text-lg font-black text-[#111827]">Çalışma Planını Takip Et</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Öğrenci, koçu tarafından atanan haftalık programı ve günlük görevleri inceler, odak odasında pomodoro ile çalışmaya başlar.
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-[#E2E8F0] p-8 space-y-4 relative shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#14B8A6] text-white flex items-center justify-center font-black text-lg shadow-md shadow-[#14B8A6]/30">
                2
              </div>
              <h3 className="text-lg font-black text-[#111827]">Kayıt Tut ve Kanıt Yükle</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Çözülen sorular, çalışma süreleri ve deneme sonuçları sisteme işlenir. Çözüm fotoğrafları ve çalışma kanıtları sisteme yüklenir.
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-[#E2E8F0] p-8 space-y-4 relative shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#7C3AED] text-white flex items-center justify-center font-black text-lg shadow-md shadow-[#7C3AED]/30">
                3
              </div>
              <h3 className="text-lg font-black text-[#111827]">Koçunla Analiz Et ve Geliş</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Akademik koç yüklenen kanıtları onaylar, XP puanlarını tanımlar ve detaylı branş analizleriyle eksikleri kapatmak için yönlendirir.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* E & F. ÖĞRENCİ VE KOÇ DENEYİMİ SEKMEDEN ÖN İZLEME */}
      <section id="ozellikler" className="py-20 bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <div className="text-xs font-bold text-[#0F766E] uppercase tracking-wider">Rolünüze Özel Tasarım</div>
            <h2 className="text-3xl sm:text-4xl font-black text-[#111827]">Öğrenci ve Koç Deneyimi</h2>
            <p className="text-sm text-[#64748B]">Platformun her iki taraf için sunduğu güçlü özellikleri keşfedin.</p>
          </div>

          <div className="flex justify-center">
            <div className="inline-flex bg-[#F1F5F9] p-1.5 rounded-2xl border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setActiveTabFeature('student')}
                className={`px-6 py-2.5 rounded-xl font-bold text-xs transition flex items-center gap-2 ${
                  activeTabFeature === 'student'
                    ? 'bg-white text-[#111827] shadow-sm border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <BookOpen className="w-4 h-4 text-[#0F766E]" /> Öğrenci Modülü
              </button>
              <button
                type="button"
                onClick={() => setActiveTabFeature('coach')}
                className={`px-6 py-2.5 rounded-xl font-bold text-xs transition flex items-center gap-2 ${
                  activeTabFeature === 'coach'
                    ? 'bg-white text-[#111827] shadow-sm border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <Compass className="w-4 h-4 text-[#0F766E]" /> Akademik Koç Modülü
              </button>
            </div>
          </div>

          {activeTabFeature === 'student' ? (
            <div id="ogrenciler" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <Clock className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">Çalışma & Odak</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Pomodoro odak odası, 7 günlük çalışma trendleri ve anlık sayaç ile verimli çalışma seansları.
                </p>
              </div>

              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">Deneme & Gelişim</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  TYT, AYT ve LGS branş net analizi, hedef net karşılaştırmaları ve gelişim eğrileri.
                </p>
              </div>

              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <Award className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">Ligler & Ödül Mağazası</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Haftalık XP sıralaması, Bronz-Elmas ligler arası tırmanış ve biriken XP ile ödül talebi.
                </p>
              </div>

              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">Koç Mesajlaşması</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Akademik koçunuzla birebir iletişim, soru çözümleri ve anlık geri bildirim kanalı.
                </p>
              </div>
            </div>
          ) : (
            <div id="koclar" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">360° Öğrenci Portföyü</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Tüm öğrencilerinizin akademik durumunu tek ekrandan inceleyin, detaylı dosyalara erişin.
                </p>
              </div>

              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">Kanıt & Çalışma Onayı</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Öğrenciler tarafından yüklenen ödev kanıtlarını inceleyin, revize isteyin veya XP ödüllendirin.
                </p>
              </div>

              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <Layers className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">Görev & Program Yönetimi</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Öğrencilerinize özel haftalık ders çalışma programları ve nokta atışı görevler atayın.
                </p>
              </div>

              <div className="bg-[#F8FAFC] p-6 rounded-2xl border border-[#E2E8F0] space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-black text-sm text-[#111827]">PDF Veli Raporlama</h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Veli ve branş toplantıları için profesyonel PDF gelişim raporları tek tıkla oluşturun.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* G. MAHFAZA TOPLULUK SOSYAL ÖĞRENME ALANI */}
      <section className="py-20 bg-[#F8FAFC] border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#7C3AED]/10 text-[#7C3AED] text-xs font-bold tracking-wide">
              <Zap className="w-3.5 h-3.5" /> Sosyal Öğrenme & Motivasyon
            </div>
            <h2 className="text-3xl sm:text-4xl font-black text-[#111827]">
              Mahfaza Topluluk Erişimi ile Yalnız Değilsin
            </h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Çalışma paylaşımları, motivasyon hikâyeleri, ders etiketleri ve binlerce öğrencinin buluştuğu sosyal akış ile sınav maratonunu eğlenceli ve destekleyici bir topluluk deneyimine dönüştürün.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenFrekans}
                className="px-6 py-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white font-bold text-xs transition inline-flex items-center gap-2 shadow-md"
              >
                Mahfaza Topluluğunu İncele
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="bg-white rounded-3xl border border-[#E2E8F0] p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#7C3AED]/10 text-[#7C3AED] font-bold flex items-center justify-center text-xs">
                    M
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#111827]">Mehmet Demir (YKS Sayısal)</div>
                    <div className="text-[10px] text-[#64748B]">Bugün, 14:20 · #YKS2026 #Matematik</div>
                  </div>
                </div>
                <span className="text-[10px] px-2.5 py-1 rounded-full bg-[#F1F5F9] font-bold text-[#64748B]">
                  Çalışma Paylaşımı
                </span>
              </div>

              <p className="text-xs text-[#111827] font-medium leading-relaxed">
                Bugün TYT Matematik denemesinde 35 doğru 2 yanlış çıkardım! Pomodoro ile 3 saat kesintisiz çalıştım. Hedefe her gün bir adım daha yaklaşıyoruz. 🚀📚
              </p>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 flex items-center justify-between text-xs font-bold text-[#64748B]">
                <span>❤️ 42 Beğeni</span>
                <span>💬 8 Yorum</span>
                <span className="text-[#0F766E]">Mahfaza Topluluk</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* H. MAHFAZA KOÇLUK KUTUSU NEDİR? TANITIM VİTRİNİ */}
      <section id="kocluk-kutusu" className="py-20 bg-[#F8FAFC] border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white rounded-3xl border border-[#E2E8F0] p-7 sm:p-10 shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="text-xs font-bold text-[#0F766E] tracking-wide">
                    Mahfaza Koçluk Kutusu Nedir?
                  </div>
                  <h2 className="text-3xl sm:text-4xl font-black text-[#111827] tracking-tight leading-tight">
                    Alanına Özel Kitap &amp; Deneme Kutusu Her Ay Kapında
                  </h2>
                  <p className="text-sm text-[#64748B] leading-relaxed max-w-2xl">
                    Sadece dijital takip değil; akademik koçunun belirlediği müfredat temposuna uyumlu
                    soru bankaları, Türkiye geneli formatında denemeler ve basılı haftalık planlayıcı
                    her ay ücretsiz kargo ile adresine ulaşır.
                  </p>
                </div>

                {/* Değer Vurgusu */}
                <div className="rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] p-4 sm:p-5 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                    <Package className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-black text-[#111827]">
                      Ayda 4 saat özel ders bütçesine 30 gün tam takip + kitap kutusu
                    </div>
                    <p className="text-xs text-[#0F766E] font-medium leading-relaxed">
                      Haftalık birebir canlı koçluk, günlük ödev/kanıt onayı, Öğrenci Elite dijital
                      paneli, aylık PDF veli raporu ve kapına gelen fiziksel kaynak kutusu tek pakette.
                    </p>
                  </div>
                </div>

                {/* Alan Seçimine Göre Önizleme */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-[#111827]">
                    Alanını seç, aylık kutu içeriğini incele:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {COACHING_BOX_FIELD_OPTIONS.map((opt) => {
                      const active = showcaseField === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setShowcaseField(opt.id);
                            setSelectedBoxField(opt.id);
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                            active
                              ? 'bg-[#0F766E] text-white border-[#0F766E]'
                              : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:border-[#0F766E] hover:text-[#111827]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sağ Sütun: Seçilen Alanın Kutu İçeriği */}
              <div className="lg:col-span-5 bg-[#F8FAFC] rounded-2xl border border-[#E2E8F0] p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                    <div>
                      <div className="text-xs font-semibold text-[#64748B]">
                        Aylık Fiziksel Kutu İçeriği
                      </div>
                      <h3 className="text-lg font-black text-[#111827] mt-0.5">
                        {activeShowcaseFieldMeta.label} Kutusu
                      </h3>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-white border border-[#E2E8F0] text-[#0F766E] flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5" />
                    </div>
                  </div>

                  <ul className="space-y-3 text-xs sm:text-sm text-[#111827] font-medium">
                    {activeShowcaseFieldMeta.boxContents.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Kargo Teslimatı</span>
                    <span className="font-bold text-[#0F766E]">Her Ay Adrese Ücretsiz Kargo</span>
                  </div>
                  <a
                    href="#paketler"
                    onClick={() => setPricingTab('coaching_box')}
                    className="w-full py-3 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition flex items-center justify-center gap-2"
                  >
                    Koçluk Kutusu Paketini İncele
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* I. PAKETLER */}
      <section id="paketler" className="py-20 bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#0F766E] tracking-wide">
                  Esnek ve Şeffaf Fiyatlandırma
                </div>
                <h2 className="text-3xl sm:text-4xl font-black text-[#111827] tracking-tight">
                  Size Uygun Paketi Seçin
                </h2>
                <p className="text-sm text-[#64748B]">
                  Birebir koçluk ve aylık kitap kutusuyla tam destek alın veya dijital panel planlarıyla hemen başlayın.
                </p>
              </div>

              {/* 3 Temiz Fiyatlandırma Sekmesi */}
              <div className="inline-flex flex-wrap items-center gap-1 bg-[#F1F5F9] p-1.5 rounded-2xl border border-[#E2E8F0] self-start">
                {(
                  [
                    { id: 'coaching_box', label: 'Birebir Koçluk & Kutu' },
                    { id: 'digital_student', label: 'Dijital Panel (Öğrenci)' },
                    { id: 'coach', label: 'Akademik Koçlar' },
                  ] as const
                ).map((tab) => {
                  const isActive = pricingTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPricingTab(tab.id)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-white text-[#111827] shadow-sm border border-[#E2E8F0]'
                          : 'text-[#64748B] hover:text-[#111827]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dönem Seçici: 1 / 3 / 6 / 12 Ay Tutarlılığı */}
            <div className="flex justify-start lg:justify-end">
              <div className="inline-flex flex-wrap items-center gap-1 bg-[#F1F5F9] p-1.5 rounded-2xl border border-[#E2E8F0]">
                {BILLING_TERM_OPTIONS.map((term) => {
                  const isActive = termMonths === term;
                  const meta = BILLING_TERM_META[term];
                  return (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setTermMonths(term)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#0F766E] text-white shadow-sm'
                          : 'text-[#64748B] hover:text-[#111827]'
                      }`}
                    >
                      <span>{meta.label}</span>
                      {meta.discountLabel && (
                        <span
                          className={`text-[11px] font-bold ${
                            isActive ? 'text-white/90' : 'text-[#0F766E]'
                          }`}
                        >
                          ({meta.discountLabel})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Paket Kartları */}
          <div
            className={
              pricingTab === 'coaching_box'
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl mx-auto'
                : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6'
            }
          >
            {visiblePlans.map((plan) => {
              const breakdown = getPlanTermPricingBreakdown(plan, termMonths);
              const isCoachingBox = plan.plan_key === 'coaching_box';
              const isFeatured =
                isCoachingBox ||
                plan.plan_key === 'student_pro' ||
                plan.plan_key === 'coach_pro' ||
                Boolean(plan.badge_label && plan.badge_label.trim().length > 0);
              const badgeText =
                plan.badge_label && plan.badge_label.trim().length > 0
                  ? plan.badge_label.trim()
                  : plan.plan_key === 'student_pro' || plan.plan_key === 'coach_pro'
                  ? 'EN ÇOK TERCİH EDİLEN'
                  : isCoachingBox
                  ? 'En Popüler · Her Şey Dahil'
                  : null;
              const planFeatures = Array.isArray(plan.features) ? plan.features : [];
              const termMeta = BILLING_TERM_META[termMonths];

              return (
                <div
                  key={plan.plan_key}
                  className={`min-w-0 rounded-3xl border p-6 sm:p-7 flex flex-col justify-between space-y-6 transition-all ${
                    isFeatured
                      ? 'bg-white border-[#0F766E] shadow-xl shadow-[#0F766E]/10 ring-1 ring-[#0F766E]/25'
                      : 'bg-white border-[#E2E8F0] shadow-sm hover:border-[#CBD5E1]'
                  }`}
                >
                  <div className="space-y-4 min-w-0">
                    <div className="space-y-2">
                      {badgeText ? (
                        <div className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-[10px] font-black tracking-wider uppercase">
                          {badgeText}
                        </div>
                      ) : (
                        <div className="h-[22px]" aria-hidden="true" />
                      )}
                      <h3 className="text-xl font-black text-[#0F172A] tracking-tight">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#64748B] leading-relaxed min-h-[36px]">
                        {plan.tagline}
                      </p>
                    </div>

                    {/* 1. Efektif Aylık Fiyat (En Büyük) → 2. Eski Aylık Liste Fiyatı + İndirim → 3. Toplam Dönem Ödemesi & Avantaj Kutusu */}
                    <div className="pt-4 border-t border-[#E2E8F0] space-y-3 tabular-nums">
                      {breakdown.isFree ? (
                        <div className="space-y-2">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-4xl font-black tracking-tight text-[#0F172A]">
                              ₺0
                            </span>
                            <span className="text-sm font-bold text-[#64748B]">/ ay</span>
                          </div>
                          <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5">
                            <div className="text-xs font-bold text-[#0F172A]">
                              Tamamen Ücretsiz Başlangıç
                            </div>
                            <div className="text-[11px] text-[#64748B] font-medium mt-0.5">
                              Kart bilgisi gerekmez · Hemen panele başla
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* 1. İndirimli Efektif Aylık Fiyat — En Büyük Başlık */}
                          <div className="space-y-1.5">
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span className="text-4xl font-black tracking-tight text-[#0F172A]">
                                {formatPlanPrice(breakdown.effectiveMonthlyPrice, plan.currency)}
                              </span>
                              <span className="text-sm font-bold text-[#64748B]">/ ay</span>
                            </div>

                            {/* 2. Normal Aylık Liste Fiyatı (Üstü Çizili) + İndirim Yüzdesi */}
                            {termMonths > 1 &&
                            breakdown.discountPercent > 0 &&
                            breakdown.monthlyListPrice !== null ? (
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-[#64748B]">
                                  Normal aylık fiyat:{' '}
                                  <span className="line-through text-[#94A3B8] font-bold">
                                    {formatPlanPrice(breakdown.monthlyListPrice, plan.currency)}
                                  </span>
                                </span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] text-[11px] font-extrabold whitespace-nowrap">
                                  %{breakdown.discountPercent} İndirim
                                </span>
                              </div>
                            ) : (
                              <div className="text-xs font-medium text-[#64748B]">
                                Aylık standart liste fiyatı
                              </div>
                            )}
                          </div>

                          {/* 3 & 4. Toplam Dönem Ödemesi & Dönem Avantajı Özet Kutusu */}
                          <div
                            className={`rounded-2xl border px-3.5 py-2.5 space-y-1 ${
                              isFeatured
                                ? 'bg-[#F0FDFA] border-[#99F6E4]'
                                : 'bg-[#F8FAFC] border-[#E2E8F0]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[#475569]">
                                {termMonths === 1
                                  ? '1 Aylık Toplam Ödeme:'
                                  : `${termMonths} Aylık Toplam Ödeme:`}
                              </span>
                              <span className="font-black text-[#0F172A] whitespace-nowrap">
                                {formatPlanPrice(breakdown.finalPeriodPrice, plan.currency)}
                              </span>
                            </div>
                            {termMonths > 1 && breakdown.discountAmount > 0 ? (
                              <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-[#047857]">
                                <span>Dönem Kazancı</span>
                                <span className="whitespace-nowrap">
                                  {formatPlanPrice(breakdown.discountAmount, plan.currency)} dönem avantajı
                                </span>
                              </div>
                            ) : (
                              <div className="text-[11px] font-medium text-[#64748B]">
                                3, 6 veya 12 aylık seçerek %20&apos;ye varan avantaj kazanın
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Özellik Listesi */}
                    {planFeatures.length > 0 ? (
                      <ul className="space-y-2.5 text-xs sm:text-[13px] text-[#111827] pt-2 font-medium">
                        {planFeatures.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <ul className="space-y-2.5 text-xs text-[#111827] pt-2 font-medium tabular-nums">
                        {plan.role_target === 'coach' && (
                          <li className="flex items-center gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                            <span>
                              {plan.max_students
                                ? `${plan.max_students} Aktif Öğrenci Kapasitesi`
                                : 'Sınırsız Öğrenci'}
                            </span>
                          </li>
                        )}
                        <li className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                          <span>
                            {plan.task_limit
                              ? `${plan.task_limit} Görev Atama Limiti`
                              : 'Sınırsız Görev Yönetimi'}
                          </span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                          <span>
                            {plan.exam_limit
                              ? `${plan.exam_limit} Deneme Kayıt Limiti`
                              : 'Sınırsız Deneme Analizi'}
                          </span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                          <span>{plan.proof_storage_mb} MB Güvenli Depolama</span>
                        </li>
                      </ul>
                    )}

                    {/* Mahfaza Koçluk Kutusu Alan Seçici & Opsiyonel Teslimat Adresi */}
                    {isCoachingBox && (
                      <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-[#111827]">
                            Kutu Alanınızı Seçin
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {COACHING_BOX_FIELD_OPTIONS.map((opt) => {
                              const active = selectedBoxField === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setSelectedBoxField(opt.id)}
                                  className={`px-3 py-2 rounded-xl text-xs font-bold border text-left transition whitespace-nowrap truncate ${
                                    active
                                      ? 'bg-[#F0FDFA] text-[#0F766E] border-[#0F766E]'
                                      : 'bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:border-[#94A3B8]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
                            <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                            Kargo Teslimat Adresi (İsteğe bağlı)
                          </label>
                          <input
                            type="text"
                            value={boxShippingAddress}
                            onChange={(e) => setBoxShippingAddress(e.target.value)}
                            placeholder="İl / İlçe / Açık teslimat adresi..."
                            className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenAuth('register', {
                        planKey: plan.plan_key,
                        roleTarget: plan.role_target,
                        termMonths,
                        ...(isCoachingBox
                          ? {
                              boxField: selectedBoxField,
                              shippingAddress: boxShippingAddress.trim(),
                            }
                          : {}),
                      })
                    }
                    className={`w-full py-3.5 rounded-2xl font-bold text-xs transition shadow-sm ${
                      isFeatured
                        ? 'bg-[#0F766E] hover:bg-[#115E59] text-white shadow-md shadow-[#0F766E]/20'
                        : 'bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#111827] border border-[#E2E8F0]'
                    }`}
                  >
                    {breakdown.isFree
                      ? 'Ücretsiz Başla'
                      : isCoachingBox
                      ? `${selectedBoxField} Kutusu ile ${termMeta.shortLabel} Başvur`
                      : `${termMeta.shortLabel} Başvur`}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Ücretsiz Birebir Akademik Analiz & Ön Görüşme Bannerı */}
          <div className="max-w-5xl mx-auto rounded-3xl bg-[#F8FAFC] border border-[#0D7A6F]/25 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#10B981]/15 text-[#0D7A6F] border border-[#10B981]/25 flex items-center justify-center shrink-0">
                <WhatsAppIcon className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0D7A6F]">
                  Ücretsiz Birebir Akademik Analiz &amp; Ön Görüşme
                </div>
                <h3 className="text-lg sm:text-xl font-black text-[#0F172A] tracking-tight">
                  Hangi paketin sana uygun olduğundan emin değil misin?
                </h3>
                <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                  Ücretsiz birebir akademik analiz ve örnek PDF veli raporu sunumu için hemen yaz.
                </p>
              </div>
            </div>
            <a
              href={WHATSAPP_APPOINTMENT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3.5 rounded-2xl bg-[#0D7A6F] hover:bg-[#0F766E] text-white font-bold text-xs sm:text-sm shadow-lg shadow-[#0D7A6F]/20 transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <WhatsAppIcon className="w-4 h-4 text-[#A7F3D0]" />
              <span>WhatsApp&apos;tan Ücretsiz Randevu Al</span>
            </a>
          </div>
        </div>
      </section>

      {/* J. KURUCULARIMIZ & HAKKIMIZDA */}
      <section
        id="hakkimizda"
        className="py-20 bg-[#F7F8FC] border-b border-slate-200 scroll-mt-24"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
          {/* Üst Başlık ve Ortak Vizyon */}
          <div className="max-w-3xl mx-auto text-center space-y-4">
            <div className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-[#5B21B6]/10 border border-[#5B21B6]/20 text-[#5B21B6] text-[11px] font-extrabold tracking-wider">
              KURUCULARIMIZ &amp; VİZYON
            </div>
            <h2
              className="text-2xl sm:text-3xl lg:text-[36px] font-black text-[#0F172A] tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Eğitimci-Yazar Serkan Koçak ve Fen Bilgisi Öğretmeni Ayşegül Koçak Tarafından
              Kuruldu
            </h2>
            <p className="text-sm sm:text-[15px] text-[#334155] leading-relaxed">
              Mahfaza, yıllardır YKS, LGS ve KPSS hazırlık süreçlerinde öğrencilere rehberlik
              eden{' '}
              <strong className="font-bold text-[#0F172A]">
                Eğitimci-Yazar Serkan Koçak
              </strong>{' '}
              ve{' '}
              <strong className="font-bold text-[#0F172A]">
                Fen Bilgisi Öğretmeni Ayşegül Koçak
              </strong>{' '}
              tarafından; disiplinli akademik koçluğu, Türkiye Geneli kurumsal deneme kültürünü
              ve modern yapay zekâ teknolojisini tek çatı altında buluşturmak amacıyla birlikte
              kuruldu.
            </p>
          </div>

          {/* İki Yan Yana Kurucu Kartı (Fotoğrafsız, Tipografik & İkonlu) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-stretch">
            {/* Kurucu Kartı 1: Serkan Koçak */}
            <article className="bg-white rounded-3xl border border-slate-200 shadow-sm p-7 sm:p-9 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#0F172A] text-[#C4B5FD] flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                      Serkan Koçak
                    </h3>
                    <p className="text-xs sm:text-sm font-semibold text-[#5B21B6]">
                      Tarih Öğretmeni • Araştırmacı Yazar • Akademik Koç
                    </p>
                  </div>
                </div>

                <p className="text-sm sm:text-[15px] text-[#334155] leading-relaxed">
                  Akademik çalışmalarında{' '}
                  <strong className="font-bold text-[#0F172A]">
                    Viking Çağı İskandinavya tarihi
                  </strong>
                  ,{' '}
                  <strong className="font-bold text-[#0F172A]">
                    İskandinav-Bizans temasları
                  </strong>{' '}
                  ve{' '}
                  <strong className="font-bold text-[#0F172A]">Osmanlı tarihi</strong> üzerine
                  araştırmalar yürüten Serkan Koçak; tarihsel analiz disiplinini ve stratejik
                  düşünme alışkanlığını Mahfaza&apos;nın sınav koçluğu sistemine aktarmaktadır.
                </p>
              </div>

              <div className="pt-5 border-t border-slate-100 space-y-5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs font-semibold text-[#475569]">
                  {SERKAN_EXPERTISE_TAGS.map((tag, index) => (
                    <span key={tag} className="inline-flex items-center gap-2.5">
                      {index > 0 && (
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                      )}
                      <span>{tag}</span>
                    </span>
                  ))}
                </div>

                <div>
                  <a
                    href={FOUNDER_LINKEDIN_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 min-h-[42px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B21B6] text-white font-bold text-xs sm:text-sm transition-colors whitespace-nowrap"
                  >
                    <LinkedInIcon className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                    <span>LinkedIn Profili</span>
                  </a>
                </div>
              </div>
            </article>

            {/* Kurucu Kartı 2: Ayşegül Koçak */}
            <article className="bg-white rounded-3xl border border-slate-200 shadow-sm p-7 sm:p-9 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#5B21B6]/10 text-[#5B21B6] flex items-center justify-center shrink-0">
                    <FlaskConical className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                      Ayşegül Koçak
                    </h3>
                    <p className="text-xs sm:text-sm font-semibold text-[#5B21B6]">
                      Fen Bilgisi Öğretmeni • LGS &amp; Fen Bilimleri Uzmanı
                    </p>
                  </div>
                </div>

                <p className="text-sm sm:text-[15px] text-[#334155] leading-relaxed">
                  Fen Bilimleri ve LGS hazırlık süreçlerinde deney, kavramsal anlama ve düzenli
                  takip odaklı eğitim anlayışıyla öğrencilere rehberlik eden Ayşegül Koçak;
                  bilimsel düşünme becerisini ve disiplinli çalışma alışkanlığını Mahfaza
                  ekosistemine taşımaktadır.
                </p>
              </div>

              <div className="pt-5 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs font-semibold text-[#475569]">
                  {AYSEGUL_EXPERTISE_TAGS.map((tag, index) => (
                    <span key={tag} className="inline-flex items-center gap-2.5">
                      {index > 0 && (
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                      )}
                      <span>{tag}</span>
                    </span>
                  ))}
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* K. SIK SORULAN SORULAR (FAQ) */}
      <section id="sss" className="py-20 bg-[#F8FAFC] border-b border-[#E2E8F0] scroll-mt-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center space-y-3">
            <div className="text-xs font-bold text-[#0F766E] uppercase tracking-wider">Merak Edilenler</div>
            <h2 className="text-3xl sm:text-4xl font-black text-[#111827]">Sık Sorulan Sorular</h2>
            <p className="text-sm text-[#64748B]">Mahfaza.co hakkında en çok sorulan soruların yanıtları.</p>
          </div>

          <div className="space-y-4">
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden transition-all shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full p-5 text-left font-bold text-sm sm:text-base text-[#111827] flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-[#0F766E] transition-transform shrink-0 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-xs sm:text-sm text-[#64748B] leading-relaxed border-t border-[#E2E8F0] pt-4">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* K. SON ÇAĞRI VE FOOTER */}
      <footer className="bg-[#111827] text-white pt-16 pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="bg-gradient-to-r from-[#0F766E] to-[#14B8A6] rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl">
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
              Akademik gelişimini bugünden yönetmeye başla.
            </h2>
            <p className="text-xs sm:text-sm text-white/90 max-w-xl mx-auto">
              Mahfaza.co 2.0 ile çalışma disiplinini kur, koçunla senkronize ol ve hedefine ulaş.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="px-8 py-4 rounded-2xl bg-[#111827] hover:bg-[#1F2937] text-white font-black text-sm shadow-xl transition-all inline-flex items-center gap-2"
              >
                Ücretsiz Hesap Oluştur
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 pt-8 border-t border-white/10 text-xs text-white/70">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-sm font-black tracking-tight text-white">
                <MahfazaLogoMark className="w-7 h-7 shrink-0" />
                <span>
                  MAHFAZA<span className="text-[#10B981]">.CO</span>
                </span>
              </div>
              <p className="leading-relaxed">
                LGS, YKS ve KPSS sınavlarına hazırlanan öğrenciler ve akademik koçlar için geliştirilmiş 360° EdTech platformu.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-white uppercase tracking-wider">Platform</div>
              <a href="#net-hesapla" className="block hover:text-white transition">Net Hesaplama Aracı</a>
              <a href="#ozellikler" className="block hover:text-white transition">Özellikler</a>
              <a href="#ogrenciler" className="block hover:text-white transition">Öğrenci Deneyimi</a>
              <a href="#koclar" className="block hover:text-white transition">Akademik Koçluk</a>
              <button type="button" onClick={onOpenFrekans} className="block hover:text-white transition">Frekans Sosyal</button>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-white uppercase tracking-wider">Kurumsal & Paketler</div>
              <a href="#hakkimizda" className="block hover:text-white transition">Hakkımızda</a>
              <a href="#paketler" className="block hover:text-white transition">Fiyatlandırma</a>
              <a href="#sss" className="block hover:text-white transition">Sık Sorulan Sorular</a>
              <button type="button" onClick={() => onOpenAuth('login')} className="block hover:text-white transition">Giriş Yap</button>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-bold text-white uppercase tracking-wider">
                Yasal Bilgiler &amp; İletişim
              </div>
              <div className="space-y-1 text-white/80">
                <div className="font-bold text-white">{legalSettings.providerName}</div>
                <div className="text-white/65">{legalSettings.providerCity}</div>
                {hasPublicTaxInfo(legalSettings) && (
                  <div className="text-[11px] text-white/65">
                    {[legalSettings.taxOffice, legalSettings.taxNumber].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>

              <div className="pt-1.5 space-y-1.5 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveLegalModal('mesafeli_satis')}
                  className="block text-left hover:text-white transition underline-offset-4 hover:underline"
                >
                  Mesafeli Satış Sözleşmesi
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLegalModal('iptal_iade')}
                  className="block text-left hover:text-white transition underline-offset-4 hover:underline"
                >
                  İptal ve İade Koşulları
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLegalModal('kvkk')}
                  className="block text-left hover:text-white transition underline-offset-4 hover:underline"
                >
                  Gizlilik ve KVKK Aydınlatma Metni
                </button>
              </div>

              <div className="pt-1.5 space-y-1.5 border-t border-white/10">
                <a
                  href={`mailto:${legalSettings.providerEmail}`}
                  className="block hover:text-white transition"
                >
                  {legalSettings.providerEmail}
                </a>
                {legalSettings.providerPhone && (
                  <a
                    href={buildTelHref(legalSettings.providerPhone) || CONTACT_PHONE_HREF}
                    className="inline-flex items-center gap-2 text-white/90 hover:text-[#10B981] font-semibold transition tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>{legalSettings.providerPhone}</span>
                  </a>
                )}
                <a
                  href={
                    (legalSettings.providerPhone &&
                      buildWhatsAppHref(
                        legalSettings.providerPhone,
                        'Merhaba, Mahfaza Koçluk hakkında bilgi almak istiyorum.'
                      )) ||
                    WHATSAPP_APPOINTMENT_URL
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-[#10B981] hover:text-[#34D399] font-semibold transition"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>WhatsApp Ücretsiz Ön Görüşme</span>
                </a>
              </div>
            </div>
          </div>

          <div className="pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/60">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1.5">
              <span>© 2026 Mahfaza.co 2.0 · Tüm hakları saklıdır.</span>
              <span aria-hidden="true" className="hidden sm:inline text-white/30">·</span>
              <span className="inline-flex items-center gap-2 text-white/75">
                <span>
                  Eğitimci-Yazar Serkan Koçak ve Fen Bilgisi Öğretmeni Ayşegül Koçak tarafından
                  kuruldu.
                </span>
                <a
                  href={FOUNDER_LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Serkan Koçak LinkedIn Profili"
                  title="Serkan Koçak — LinkedIn"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/10 hover:bg-[#5B21B6] text-white/85 hover:text-white transition-colors shrink-0"
                >
                  <LinkedInIcon className="w-3.5 h-3.5" />
                </a>
              </span>
            </div>
            <div className="flex items-center gap-4 text-white/50">
              <span>Güvenli Supabase Altyapısı</span>
              <span>·</span>
              <span>Crisp Nordic Studio Tasarım Dili</span>
            </div>
          </div>
        </div>
      </footer>

      {/* YASAL SÖZLEŞMELER & KVKK MODALI (GİRİŞ GEREKTİRMEZ) */}
      <LegalDocumentModal
        activeModal={activeLegalModal}
        settings={legalSettings}
        onClose={() => setActiveLegalModal(null)}
        onSwitchModal={(next) => setActiveLegalModal(next)}
      />

      {/* SABİT (FLOATING) WHATSAPP RANDEVU BUTONU (SAĞ ALT) */}
      <a
        href={WHATSAPP_APPOINTMENT_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="WhatsApp ile Ücretsiz Ön Görüşme Al"
        title="Ücretsiz Birebir Akademik Analiz & Ön Görüşme"
        className="fixed bottom-5 right-5 z-50 inline-flex items-center justify-center gap-2.5 h-13 w-13 sm:w-auto sm:px-5 rounded-full bg-gradient-to-r from-[#0D7A6F] to-[#10B981] hover:from-[#0B665D] hover:to-[#059669] text-white font-bold text-xs sm:text-sm shadow-xl shadow-[#0D7A6F]/30 border border-white/20 transition-all transform hover:-translate-y-0.5 active:scale-95"
      >
        <WhatsAppIcon className="w-5 h-5 shrink-0" />
        <span className="hidden sm:inline whitespace-nowrap">Ücretsiz Ön Görüşme</span>
      </a>
    </div>
  );
}
