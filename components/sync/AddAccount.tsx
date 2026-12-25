'use client';

import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import GoogleButton from './GoogleButton';
import { Problem } from './Step';

interface AddAccountProps {
  isBusy: boolean;
  problem: string | null;
  onGoogle: () => void;
  onBack: () => void;
}

/** Google is the only way back to saved progress, so an account that may be closed one day needs a second one beside it. */
export default function AddAccount({ isBusy, problem, onGoogle, onBack }: AddAccountProps) {
  return (
    <>
      <Panel card className="flex flex-col gap-3 p-5 text-[16px] leading-[1.55] text-white/90">
        <p>Then both accounts open this progress. That helps if you ever lose one, such as a school or work account.</p>
        <p>If the other account has saved progress of its own, you can combine both.</p>
      </Panel>
      <div>
        <GoogleButton className="w-full" isBusy={isBusy} onClick={onGoogle} />
        <Problem>{problem}</Problem>
      </div>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Back
      </Button>
    </>
  );
}
