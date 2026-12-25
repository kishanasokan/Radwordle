'use client';

import type { ReactNode } from 'react';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { Problem } from './Step';

interface ConfirmProps {
  action: string;
  busyAction: string;
  /** For what can't simply be done again. */
  isRed?: boolean;
  isBusy: boolean;
  problem: string | null;
  onConfirm: () => void;
  onBack: () => void;
  /** What will happen. */
  children: ReactNode;
}

/** Says what a button on the page will do, before it does it. */
export default function Confirm({ action, busyAction, isRed, isBusy, problem, onConfirm, onBack, children }: ConfirmProps) {
  return (
    <>
      <Panel card className="flex flex-col gap-3 p-5 text-[16px] leading-[1.55] text-white/90">
        {children}
      </Panel>
      <div>
        <Button size="lg" variant={isRed ? 'red' : 'amber'} className="w-full" aria-disabled={isBusy} onClick={onConfirm}>
          {isBusy ? busyAction : action}
        </Button>
        <Problem>{problem}</Problem>
      </div>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Cancel
      </Button>
    </>
  );
}
