import { Check, X } from 'lucide-react';
import type { Library } from '@/lib/anatomy/library';
import styles from './anatomy.module.css';

interface ChoicesProps {
  library: Library;
  /** Structure ids. */
  choices: string[];
  answer: string;
  /** The one the player took. Null while the question is open. */
  picked: string | null;
  onPick: (structure: string) => void;
}

/** Blitz's four choices, also on the keys 1 to 4. */
export default function Choices({ library, choices, answer, picked, onPick }: ChoicesProps) {
  return (
    <div className={styles.choices}>
      {choices.map((id, i) => {
        const state = picked === null ? undefined : id === answer ? 'right' : id === picked ? 'wrong' : undefined;
        return (
          <button
            key={id}
            type="button"
            data-state={state}
            aria-disabled={picked !== null}
            onClick={() => onPick(id)}
            className={`${styles.choice} ${id !== picked ? '' : state === 'right' ? styles.pop : styles.nudge}`}
          >
            <span className={styles.key} aria-hidden="true">
              {i + 1}
            </span>
            <span>{library.structures.get(id)!.name}</span>
            {state === 'right' && <Check size={22} strokeWidth={3} aria-label="right" />}
            {state === 'wrong' && <X size={22} strokeWidth={3} aria-label="wrong" />}
          </button>
        );
      })}
    </div>
  );
}
