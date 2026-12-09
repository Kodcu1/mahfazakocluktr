import { Radio, MessageSquare } from 'lucide-react';
import {
  CoachMessage,
  CoachProfile,
  ExamResult,
  FrekansNotification,
  StudentProfile,
  StudyLog,
  UserRole,
} from '../../types';
import { FrekansCoView } from './FrekansCoView';
import { KocMesajlasmaView } from './KocMesajlasmaView';
import { PersistResult, SafeDeleteResult } from '../../services/supabasePersistence';

export type FrekansCoachSubTab = 'frekans' | 'messages';

interface FrekansCoachHubProps {
  activeSubTab: FrekansCoachSubTab;
  onChangeSubTab: (sub: FrekansCoachSubTab) => void;
  activeRole: UserRole;
  student: StudentProfile;
  coachProfile: CoachProfile;
  coachStudents?: Partial<StudentProfile>[];
  selectedThreadId?: string | null;
  onSelectStudent?: (studentId: string) => void;
  threadSummaries?: Record<string, { unreadCount: number; lastMessage?: CoachMessage }>;
  currentUserId?: string;
  isDemoSession?: boolean;
  studyLogs?: StudyLog[];
  exams?: ExamResult[];
  messages: CoachMessage[];
  loadingMessages?: boolean;
  unreadMessageCount?: number;
  hasFrekansTable?: boolean;
  hasMessagesTable?: boolean;
  messageSyncError?: string | null;
  onUpdateStudent: (updated: Partial<StudentProfile>) => void;
  onUpdateCoachProfile?: (updated: Partial<CoachProfile>) => void;
  onEmitFrekansNotification?: (notification: FrekansNotification) => void;
  onSendMessage: (text: string) => Promise<PersistResult> | void;
  onMarkMessagesRead?: (threadStudentId?: string) => void;
  onDeleteMessage?: (messageId: string) => Promise<SafeDeleteResult>;
  onClearMessages?: () => Promise<SafeDeleteResult>;
  onRetryMessageSync?: () => void;
}

export function FrekansCoachHub({
  activeSubTab,
  onChangeSubTab,
  activeRole,
  student,
  coachProfile,
  coachStudents = [],
  selectedThreadId,
  onSelectStudent,
  threadSummaries,
  currentUserId,
  isDemoSession = false,
  studyLogs = [],
  exams = [],
  messages,
  loadingMessages = false,
  unreadMessageCount = 0,
  hasFrekansTable = false,
  hasMessagesTable = false,
  messageSyncError = null,
  onUpdateStudent,
  onUpdateCoachProfile,
  onEmitFrekansNotification,
  onSendMessage,
  onMarkMessagesRead,
  onDeleteMessage,
  onClearMessages,
  onRetryMessageSync,
}: FrekansCoachHubProps) {
  const firstTab = activeRole === 'coach' ? 'messages' : 'frekans';
  const secondTab = activeRole === 'coach' ? 'frekans' : 'messages';

  const totalUnreadMessages = unreadMessageCount;

  const resolvedCoachUsername =
    coachProfile.username ||
    (isDemoSession
      ? 'ahmetkoc_coach'
      : (coachProfile.email?.split('@')[0] || coachProfile.full_name || 'koc')
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '') || 'koc');

  const renderTabButton = (tabId: FrekansCoachSubTab) => {
    const isFrekans = tabId === 'frekans';
    const isActive = activeSubTab === tabId;
    return (
      <button
        key={tabId}
        type="button"
        onClick={() => onChangeSubTab(tabId)}
        className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
          isActive
            ? 'bg-[#111827] text-white'
            : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
        }`}
      >
        {isFrekans ? <Radio className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
        <span>
          {isFrekans
            ? 'Frekans Sosyal Akış'
            : activeRole === 'coach'
            ? 'Öğrenci Mesajları'
            : 'Koçumla Mesajlaşma'}
        </span>
        {!isFrekans && totalUnreadMessages > 0 && (
          <span className="px-1.5 py-0.5 rounded-md bg-[#0F766E] text-white text-[10px] font-bold tabular-nums">
            {totalUnreadMessages}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-1.5 flex items-center gap-1 overflow-x-auto">
        {renderTabButton(firstTab)}
        {renderTabButton(secondTab)}
      </div>

      {activeSubTab === 'frekans' ? (
        <FrekansCoView
          student={
            activeRole === 'coach'
              ? {
                  ...student,
                  id: coachProfile.id,
                  full_name: coachProfile.full_name,
                  username: resolvedCoachUsername,
                  bio: coachProfile.bio,
                  email: coachProfile.email,
                  avatar_url: coachProfile.avatar_url,
                  verified: true,
                }
              : student
          }
          activeRole={activeRole}
          isDemoSession={isDemoSession}
          studyLogs={studyLogs}
          exams={exams}
          schemaAvailable={hasFrekansTable}
          onUpdateStudent={
            activeRole === 'coach'
              ? (patch) => {
                  onUpdateCoachProfile?.({
                    ...(patch.full_name !== undefined ? { full_name: patch.full_name } : {}),
                    ...(patch.username !== undefined ? { username: patch.username } : {}),
                    ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
                    ...(patch.avatar_url !== undefined ? { avatar_url: patch.avatar_url } : {}),
                  });
                }
              : onUpdateStudent
          }
          onUpdateVisibility={(allow) =>
            onUpdateStudent({
              visibility: { ...student.visibility, show_activity_on_frekans: allow },
            })
          }
          onEmitNotification={onEmitFrekansNotification}
        />
      ) : (
        <KocMesajlasmaView
          student={student}
          coachProfile={coachProfile}
          coachStudents={coachStudents}
          selectedThreadId={selectedThreadId}
          onSelectStudent={onSelectStudent}
          threadSummaries={threadSummaries}
          currentUserId={currentUserId}
          isDemoSession={isDemoSession}
          activeRole={activeRole}
          messages={messages}
          loadingMessages={loadingMessages}
          schemaAvailable={hasMessagesTable}
          syncError={messageSyncError}
          onSendMessage={onSendMessage}
          onMarkMessagesRead={onMarkMessagesRead}
          onDeleteMessage={onDeleteMessage}
          onClearMessages={onClearMessages}
          onRetrySync={onRetryMessageSync}
        />
      )}
    </div>
  );
}
