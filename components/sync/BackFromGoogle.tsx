'use client';

import { useEffect, useEffectEvent } from 'react';
import Button from '@/components/ui/Button';
import { Problem } from './Step';

interface BackFromGoogleProps {
  isBusy: boolean;
  problem: string | null;
  /** Finds out what is saved with the account, and goes on from there. */
  onLookUp: () => void;
  onBack: () => void;
}

/** The player has signed in, and the page asks the server what is saved with that account. */
export default function BackFromGoogle({ isBusy, problem, onLookUp, onBack }: BackFromGoogleProps) {
  const lookUp = useEffectEvent(onLookUp);
  useEffect(() => lookUp(), []);

  return (
    <>
      <div>
        <p role="status" className="text-center text-[16px] leading-[1.5] text-muted">
          {!problem && 'Looking for your saved progress…'}
        </p>
        <Problem>{problem}</Problem>
      </div>
      {problem && (
        <Button size="lg" onClick={onLookUp}>
          Try again
        </Button>
      )}
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Back
      </Button>
    </>
  );
}
