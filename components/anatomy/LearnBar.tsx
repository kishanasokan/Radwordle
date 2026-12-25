import { Check, X } from 'lucide-react';
import { scoreOf, type Session } from '@/lib/anatomy/session';
import SoundToggle from './SoundToggle';
import styles from './anatomy.module.css';

const SQUARES = 14;
const PHONE_SQUARES = 8;

/** Learn's scoreboard: a square for each answer, green, red, or yellow when it was close first. Phones show the last eight. */
export default function LearnBar({ session, onEnd }: { session: Session; onEnd: () => void }) {
  const { log, isAnswered, closeGuesses } = session;
  const results: string[] = log.map(({ result }) => result);
  // Yellow already while the player is trying again
  if (!isAnswered && closeGuesses > 0) results.push('close');
  const shown = results.slice(-SQUARES);
  const phoneStart = Math.max(0, shown.length - PHONE_SQUARES);
  const right = scoreOf(session);
  const isRight = log.at(-1)?.result !== 'wrong';

  return (
    <header className={styles.bar}>
      <div className={styles.learnBar}>
        <span key={`right ${right}`} className={`${styles.count} ${right > 0 ? styles.pop : ''}`} style={{ background: '#407763' }}>
          <Check size={24} strokeWidth={3.4} aria-hidden="true" />
          <b>{right}</b>
          <span className="sr-only">right</span>
        </span>
        <div className={styles.track} aria-hidden="true">
          {Array.from({ length: SQUARES }, (_, i) => (
            <span
              key={i}
              data-wide={i < phoneStart || i >= phoneStart + PHONE_SQUARES || undefined}
              className={`${styles[shown[i]] ?? ''} ${isAnswered && i === shown.length - 1 ? styles.pop : ''}`}
            />
          ))}
        </div>
        <span key={`wrong ${log.length - right}`} className={`${styles.count} ${isAnswered && !isRight ? styles.pop : ''}`} style={{ background: '#7d2f35' }}>
          <X size={24} strokeWidth={3.4} aria-hidden="true" />
          <b>{log.length - right}</b>
          <span className="sr-only">wrong</span>
        </span>
        <button type="button" className={`${styles.button} ${styles.white}`} onClick={onEnd}>
          <span>
            End<span className={styles.wideOnly}> session</span>
          </span>
        </button>
        <span className={styles.wideOnly}>
          <SoundToggle />
        </span>
      </div>
    </header>
  );
}
