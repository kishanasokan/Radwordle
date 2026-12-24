'use client';

import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { getFeaturedStatistics } from '@/lib/featuredStorage';
import { getArchiveStatistics, getStatistics } from '@/lib/localStorage';
import { combineProgress } from '@/lib/sync/combine';
import { toFacts, type SavedProgress } from '@/lib/sync/saved';
import ProgressSide from './ProgressSide';
import { Choice, Choices } from './Step';
import { formatDay } from './words';

interface ChooseProgressProps {
  saved: SavedProgress;
  /** The Google account that opened it, such as 'k•••@gmail.com'. Not for a code. */
  hint?: string;
  isBusy: boolean;
  problem: string | null;
  onChoose: (onlySaved: boolean) => void;
  /** For deleted progress that isn't wanted back. A code can't have that: a new one is made instead. */
  onStartOver?: () => void;
  onBack: () => void;
}

/** Shared computers often hold someone else's games, so nothing is combined before the player has seen both sides. */
export default function ChooseProgress({ saved, hint, isBusy, problem, onChoose, onStartOver, onBack }: ChooseProgressProps) {
  return (
    <>
      {saved.deletedAt !== null ? (
        <Panel className="px-4 py-3 text-center text-[15px] leading-[1.5]">
          You deleted this progress on {formatDay(saved.deletedAt)}. Connecting brings it back.
        </Panel>
      ) : (
        hint && <p className="-mt-2.5 text-center text-[16px] leading-[1.5] text-muted break-words">You’re signed in as {hint}.</p>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <ProgressSide title="This device" daily={getStatistics()} archive={getArchiveStatistics()} featured={getFeaturedStatistics()} />
        <ProgressSide title="Your saved progress" {...combineProgress(toFacts(saved))} />
      </div>

      <Choices problem={isBusy ? 'Connecting…' : problem}>
        <Choice variant="amber" isBusy={isBusy} action="Combine them" onClick={() => onChoose(false)}>
          All games count. A day you played on both counts once, with the better result.
        </Choice>
        <Choice isBusy={isBusy} action="Use only my saved progress" onClick={() => onChoose(true)}>
          For a shared computer. The games that are on this device now stay out of it.
        </Choice>
        {onStartOver && (
          <Choice isBusy={isBusy} action="Leave it deleted and start new" onClick={onStartOver}>
            Saves only what this device has. Google can’t bring back what you deleted after that.
          </Choice>
        )}
      </Choices>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Back
      </Button>
    </>
  );
}
