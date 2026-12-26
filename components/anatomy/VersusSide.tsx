import styles from './anatomy.module.css';

interface VersusSideProps {
  who: 'me' | 'friend';
  /** One for each point, with the structure's name when it is known. */
  blocks: string[];
  rows: number;
  note: string;
}

/** A player's points as a column of blocks, on wide screens. The newest is on top. */
export default function VersusSide({ who, blocks, rows, note }: VersusSideProps) {
  // Always one empty row above, until the column is full
  const shown = blocks.slice(-rows);
  const name = who === 'me' ? 'You' : 'Friend';
  return (
    <aside className={styles.side} aria-label={name}>
      <h2 className={styles.title}>
        <span className={styles.avatar} data-who={who} aria-hidden="true">
          {name[0]}
        </span>
        {name}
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
