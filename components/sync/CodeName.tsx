'use client';

import { Fragment, useState, type ReactNode } from 'react';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import { MAX_CODE_NAME_LENGTH, readCodeName } from '@/lib/sync/codeName';
import { Problem } from './Step';
import { FAILURES } from './words';

/** A code with only the part that isn't secret: KISHAN-····-····-···· */
export function HiddenCode({ name }: { name: string }) {
  return (
    <p className="font-baloo-2 font-extrabold text-[20px] sm:text-[23px] leading-[1.25] break-words">
      {name}
      <span aria-hidden="true" className="inline-block whitespace-nowrap">
        {[1, 2, 3].map((group) => (
          <Fragment key={group}>
            <span className="mx-1">-</span>
            <span className="tracking-[1px] text-dim">••••</span>
          </Fragment>
        ))}
      </span>
      <span className="sr-only"> and 12 hidden characters</span>
    </p>
  );
}

interface CodeNameProps {
  /** The name it has now, when it is being changed. */
  current?: string;
  action: string;
  busyAction: string;
  isBusy: boolean;
  problem: string | null;
  onSubmit: (name: string) => void;
  onBack: () => void;
  children: ReactNode;
}

/** The field for the part of a code that the player chooses, with the code as it will look. */
export default function CodeName({ current = '', action, busyAction, isBusy, problem, onSubmit, onBack, children }: CodeNameProps) {
  const [typed, setTyped] = useState(current);
  const [isWrong, setIsWrong] = useState(false);
  // A space is what people type between two words
  const wanted = typed.trim().replace(/\s+/g, '-');
  const name = readCodeName(wanted);

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        setIsWrong(!name);
        if (name) onSubmit(name);
      }}
    >
      <Panel card className="flex flex-col gap-3 p-5">
        <label htmlFor="code-name" className="font-baloo-2 font-bold text-[18px] leading-tight">
          First part of your code
        </label>
        <input
          id="code-name"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setIsWrong(false);
          }}
          maxLength={MAX_CODE_NAME_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby="code-name-help"
          aria-invalid={isWrong}
          className="w-full h-12 px-4 rounded-xl border-2 border-line bg-panel text-[16px] uppercase"
        />
        <p id="code-name-help" className="text-[14px] leading-[1.5] text-muted">
          {children}
        </p>
        <div className="pt-3 border-t-2 border-line text-center">
          <p className="mb-1 text-[13px] text-muted">Your code will look like this</p>
          <HiddenCode name={wanted.toUpperCase() || 'NAME'} />
        </div>
      </Panel>
      <div>
        <Button type="submit" size="lg" aria-disabled={isBusy} className="w-full">
          {isBusy ? busyAction : action}
        </Button>
        <Problem>{isWrong ? FAILURES['wrong-name'] : problem}</Problem>
      </div>
      <Button size="lg" variant="quiet" aria-disabled={isBusy} onClick={onBack}>
        Back
      </Button>
    </form>
  );
}
