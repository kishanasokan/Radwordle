'use client';

import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { getFeaturedStatistics } from '@/lib/featuredStorage';
import { getArchiveStatistics, getStatistics } from '@/lib/localStorage';
import ProgressSide from './ProgressSide';
import { Choice, Choices } from './Step';

interface SaveWithGoogleProps {
  /** The Google account, such as 'k•••@gmail.com'. */
  hint: string;
  isBusy: boolean;
  problem: string | null;
  onSave: () => void;
  onOtherAccount: () => void;
  onBack: () => void;
}

/** Nothing is saved with this account yet. The player may have picked another one than on their other device, so this asks first. */
export default function SaveWithGoogle({ hint, isBusy, problem, onSave, onOtherAccount, onBack }: SaveWithGoogleProps) {
  return (
    <>
      <Panel className="px-4 py-3 text-center text-[15px] leading-[1.5] break-words text-balance">
        You’re signed in as {hint}. Nothing is saved with this account yet.
      </Panel>
      <ProgressSide title="This device" daily={getStatistics()} archive={getArchiveStatistics()} featured={getFeaturedStatistics()} />
      <Choices problem={isBusy ? 'One moment…' : problem}>
        <Choice variant="amber" isBusy={isBusy} action="Save this progress" onClick={onSave}>
          Not your games? Then go back, and start on the device you play on.
        </Choice>
        <Choice isBusy={isBusy} action="Use another Google account" onClick={onOtherAccount}>
          If you already synced another device, pick the account you used there.
        </Choice>
      </Choices>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Back
      </Button>
    </>
  );
}
