import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { pointsText } from '@/lib/anatomy/match';
import SoundToggle from './SoundToggle';
import styles from './anatomy.module.css';

interface VersusBarProps {
  mine: number;
  theirs: number;
  /** What the friend is called. */
  friend: string;
  hasLeft: boolean;
  isLow: boolean;
  /** The last seconds, one beat for each. */
  beat?: number;
  onLeave: () => void;
  /** The clock, in the middle. */
  children: ReactNode;
}

/** You against your friend: red grows over the dark side as you get ahead. */
export default function VersusBar({ mine, theirs, friend, hasLeft, isLow, beat, onLeave, children }: VersusBarProps) {
  const share = Math.max(25, Math.min(75, 50 + (mine - theirs) * 5));
  return (
    <header className={`${styles.bar} ${styles.versus}`}>
      <div className={styles.lead} style={{ width: `calc(${share}% + 40px)` }} />
      <div className={styles.versusBar}>
        <button type="button" className={styles.plain} onClick={onLeave} aria-label="Leave the match">
          <X size={26} strokeWidth={2.6} />
        </button>
        <span className={styles.player}>
          <span>You</span>
          <b key={mine} className={mine > 0 ? styles.pop : ''}>
            {pointsText(mine)}
          </b>
        </span>
        <span key={beat} className={`${styles.versusClock} ${isLow ? styles.lowClock : ''} ${beat ? styles.beat : ''}`} role="timer">
          {children}
        </span>
        <span className={styles.player}>
          <b key={theirs} className={theirs > 0 ? styles.pop : ''}>
            {pointsText(theirs)}
          </b>
          <span role="status" className={styles.friendName}>
            {hasLeft ? `${friend} left` : friend}
          </span>
        </span>
        <SoundToggle />
      </div>
    </header>
  );
}
