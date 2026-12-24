'use client';

import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { getFeaturedStatistics } from '@/lib/featuredStorage';
import { getArchiveStatistics, getStatistics } from '@/lib/localStorage';
import ProgressSide from './ProgressSide';
import { Choice, Choices } from './Step';

interface SaveWithGoogleProps {
  hint: string;
  isBusy: boolean;
  problem: string | null;
  onSave: () => void;
  onOtherAccount: () => void;
  onBack: () => void;
}

/** Nothing is saved with this Google account yet. The player may have picked another one than last time, so this asks first. */
export default function SaveWithGoogle({ hint, isBusy, problem, onSave, onOtherAccount, onBack }: SaveWithGoogleProps) {
  return (
    <>
      <Panel className="px-4 py-3 text-center text-[15px] leading-[1.5] break-words">
        You’re signed in as {hint}. Nothing is saved with this account yet.
      </Panel>
      <ProgressSide title="This device" daily={getStatistics()} archive={getArchiveStatistics()} featured={getFeaturedStatistics()} />
      <Choices problem={isBusy ? 'One moment…' : problem}>
        <Choice variant="amber" isBusy={isBusy} action="Save this progress" onClick={onSave}>
          Not your games? Then go back, and start on the device you play on.
        </Choice>
      </Choices>
      <div className="flex flex-col gap-3">
        <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onOtherAccount}>
          Use another Google account
        </Button>
        <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
          Back
        </Button>
      </div>
    </>
  );
}
