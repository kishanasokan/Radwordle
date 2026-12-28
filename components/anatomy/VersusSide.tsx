import styles from './anatomy.module.css';

interface VersusSideProps {
  who: 'me' | 'friend';
  /** One for each point, with the structure's name when it is known. */
  blocks: string[];
  rows: number;
  /** What the friend is called. */
  friend?: string;
  note: string;
}

/** One block for each point: the newest names, because a wrong answer takes one off the bottom. */
export const blocksOf = (names: string[], points: number) => (points > 0 ? names.slice(-points) : []);

/** A player's points as a column of blocks, on wide screens. The newest is on top. */
export default function VersusSide({ who, blocks, rows, friend = 'Friend', note }: VersusSideProps) {
  // Always one empty row above, until the column is full
  const shown = blocks.slice(-rows);
  const name = who === 'me' ? 'You' : friend;
  return (
    <aside className={styles.side} aria-label={name}>
      <h2 className={styles.title}>
        <span className={styles.avatar} data-who={who} aria-hidden="true">
          {Array.from(name)[0].toUpperCase()}
        </span>
        <span className={styles.friendName}>{name}</span>
      </h2>
      <div className={styles.rows} aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => rows - 1 - i).map((i) => (
          <div key={blocks.length - shown.length + i} data-who={i < shown.length ? who : undefined} className={`${styles.block} ${i === shown.length - 1 ? styles.drop : ''}`}>
            {shown[i]}
          </div>
        ))}
      </div>
      <p className={styles.sideNote}>{note}</p>
    </aside>
  );
}
