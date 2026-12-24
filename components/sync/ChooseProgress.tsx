'use client';

import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import { getFeaturedStatistics } from '@/lib/featuredStorage';
import { getArchiveStatistics, getStatistics } from '@/lib/localStorage';
import { combineProgress, type CombinedProgress } from '@/lib/sync/combine';
import { toFacts, type SavedProgress } from '@/lib/sync/saved';
import { Problem } from './Step';
import { formatDay } from './words';

const count = (number: number, one: string) => (number > 0 ? [`${number} ${one}${number === 1 ? '' : 's'}`] : []);

/** What one of the two brings. The archive and the Featured Case are named too, so that neither is left out unnoticed. */
function Side({ title, daily, archive, featured }: { title: string } & CombinedProgress) {
  const others = [...count(archive.gamesPlayed, 'archive game'), ...count(featured.played, 'Featured Case')];
  return (
    <Panel card className="flex flex-col gap-3.5 px-3 py-5">
      <h2 className="text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">{title}</h2>
      <StatRow
        stats={[
          { label: 'Played', value: daily.gamesPlayed },
          { label: 'Streak', value: daily.currentStreak },
        ]}
      />
      {others.length > 0 && <p className="text-center text-[14px] leading-[1.4] text-muted">Also {others.join(' and ')}</p>}
    </Panel>
  );
}

interface ChooseProgressProps {
  saved: SavedProgress;
  isBusy: boolean;
  problem: string | null;
  onChoose: (onlySaved: boolean) => void;
  onBack: () => void;
}

/** Shared computers often hold someone else's games, so nothing is combined before the player has seen both sides. */
export default function ChooseProgress({ saved, isBusy, problem, onChoose, onBack }: ChooseProgressProps) {
  return (
    <>
      {saved.deletedAt !== null && (
        <Panel className="px-4 py-3 text-center text-[15px] leading-[1.5]">
          You deleted this progress on {formatDay(saved.deletedAt)}. Connecting brings it back.
        </Panel>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <Side title="This device" daily={getStatistics()} archive={getArchiveStatistics()} featured={getFeaturedStatistics()} />
        <Side title="Your saved progress" {...combineProgress(toFacts(saved))} />
      </div>

      <div className="flex flex-col gap-2">
        <Button size="lg" aria-disabled={isBusy} aria-describedby="combine-help" onClick={() => onChoose(false)}>
          Combine them
        </Button>
        <p id="combine-help" className="text-center text-[14px] leading-[1.5] text-muted">
          All games count. A day you played on both counts once, with the better result.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Button size="lg" variant="quiet" aria-disabled={isBusy} aria-describedby="only-saved-help" onClick={() => onChoose(true)}>
          Use only my saved progress
        </Button>
        <p id="only-saved-help" className="text-center text-[14px] leading-[1.5] text-muted">
          For a shared computer. The games that are on this device now stay out of it.
        </p>
        <Problem>{isBusy ? 'Connecting…' : problem}</Problem>
      </div>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Back
      </Button>
    </>
  );
}
