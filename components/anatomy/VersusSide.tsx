import type { Pet } from '@/hooks/useAnatomyPet';
import HeightChart, { type Book } from './pet/HeightChart';
import styles from './anatomy.module.css';

interface VersusSideProps {
  who: 'me' | 'friend';
  pet: Pet;
  books: Book[];
  /** The other player's points, as a line on this one's chart. */
  otherPoints: number;
  /** What the friend is called. */
  friend: string;
  note: string;
}

/** A player's skeleton on a pile of their points, on wide screens. */
export default function VersusSide({ who, pet, books, otherPoints, friend, note }: VersusSideProps) {
  const isMe = who === 'me';
  const name = isMe ? 'You' : friend;
  return (
    <aside className={styles.side} aria-label={name}>
      <h2 className={styles.title}>
        <span className={styles.avatar} data-who={who} aria-hidden="true">
          {Array.from(name)[0].toUpperCase()}
        </span>
        <span className={styles.friendName}>{name}</span>
      </h2>
      <HeightChart pet={pet} tone={isMe ? 'red' : 'blue'} books={books} rival={{ name: isMe ? friend : 'You', points: otherPoints }} />
      <p className={styles.sideNote}>{note}</p>
    </aside>
  );
}
