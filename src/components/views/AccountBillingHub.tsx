import { User, Crown, GraduationCap, Calendar, Clock, CheckCircle2 } from 'lucide-react';
import {
  CoachProfile,
  CommercialServiceCatalog,
  GameWorldConfig,
  LinkedCoachCoverage,
  PaymentRequest,
  PaymentSettings,
  PomodoroSession,
  StudentProfile,
  StudyLog,
  StudyProof,
  SubscriptionEntitlement,
  SubscriptionPlan,
  TutoringCreditWallet,
  TutoringSessionLog,
  UserRole,
  UserSubscription,
  XpTransaction,
} from '../../types';
import { ProfilimView } from './ProfilimView';
import { PaketlerimView } from './PaketlerimView';
import { CoachProfileSection } from '../coach/CoachProfileSection';

export type AccountBillingSubTab = 'profile' | 'packages' | 'tutoring';

interface AccountBillingHubProps {
  activeSubTab: AccountBillingSubTab;
  onChangeSubTab: (sub: AccountBillingSubTab) => void;
  user: any;
  activeRole: UserRole;
  student: StudentProfile;
  coachProfile: CoachProfile;
  isDemoSession: boolean;
  plans: SubscriptionPlan[];
  entitlements: SubscriptionEntitlement[];
  subscription: UserSubscription | null;
  linkedCoachCoverage?: LinkedCoachCoverage | null;
  paymentSettings: PaymentSettings;
  paymentRequests: PaymentRequest[];
  currentTaskCount: number;
  currentExamCount: number;
  currentActiveStudentsCount: number;
  studyLogs?: StudyLog[];
  proofs?: StudyProof[];
  pomodoroSessions?: PomodoroSession[];
  xpTransactions?: XpTransaction[];
  gameWorldConfig?: GameWorldConfig;
  commercialCatalog?: CommercialServiceCatalog;
  tutoringWallet?: TutoringCreditWallet | null;
  tutoringLogs?: TutoringSessionLog[];
  equippedFrameId?: string;
  equippedTitleId?: string;
  onEquipCosmetic?: (cosmetics: { frameId: string; titleId: string }) => void;
  onUpdateStudent: (updated: Partial<StudentProfile>) => void;
  onUpdateCoachProfile: (updated: Partial<CoachProfile>) => void;
  onRefreshCommercial: () => Promise<void>;
}

export function AccountBillingHub({
  activeSubTab,
  onChangeSubTab,
  user,
  activeRole,
  student,
  coachProfile,
  isDemoSession,
  plans,
  entitlements,
  subscription,
  linkedCoachCoverage = null,
  paymentSettings,
  paymentRequests,
  currentTaskCount,
  currentExamCount,
  currentActiveStudentsCount,
  studyLogs = [],
  proofs = [],
  pomodoroSessions = [],
  xpTransactions = [],
  gameWorldConfig,
  commercialCatalog,
  tutoringWallet = null,
  tutoringLogs = [],
  equippedFrameId,
  equippedTitleId,
  onEquipCosmetic,
  onUpdateStudent,
  onUpdateCoachProfile,
  onRefreshCommercial,
}: AccountBillingHubProps) {
  const firstTab: AccountBillingSubTab = activeRole === 'coach' ? 'packages' : 'profile';
  const secondTab: AccountBillingSubTab = activeRole === 'coach' ? 'profile' : 'packages';

  const renderTabButton = (tabId: AccountBillingSubTab) => {
    const isProfile = tabId === 'profile';
    const isTutoring = tabId === 'tutoring';
    const isActive = activeSubTab === tabId;
    return (
      <button
        key={tabId}
        type="button"
        onClick={() => onChangeSubTab(tabId)}
        className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
          isActive
            ? 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950'
            : 'text-[#6B7280] student-dark:text-slate-400 hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
        }`}
      >
        {isProfile ? (
          <User className="w-4 h-4" />
        ) : isTutoring ? (
          <GraduationCap className="w-4 h-4 text-[#0F766E] student-dark:text-emerald-400" />
        ) : (
          <Crown className="w-4 h-4 text-[#D97706] student-dark:text-amber-400" />
        )}
        <span>
          {isProfile
            ? activeRole === 'coach'
              ? 'Koç Profili'
              : 'Profilim & Karakter'
            : isTutoring
            ? `Özel Derslerim (${tutoringWallet?.remaining_credits ?? 0})`
            : activeRole === 'coach'
            ? 'Koç Paketleri & Kapasite'
            : 'Paketlerim & Yükseltme'}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-1.5 flex items-center gap-1 overflow-x-auto">
        {renderTabButton(firstTab)}
        {renderTabButton(secondTab)}
        {activeRole === 'student' && renderTabButton('tutoring')}
      </div>

      {activeSubTab === 'profile' ? (
        activeRole === 'coach' ? (
          <CoachProfileSection
            coachProfile={coachProfile}
            isDemoSession={isDemoSession}
            onUpdateCoachProfile={onUpdateCoachProfile}
          />
        ) : (
          <ProfilimView
            student={student}
            isDemoSession={isDemoSession}
            studyLogs={studyLogs}
            proofs={proofs}
            pomodoroSessions={pomodoroSessions}
            xpTransactions={xpTransactions}
            gameWorldConfig={gameWorldConfig}
            equippedFrameId={equippedFrameId}
            equippedTitleId={equippedTitleId}
            onEquipCosmetic={onEquipCosmetic}
            onUpdateStudent={onUpdateStudent}
          />
        )
      ) : activeSubTab === 'tutoring' && activeRole === 'student' ? (
        <div className="space-y-6 max-w-5xl mx-auto">
          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F766E] uppercase tracking-wider">
                  <GraduationCap className="w-4 h-4" />
                  <span>ÖZEL DERSLERİM</span>
                </div>
                <h2 className="text-xl font-extrabold text-[#111827] mt-0.5">
                  Birebir 50 Dakikalık Özel Ders Kredisi &amp; Seans Defteri
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Satın aldığınız veya yönetici tarafından tanımlanan 50 dakikalık birebir ders haklarınız ve tamamlanan ders kayıtlarınız.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeSubTab('packages')}
                className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold shrink-0 transition"
              >
                Özel Ders Paketi Seç / Ekle
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
              <div className="p-4 rounded-2xl bg-[#F0FDFA] border border-[#99F6E4]">
                <div className="text-[#0F766E] font-semibold">Kalan Ders Hakkı</div>
                <div className="text-2xl font-extrabold text-[#111827] mt-1">
                  {tutoringWallet?.remaining_credits ?? 0}
                </div>
                <div className="text-[11px] text-[#6B7280]">50 dk birebir seans</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280] font-semibold">Kullanılan Ders</div>
                <div className="text-2xl font-extrabold text-[#111827] mt-1">
                  {tutoringWallet?.used_credits ?? 0}
                </div>
                <div className="text-[11px] text-[#6B7280]">Tamamlanan oturum</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280] font-semibold">Toplam Tanımlı Hak</div>
                <div className="text-2xl font-extrabold text-[#111827] mt-1">
                  {tutoringWallet?.total_credits ?? 0}
                </div>
                <div className="text-[11px] text-[#6B7280]">Dönem toplamı</div>
              </div>
              <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB]">
                <div className="text-[#6B7280] font-semibold">Aylık Plan Kotası</div>
                <div className="text-2xl font-extrabold text-[#111827] mt-1">
                  {tutoringWallet?.monthly_allowance ?? 0}×50 dk
                </div>
                <div className="text-[11px] text-[#6B7280] truncate">
                  {tutoringWallet?.active_bundle_label || 'Aktif özel ders eklentisi yok'}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-[#E5E7EB] p-6 space-y-4">
            <h3 className="font-extrabold text-base text-[#111827]">
              İşlenen Özel Ders Kayıtları ({tutoringLogs.length})
            </h3>
            {tutoringLogs.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#F9FAFB] border border-dashed border-[#D1D5DB] text-center text-xs text-[#6B7280]">
                Henüz işlenmiş birebir özel ders oturum kaydınız bulunmuyor.
              </div>
            ) : (
              <div className="space-y-2.5">
                {tutoringLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-[#111827]">
                        <CheckCircle2 className="w-4 h-4 text-[#0F766E]" />
                        <span>{log.subject}</span>
                        {log.topic && (
                          <span className="text-[#6B7280] font-medium">· {log.topic}</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {log.session_date}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {log.duration_minutes} dk
                        </span>
                        <span>Öğretmen: {log.coach_name}</span>
                      </div>
                      {log.notes && (
                        <p className="text-[11px] text-[#111827]/80 pt-0.5">{log.notes}</p>
                      )}
                    </div>
                    <span className="px-3 py-1 rounded-full bg-white border border-[#E5E7EB] text-[11px] font-bold text-[#111827] self-start sm:self-center shrink-0">
                      -{log.credits_deducted} Kredi
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <PaketlerimView
          user={user}
          activeRole={activeRole}
          userName={activeRole === 'coach' ? coachProfile.full_name : student.full_name}
          userEmail={
            user?.email || (activeRole === 'coach' ? coachProfile.email : student.email)
          }
          isDemoSession={isDemoSession}
          plans={plans}
          entitlements={entitlements}
          subscription={subscription}
          linkedCoachCoverage={linkedCoachCoverage}
          paymentSettings={paymentSettings}
          paymentRequests={paymentRequests}
          currentTaskCount={currentTaskCount}
          currentExamCount={currentExamCount}
          currentActiveStudentsCount={currentActiveStudentsCount}
          commercialCatalog={commercialCatalog}
          tutoringWallet={tutoringWallet}
          studentExamType={student.exam_type}
          onRefreshCommercial={onRefreshCommercial}
        />
      )}
    </div>
  );
}

