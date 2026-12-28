import { Flame, X } from 'lucide-react';
import { scoreOf, type Session } from '@/lib/anatomy/session';
import SoundToggle from './SoundToggle';
import styles from './anatomy.module.css';

const SEGMENTS = 10;

/** Streak's scoreboard: the flame and the run, the way to the next ten, and the best. */
export default function StreakBar({ session, best, onStop }: { session: Session; best: number; onStop: () => void }) {
  const score = scoreOf(session);
  const isRight = session.log.at(-1)?.result !== 'wrong';
  // A full row stays until the next question
  const on = session.isAnswered && isRight && score % SEGMENTS === 0 ? SEGMENTS : score % SEGMENTS;
  return (
    <header className={styles.bar}>
      <div className={styles.soloBar}>
        <button type="button" className={styles.plain} onClick={onStop} aria-label="Stop and go back">
          <X size={26} strokeWidth={2.6} />
        </button>
        <span className={styles.score}>
          <span className={styles.flame} style={{ transform: `scale(${score >= 10 ? 1.2 : score >= 5 ? 1 : 0.82})` }}>
            <Flame size={38} fill="currentColor" aria-hidden="true" />
          </span>
          <span key={score} className={score > 0 ? styles.pop : ''}>
            {score}
          </span>
          <small className="max-[760px]:sr-only">in a row</small>
        </span>
        <span className={`${styles.soloMeter} ${styles.segments}`} aria-hidden="true">
          {Array.from({ length: SEGMENTS }, (_, i) => (
            <span key={i} data-on={i < on || undefined} data-next={i === on || undefined} />
          ))}
        </span>
        <span className={`${styles.soloBest} ${best > 0 && score === best + 1 ? styles.slam : ''}`}>{score > best ? 'New best!' : `Best ${best}`}</span>
        <SoundToggle />
      </div>
    </header>
  );
}
