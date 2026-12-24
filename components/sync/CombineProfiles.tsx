'use client';

import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { combineProgress } from '@/lib/sync/combine';
import { toFacts, type SavedProgress } from '@/lib/sync/saved';
import ProgressSide from './ProgressSide';
import { Choice, Choices } from './Step';
import { formatDay } from './words';

interface CombineProfilesProps {
  /** What this device's saved progress is now. */
  own: SavedProgress;
  /** What is saved with the Google account that the player wants to add. */
  other: SavedProgress;
  hint: string;
  isBusy: boolean;
  problem: string | null;
  onCombine: () => void;
  /** Only when the other one was deleted. */
  onStartOver: () => void;
  onBack: () => void;
}

/** The Google account already has saved progress of its own: two become one, or both stay as they are. */
export default function CombineProfiles({ own, other, hint, isBusy, problem, onCombine, onStartOver, onBack }: CombineProfilesProps) {
  const isDeleted = other.deletedAt !== null;
  return (
    <>
      <Panel className="px-4 py-3 text-center text-[15px] leading-[1.5] break-words">
        {isDeleted ? `You deleted what was saved with ${hint} on ${formatDay(other.deletedAt!)}.` : `${hint} already has its own saved progress.`}
      </Panel>
      <div className="grid sm:grid-cols-2 gap-3">
        <ProgressSide title="Your progress here" {...combineProgress(toFacts(own))} />
        <ProgressSide title="Saved with Google" {...combineProgress(toFacts(other))} />
      </div>
      <Choices problem={isBusy ? 'Saving…' : problem}>
        <Choice variant="amber" isBusy={isBusy} action={isDeleted ? 'Bring it back and combine' : 'Combine them'} onClick={onCombine}>
          All games count, and you keep the better streak. All your devices then show the same. This can’t be undone.
        </Choice>
        {isDeleted && (
          <Choice isBusy={isBusy} action="Leave it deleted and add Google" onClick={onStartOver}>
            Your progress stays as it is. Google can’t bring back what you deleted after that.
          </Choice>
        )}
      </Choices>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        {isDeleted ? 'Cancel' : 'Keep them apart'}
      </Button>
    </>
  );
}
