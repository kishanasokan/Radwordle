import { TIER_NAMES, type Progress } from '@/lib/anatomy/badges';
import styles from './anatomy.module.css';

const number = (value: number) => value.toLocaleString('en-US');

/** "237 of 240 to Silver", and after gold "1,042 right". */
export const progressText = ({ right, next }: Progress) => (next ? `${number(right)} of ${number(next.goal)} to ${TIER_NAMES[next.tier]}` : `${number(right)} right`);

/** The bar to the next badge, in that badge's metal. */
export default function Meter({ progress }: { progress: Progress }) {
  const { right, next } = progress;
  return (
    <span className={styles.meter} role="img" aria-label={progressText(progress)}>
      <span className={styles[`fill${next?.tier ?? 3}`]} style={{ width: `${next ? Math.min(100, (right / next.goal) * 100) : 100}%` }} />
    </span>
  );
}
