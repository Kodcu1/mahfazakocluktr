import { NotebookPen, Calendar, ClipboardCheck, Timer } from 'lucide-react';
import {
  CharacterAppearanceConfig,
  GameWorldConfig,
  PomodoroSession,
  StudentProfile,
  StudentScheduleFeedback,
  StudyLog,
  StudyProof,
  StudyTask,
  XpEconomyConfig,
} from '../../types';
import { SafeDeleteResult } from '../../services/supabasePersistence';
import { normalizeGameWorldConfig } from '../../config/leagueAndXpConfig';
import { CalismaKaydiView } from './CalismaKaydiView';
import { CalismaProgramimView } from './CalismaProgramimView';
import { GorevlerimView } from './GorevlerimView';
import { OdakOdasiView } from './OdakOdasiView';
import { ActiveTab } from '../Sidebar';

export type StudyFocusSubTab = 'logs' | 'proofs' | 'program' | 'tasks' | 'pomodoro';

interface StudentStudyFocusHubProps {
  activeSubTab: StudyFocusSubTab;
  onChangeSubTab: (sub: StudyFocusSubTab) => void;
  student: StudentProfile;
  tasks: StudyTask[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions: PomodoroSession[];
  xpEconomyConfig?: XpEconomyConfig;
  gameWorldConfig?: GameWorldConfig;
  schemaAvailable?: boolean;
  onAddStudyLog: (log: StudyLog) => Promise<{ ok: boolean; error?: string }> | void;
  onAddProof: (proof: StudyProof) => Promise<{ ok: boolean; error?: string }> | void;
  onDeleteStudyLog?: (logId: string) => Promise<SafeDeleteResult>;
  onDeleteProof?: (proofId: string) => Promise<SafeDeleteResult>;
  hasMoreStudyLogs?: boolean;
  loadingMoreStudyLogs?: boolean;
  onLoadMoreStudyLogs?: () => void;
  pendingCleanupsCount?: number;
  onRetryPendingCleanups?: () => Promise<void>;
  onToggleTask: (id: string) => void;
  onSubmitTaskProof: (taskId: string, proofUrl: string, note: string) => void;
  onSubmitScheduleFeedback?: (
    taskId: string,
    feedback: StudentScheduleFeedback,
    note?: string
  ) => { ok: boolean; requiresProof?: boolean; message?: string };
  onCompletePomodoro: (session: PomodoroSession) => void;
  onNavigate: (tab: ActiveTab) => void;
  appearance?: CharacterAppearanceConfig;
  onTalkToHero?: () => void;
  canUseAdvancedStats?: boolean;
}

export function StudentStudyFocusHub({
  activeSubTab,
  onChangeSubTab,
  student,
  tasks,
  studyLogs,
  proofs,
  pomodoroSessions,
  xpEconomyConfig,
  gameWorldConfig,
  schemaAvailable = false,
  onAddStudyLog,
  onAddProof,
  onDeleteStudyLog,
  onDeleteProof,
  hasMoreStudyLogs = false,
  loadingMoreStudyLogs = false,
  onLoadMoreStudyLogs,
  pendingCleanupsCount = 0,
  onRetryPendingCleanups,
  onToggleTask,
  onSubmitTaskProof,
  onSubmitScheduleFeedback,
  onCompletePomodoro,
  onNavigate,
  appearance,
  onTalkToHero,
  canUseAdvancedStats = true,
}: StudentStudyFocusHubProps) {
  const isLogsTab = activeSubTab === 'logs' || activeSubTab === 'proofs';
  const gw = normalizeGameWorldConfig(gameWorldConfig);

  const TABS: Array<{ id: StudyFocusSubTab; label: string; icon: React.ReactNode; active: boolean }> = [
    {
      id: 'logs',
      label: 'Çalışma Kayıtları & Kanıtlar',
      icon: <NotebookPen className="w-4 h-4" />,
      active: isLogsTab,
    },
    {
      id: 'program',
      label: 'Haftalık Program',
      icon: <Calendar className="w-4 h-4" />,
      active: activeSubTab === 'program',
    },
    {
      id: 'tasks',
      label: 'Görevlerim',
      icon: <ClipboardCheck className="w-4 h-4" />,
      active: activeSubTab === 'tasks',
    },
    {
      id: 'pomodoro',
      label: 'Odak Sayacı / Pomodoro',
      icon: <Timer className="w-4 h-4" />,
      active: activeSubTab === 'pomodoro',
    },
  ];

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <div className="bg-white student-dark:bg-[#131B2E] rounded-2xl border border-[#E5E7EB] student-dark:border-slate-700/60 p-1.5 flex items-center gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeSubTab(t.id)}
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
              t.active
                ? 'bg-[#111827] student-dark:bg-sky-500 text-white student-dark:text-slate-950'
                : 'text-[#6B7280] student-dark:text-slate-400 hover:bg-[#F3F4F6] student-dark:hover:bg-[#1D2742] hover:text-[#111827] student-dark:hover:text-white'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {isLogsTab && (
        <CalismaKaydiView
          student={student}
          studyLogs={studyLogs}
          proofs={proofs}
          xpEconomyConfig={xpEconomyConfig}
          schemaAvailable={schemaAvailable}
          initialSection={activeSubTab === 'proofs' ? 'proofs' : 'logs'}
          onAddStudyLog={onAddStudyLog}
          onAddProof={onAddProof}
          onDeleteStudyLog={onDeleteStudyLog}
          onDeleteProof={onDeleteProof}
          hasMoreStudyLogs={hasMoreStudyLogs}
          loadingMoreStudyLogs={loadingMoreStudyLogs}
          onLoadMoreStudyLogs={onLoadMoreStudyLogs}
          pendingCleanupsCount={pendingCleanupsCount}
          onRetryPendingCleanups={onRetryPendingCleanups}
        />
      )}

      {activeSubTab === 'program' && (
        <CalismaProgramimView
          student={student}
          tasks={tasks}
          studyLogs={studyLogs}
          onToggleTask={onToggleTask}
          onSubmitScheduleFeedback={onSubmitScheduleFeedback}
          onNavigate={onNavigate}
        />
      )}

      {activeSubTab === 'tasks' && (
        <GorevlerimView
          student={student}
          tasks={tasks}
          globalQuests={gw.globalQuests}
          onToggleTask={onToggleTask}
          onSubmitTaskProof={onSubmitTaskProof}
          onNavigate={onNavigate}
        />
      )}

      {activeSubTab === 'pomodoro' && (
        <OdakOdasiView
          student={student}
          sessions={pomodoroSessions}
          pomodoroConfig={gw.pomodoro}
          xpEconomyConfig={xpEconomyConfig}
          gameWorldConfig={gw}
          appearance={appearance}
          animationIntensity={gw.themeAndMotion.animationIntensity}
          canUseAdvancedStats={canUseAdvancedStats}
          onCompleteSession={onCompletePomodoro}
          onTransferToStudyLog={onAddStudyLog}
          onTalkToHero={onTalkToHero}
        />
      )}
    </div>
  );
}
