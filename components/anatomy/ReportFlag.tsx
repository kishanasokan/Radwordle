import { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { sendReport, type Reason } from '@/lib/anatomy/feedback';
import type { Library } from '@/lib/anatomy/library';
import type { AnatomyMark } from '@/types/anatomy';
import styles from './anatomy.module.css';

const REASONS: [Reason, string][] = [
  ['highlight', 'The arrow or highlight is wrong'],
  ['name', 'The name is wrong'],
  ['answer', 'My answer should count'],
  ['other', 'Something else'],
];

interface ReportFlagProps {
  library: Library;
  mark: AnatomyMark;
  /** What the player typed, when it didn't count. */
  answer: string;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
}

/** A small flag on the scan, to say that something is wrong with this question (ANATOMY_PLAN.md §7). */
export default function ReportFlag({ library, mark, answer, isOpen, onOpen }: ReportFlagProps) {
  const [state, setState] = useState<'asking' | 'sending' | 'sent' | 'failed'>('asking');
  const send = async (reason: Reason) => {
    setState('sending');
    const isSent = await sendReport({ mark: mark.id, reason, library: library.version ?? '000000000000', ...(reason === 'answer' && { answer }) });
    setState(isSent ? 'sent' : 'failed');
  };
  const close = () => {
    onOpen(false);
    if (state === 'failed') setState('asking');
  };

  if (!isOpen) {
    return (
      <button type="button" aria-label="Report this question" onClick={() => onOpen(true)} className={styles.flag}>
        <Flag size={20} aria-hidden="true" />
      </button>
    );
  }
  return (
    <div role="group" aria-label="Report this question" className={styles.report} onKeyDown={(event) => event.key === 'Escape' && close()}>
      <div className={styles.reportHead}>
        <h2 className={styles.title} role={state === 'sent' || state === 'failed' ? 'status' : undefined}>
          {state === 'sent' ? 'Thanks! We’ll look at it.' : state === 'failed' ? 'It didn’t send. Try again later.' : 'What’s wrong?'}
        </h2>
        <button type="button" aria-label="Close" onClick={close}>
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      {(state === 'asking' || state === 'sending') &&
        REASONS.filter(([reason]) => reason !== 'answer' || answer).map(([reason, label]) => (
          <button key={reason} type="button" disabled={state === 'sending'} onClick={() => send(reason)}>
            {label}
          </button>
        ))}
    </div>
  );
}
