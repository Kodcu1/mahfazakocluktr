import { Trophy, ShoppingBag } from 'lucide-react';
import { RewardClaim, RewardItem, StudentProfile } from '../../types';
import { LiglerSiralamaView } from './LiglerSiralamaView';
import { OdulMagazasiView } from './OdulMagazasiView';

export type LeagueRewardsSubTab = 'league' | 'rewards' | 'claims';

interface StudentLeagueRewardsHubProps {
  activeSubTab: LeagueRewardsSubTab;
  onChangeSubTab: (sub: LeagueRewardsSubTab) => void;
  student: StudentProfile;
  rewards: RewardItem[];
  claims: RewardClaim[];
  schemaAvailable?: boolean;
  onRequestReward: (reward: RewardItem) => { ok: boolean; message: string };
  onCancelClaim: (claimId: string) => void;
}

export function StudentLeagueRewardsHub({
  activeSubTab,
  onChangeSubTab,
  student,
  rewards,
  claims,
  schemaAvailable = false,
  onRequestReward,
  onCancelClaim,
}: StudentLeagueRewardsHubProps) {
  const isRewardsActive = activeSubTab === 'rewards' || activeSubTab === 'claims';

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-1.5 flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => onChangeSubTab('league')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
            activeSubTab === 'league'
              ? 'bg-[#111827] text-white'
              : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
          }`}
        >
          <Trophy className="w-4 h-4" />
          Lig Sıralaması
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('rewards')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition ${
            isRewardsActive
              ? 'bg-[#111827] text-white'
              : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          Ödül Mağazası & Taleplerim
        </button>
      </div>

      {activeSubTab === 'league' ? (
        <LiglerSiralamaView student={student} />
      ) : (
        <OdulMagazasiView
          student={student}
          rewards={rewards}
          claims={claims}
          schemaAvailable={schemaAvailable}
          initialViewMode={activeSubTab === 'claims' ? 'my-claims' : 'catalog'}
          onRequestReward={onRequestReward}
          onCancelClaim={onCancelClaim}
        />
      )}
    </div>
  );
}
