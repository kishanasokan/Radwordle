import { Crown } from 'lucide-react';
import { friendName, pointsOf, pointsText, rightOf, type MatchState } from '@/lib/anatomy/match';
import Skeleton from './pet/Skeleton';
import styles from './anatomy.module.css';

/** How high the highest column gets, and the least, so that nobody's column is missing. */
const HIGHEST = 170;
const LOWEST = 14;
/** One block for each point, unless they would get too thin to see. */
const THINNEST = 9;

/** The end of a match: both players' points grow into columns, side by side. The winner's gets a crown. */
export default function VersusChart({ match, myName }: { match: MatchState; myName: string }) {
  const points = pointsOf(match);
  const right = rightOf(match);
  const most = Math.max(...points, 1);
  const step = Math.max(HIGHEST / most, THINNEST);
  const player = (who: 'me' | 'friend') => {
    const at = who === 'me' ? match.me - 1 : 2 - match.me;
    const isWinner = match.is_over && points[at] > points[1 - at];
    return (
      <li className={styles.column} data-who={who}>
        <span className={styles.crown} data-won={isWinner || undefined}>
          {isWinner && <Crown size={34} strokeWidth={2.4} fill="currentColor" role="img" aria-label="Winner" />}
        </span>
        <span className={styles.columnPet}>
          <Skeleton tone={who === 'me' ? 'red' : 'blue'} mood={isWinner ? 'wow' : match.is_over && points[at] < points[1 - at] ? 'sad' : 'calm'} act={isWinner ? 'party' : 'wave'} />
        </span>
        <b className={styles.columnPoints}>{pointsText(points[at])}</b>
        <span className={styles.columnBar} style={{ height: Math.max(LOWEST, (Math.max(points[at], 0) / most) * HIGHEST), backgroundSize: `100% ${step}px` }} aria-hidden="true" />
        <strong className={styles.columnName}>{who === 'me' ? myName || 'You' : friendName(match)}</strong>
        <span className={styles.columnNote}>
          {right[at]} right, {match.misses[at]} wrong
        </span>
      </li>
    );
  };
  return (
    <ul className={styles.columns} aria-label="Points">
      {player('me')}
      {player('friend')}
    </ul>
  );
}
