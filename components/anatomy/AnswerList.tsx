import { Check, X } from 'lucide-react';
import { structureOf, type Library } from '@/lib/anatomy/library';
import type { Answered } from '@/lib/anatomy/session';
import styles from './anatomy.module.css';

const ROWS = 10;

/** The last ten answers, the newest on top. Beside the game on wide screens. */
export default function AnswerList({ library, log }: { library: Library; log: Answered[] }) {
  const newest = log.slice(-ROWS).reverse();
  return (
    <ol className={styles.rows}>
      {newest.map((answered, i) => (
        <li key={log.length - i} data-state={answered.result} className={`${styles.row} ${i === 0 ? styles.drop : ''}`}>
          <span>{structureOf(library, answered.mark).name}</span>
          {answered.result === 'wrong' ? <X size={20} strokeWidth={3} aria-label="wrong" /> : <Check size={20} strokeWidth={3} aria-label="right" />}
        </li>
      ))}
      {Array.from({ length: ROWS - newest.length }, (_, i) => (
        <li key={-i} aria-hidden="true" className={styles.row} />
      ))}
    </ol>
  );
}
