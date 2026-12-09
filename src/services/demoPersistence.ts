import {
  BranchTeacherEvaluation,
  CharacterAppearanceConfig,
  CoachMessage,
  CoachProfile,
  CoachStudentEvaluation,
  DailyQuestion,
  DailyQuestionSubmission,
  ExamResult,
  ParentMeeting,
  PomodoroSession,
  RewardClaim,
  RewardItem,
  StudentProfile,
  StudentSelfEvaluation,
  StudyLog,
  StudyProof,
  StudyTask,
  UserRole,
  XpManagementLog,
  XpTransaction,
} from '../types';

export const DEMO_STORAGE_KEY = 'mahfaza_demo_state_v2';

export interface PersistedDemoWorkspace {
  active: boolean;
  role: UserRole;
  user: any;
  student: StudentProfile;
  coachProfile: CoachProfile;
  spendableXp: number;
  leagueXp: number;
  tasks: StudyTask[];
  exams: ExamResult[];
  studyLogs: StudyLog[];
  proofs: StudyProof[];
  pomodoroSessions: PomodoroSession[];
  rewards: RewardItem[];
  claims: RewardClaim[];
  branchEvaluations: BranchTeacherEvaluation[];
  parentMeetings: ParentMeeting[];
  coachEvaluation: CoachStudentEvaluation | null;
  studentSelfEvaluation: StudentSelfEvaluation | null;
  xpTransactions: XpTransaction[];
  dailyQuestions: DailyQuestion[];
  questionSubmissions: DailyQuestionSubmission[];
  xpLogs: XpManagementLog[];
  messages: CoachMessage[];
  characterAppearance?: CharacterAppearanceConfig;
  updatedAt: string;
}

export function loadDemoWorkspace(): PersistedDemoWorkspace | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedDemoWorkspace;
    if (!parsed || !parsed.active || !parsed.user?.isDemo) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDemoWorkspace(data: PersistedDemoWorkspace): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!data.active || !data.user?.isDemo) return;
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage quota or private mode; fail safely without crashing demo session
  }
}

export function clearDemoWorkspace(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
