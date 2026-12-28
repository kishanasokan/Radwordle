import { X } from 'lucide-react';
import SoundToggle from './SoundToggle';
import styles from './anatomy.module.css';

const LOW = 10;
/** Each of the last seconds is a beat. */
const LAST = 5;

interface BlitzBarProps {
  score: number;
  /** Seconds left, of how many. */
  left: number;
  seconds: number;
  onStop: () => void;
}

/** Blitz's scoreboard: the clock, how much of it is left, and the score. */
export default function BlitzBar({ score, left, seconds, onStop }: BlitzBarProps) {
  return (
    <header className={styles.bar}>
      <div className={styles.soloBar}>
        <button type="button" className={styles.plain} onClick={onStop} aria-label="Stop and go back">
          <X size={26} strokeWidth={2.6} />
        </button>
        <span className={styles.score} role="timer">
          <span key={left <= LAST ? left : undefined} className={`${left <= LOW ? styles.low : ''} ${left <= LAST && left > 0 ? styles.beat : ''}`}>
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </span>
        </span>
        <span className={`${styles.soloMeter} ${styles.clock}`} aria-hidden="true">
          <span style={{ width: `${(left / seconds) * 100}%` }} />
        </span>
        <span className={styles.soloBest}>
          <span key={score} className={`text-[30px] max-[760px]:text-[18px] ${score > 0 ? styles.pop : ''}`}>
            {score}
          </span>
          correct
        </span>
        <SoundToggle />
      </div>
    </header>
  );
}
