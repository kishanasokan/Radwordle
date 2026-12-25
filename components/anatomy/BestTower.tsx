import styles from './anatomy.module.css';

/** More would be too thin to read, so a long way is shown in part. */
const ROWS = 14;
const SHADES = 6;

/** "Beat your best": a block for each right answer, up to one more than the best. Beside Streak and Blitz on wide screens. */
export default function BestTower({ score, best }: { score: number; best: number }) {
  const top = Math.max(best + 1, score);
  const rows = Math.min(ROWS, top);
  // The newest block stays in the middle of a part, with the way ahead above it
  const first = Math.max(1, Math.min(score - Math.floor(rows / 2), top - rows + 1));
  return (
    <>
      <div className={styles.rows} aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => first + rows - 1 - i).map((number) => {
          const shade = Math.min(SHADES - 1, Math.floor(((number - 1) / Math.max(1, top - 1)) * SHADES));
          return (
            <div key={number} className={`${styles.block} ${number === score ? styles.drop : ''}`} data-shade={number <= score ? shade : undefined}>
              {number <= score ? number : number === best + 1 ? 'New best' : ''}
            </div>
          );
        })}
      </div>
      <p className={styles.sideNote}>{score > best ? 'New best!' : `${best + 1 - score} more to beat ${best}`}</p>
    </>
  );
}
