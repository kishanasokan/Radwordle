'use client';

import { useState } from 'react';
import { Swords, Timer } from 'lucide-react';
import { makeMatch } from '@/lib/anatomy/friend';
import { canPlay, findMarks, type Library } from '@/lib/anatomy/library';
import { BATTLE_LENGTHS, BATTLE_SECONDS, BLITZ_SECONDS, type MatchGame } from '@/lib/anatomy/match';
import type { Filters } from '@/lib/anatomy/systems';
import FilterRows from './FilterRows';
import styles from './anatomy.module.css';

interface FriendSetupProps {
  library: Library;
  startFilters: Filters;
  onMade: (code: string) => void;
  onBack: () => void;
}

/** What the host picks before there is a link. A match can't change afterwards. */
const PROBLEMS = {
  none: 'That didn’t work. Try again.',
  full: 'That’s a lot of matches at once. Try again in 10 minutes.',
  off: 'Playing a friend is turned off for now. The other games still work.',
};

export default function FriendSetup({ library, startFilters, onMade, onBack }: FriendSetupProps) {
  const [game, setGame] = useState<MatchGame>('battle');
  const [wanted, setWanted] = useState(10);
  const [seconds, setSeconds] = useState(7);
  const [filters, setFilters] = useState(startFilters);
  const [isMaking, setIsMaking] = useState(false);
  const [problem, setProblem] = useState('');
  const isReady = canPlay(library, filters);
  const most = findMarks(library, filters).length;
  const length = Math.max(...BATTLE_LENGTHS.filter((count, i) => i === 0 || (count <= wanted && count <= most)));

  const make = async () => {
    setIsMaking(true);
    const made = await makeMatch(library, { game, length, seconds: game === 'battle' ? seconds : BLITZ_SECONDS, filters });
    if (made?.status === 'ok') return onMade(made.code);
    setIsMaking(false);
    setProblem(made ? PROBLEMS[made.status] : 'It didn’t work. Check your connection and try again.');
  };

  const kind = (value: MatchGame, name: string, about: string, Icon: typeof Timer) => (
    <button type="button" className={styles.kind} aria-pressed={game === value} onClick={() => setGame(value)}>
      <Icon size={28} aria-hidden="true" />
      <b>{name}</b>
      {about}
    </button>
  );
  const numbers = (name: string, values: number[], value: number, onPick: (value: number) => void, highest = Infinity) => (
    <div className={styles.numbers} role="group" aria-label={name}>
      <strong>{name}</strong>
      <div className="flex gap-2">
        {values.map((number) => (
          <button key={number} type="button" className={styles.chip} aria-pressed={number === value} disabled={number > highest} onClick={() => onPick(number)}>
            {number}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <main className={styles.main}>
      <div className={styles.done}>
        <section className={`${styles.card} ${styles.lobby} animate-rise`}>
          <h1 className={`${styles.title} text-[30px]`}>Play a friend</h1>
          <div className="grid grid-cols-2 gap-3">
            {kind('battle', 'Battle', 'First to name it scores', Swords)}
            {kind('blitz', 'Blitz', 'Most right in 60 seconds', Timer)}
          </div>
          {game === 'battle' && (
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-3">
              {numbers('Structures', BATTLE_LENGTHS, length, setWanted, most)}
              {numbers('Seconds each', BATTLE_SECONDS, seconds, setSeconds)}
            </div>
          )}
          <FilterRows library={library} filters={filters} onChange={setFilters} />
          {!isReady && <p role="status">Too few structures for a game with these filters. Pick another body system or scan type.</p>}
          {problem && <p role="alert">{problem}</p>}
          <div className="flex gap-3">
            <button type="button" className={`${styles.button} ${styles.light}`} onClick={onBack}>
              Back
            </button>
            <button type="button" className={`${styles.button} flex-1`} disabled={!isReady || isMaking} onClick={make}>
              {isMaking ? 'One moment…' : 'Get a link'}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
