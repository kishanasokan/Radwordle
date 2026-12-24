'use client';

import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react';
import Button from '@/components/ui/Button';

interface StepProps {
  title: string;
  /** What the step before this one did, such as "This device is connected". */
  notice?: string;
  /** False for the page as it opens. After that, each new step takes the focus to its title. */
  takesFocus: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

/** One step of the Save progress page: its title, and what it asks or shows. */
export default function Step({ title, notice, takesFocus, icon, children }: StepProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!takesFocus) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [takesFocus]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2.5 text-center">
        {icon && (
          <span className="flex items-center justify-center size-[62px] mb-0.5 rounded-2xl border-2 border-line bg-panel text-amber" aria-hidden="true">
            {icon}
          </span>
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          aria-describedby={notice ? 'sync-notice' : undefined}
          className="font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05] text-balance focus:outline-none"
        >
          {title}
        </h1>
        {notice && (
          <p id="sync-notice" className="px-4 py-2 rounded-xl border-2 border-line bg-panel text-[15px] leading-[1.45]">
            {notice}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

interface ChoiceProps {
  action: string;
  variant?: ComponentProps<typeof Button>['variant'];
  isBusy: boolean;
  onClick: () => void;
  children: ReactNode;
}

/** One of the answers to a question, with what it does under it. */
export function Choice({ action, variant = 'quiet', isBusy, onClick, children }: ChoiceProps) {
  const help = useId();
  return (
    <div className="flex flex-col gap-2">
      <Button size="lg" variant={variant} aria-disabled={isBusy} aria-describedby={help} onClick={onClick}>
        {action}
      </Button>
      <p id={help} className="text-center text-[14px] leading-[1.5] text-muted text-balance">
        {children}
      </p>
    </div>
  );
}

/** All the answers to a question, and what became of the one that was chosen. */
export function Choices({ problem, children }: { problem: string | null; children: ReactNode }) {
  return (
    <div>
      <div className="flex flex-col gap-5">{children}</div>
      <Problem>{problem}</Problem>
    </div>
  );
}

/** What went wrong, right under the button that was used. It is always there, so that screen readers hear a new text. */
export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-2.5 empty:mt-0 text-center text-[15px] leading-[1.45] text-[#ffb4ab]">
      {children}
    </p>
  );
}
