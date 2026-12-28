'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAnatomyMatch } from '@/hooks/useAnatomyMatch';
import { getProgress } from '@/lib/anatomy/badges';
import { makeMatch } from '@/lib/anatomy/friend';
import type { Library } from '@/lib/anatomy/library';
import { friendName, NO_VERSION, pointsOf, readFilters, type Picked } from '@/lib/anatomy/match';
import { getPicture } from '@/lib/anatomy/pictures';
import type { Answered, Session } from '@/lib/anatomy/session';
import { getCounts, getSettings, savePicks } from '@/lib/anatomy/storage';
import { START_FILTERS } from '@/lib/anatomy/systems';
import { endOfMatch } from '@/lib/anatomy/wording';
import type { AnatomyMark } from '@/types/anatomy';
import AnatomyGame from './AnatomyGame';
import BattleGame from './BattleGame';
import FriendLobby from './FriendLobby';
import GameDone from './GameDone';
import VersusChart from './VersusChart';
import styles from './anatomy.module.css';

const PROBLEMS = {
  none: 'There’s no match with this code or link. They work for 24 hours.',
  full: 'Two others are already playing this match.',
  off: 'Playing a friend is turned off for now. The other games still work.',
  old: 'This page is from before an update. Load it again to play.',
  changed: 'One of its structures was taken out because its highlight was wrong. Set up a new match.',
  offline: 'We can’t reach the match. Check your connection.',
};

const picksOf = ({ log }: Session): Picked[] => log.map(({ mark, picked }) => [mark.id, picked!]);

interface FriendMatchProps {
  library: Library;
  code: string;
  /** The site's header, on every screen but the game. */
  header: ReactNode;
  /** The match is over for this player. */
  onPlayed: () => void;
  /** Goes to another match. */
  onMatch: (code: string) => void;
  /** Sets up a new one. */
  onNew: () => void;
  onMenu: () => void;
  /** Opens a missed structure in Review mode. */
  onReview: (mark: AnatomyMark) => void;
}

/** A match with a friend, from the lobby to the end (ANATOMY_PLAN.md §8). Give each match its own `key`. */
export default function FriendMatch({ library, code, header, onPlayed, onMatch, onNew, onMenu, onReview }: FriendMatchProps) {
  const answers = useRef<{ picks: Picked[]; isDone: boolean }>({ picks: [], isDone: false });
  const { known, problem, isOffline, ask } = useAnatomyMatch(code, () => answers.current);
  const [log, setLog] = useState<Answered[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const state = known?.state;

  const ids = state?.marks.join();
  /** Null when one of them isn't in the library anymore. */
  const marks = useMemo(() => {
    const found = ids?.split(',').map((id) => library.marks.find((mark) => mark.id === id));
    return found?.every((mark): mark is AnatomyMark => mark !== undefined) ? found : null;
  }, [ids, library]);
  const isOld = state && !state.is_over && state.library !== (library.version ?? NO_VERSION);
  const isChanged = state && !state.is_over && !marks;

  // Both have the first pictures before the start, so that a slow connection doesn't cost a structure
  const isWaiting = known !== null && known.startsAt === null;
  useEffect(() => {
    if (!isWaiting || !marks) return;
    const stops = marks.slice(0, 3).map((mark) => getPicture(library.base, library.scans.get(mark.scan)!, mark).loader.start());
    return () => stops.forEach((stop) => stop());
  }, [isWaiting, marks, library]);

  const end = (answered: Answered[]) => {
    if (log) return;
    setLog(answered);
    onPlayed();
  };

  const again = async () => {
    if (!state) return;
    setNote('One moment…');
    const made = await makeMatch(library, { game: state.game, length: state.marks.length, seconds: state.seconds, filters: readFilters(state.filters) ?? START_FILTERS }, code);
    if (made?.status === 'ok') onMatch(made.code);
    else setNote(made ? 'That didn’t work. Set up a new match from the menu.' : 'It didn’t work. Check your connection and try again.');
  };

  const says = problem ?? (isOld ? 'old' : isChanged ? 'changed' : !state && isOffline ? 'offline' : null);
  if (says || !state || !known) {
    return (
      <>
        {header}
        <main className={styles.main} aria-busy={!says}>
          <div className={styles.done}>
            <section className={styles.card}>
              <h1 className={`${styles.title} text-[30px]`}>Play a friend</h1>
              <p role="status">{says ? PROBLEMS[says] : 'One moment…'}</p>
              {says && (
                <div className="flex flex-col gap-3">
                  <button type="button" className={styles.button} onClick={says === 'old' ? () => window.location.reload() : onNew}>
                    {says === 'old' ? 'Load again' : 'Set up a new match'}
                  </button>
                  <button type="button" className={`${styles.button} ${styles.light}`} onClick={onMenu}>
                    Anatomy menu
                  </button>
                </div>
              )}
            </section>
          </div>
        </main>
      </>
    );
  }

  if (log || (state.is_over && !marks)) {
    return (
      <>
        {header}
        <GameDone
          library={library}
          end={endOfMatch(state)}
          chart={<VersusChart match={state} myName={getSettings().name ?? ''} />}
          log={log ?? []}
          progress={getProgress(library, getCounts())}
          note={note ?? (state.next ? `${friendName(state) === 'Friend' ? 'Your friend' : friendName(state)} wants to play again` : null)}
          onAgain={again}
          onMenu={onMenu}
          onReview={onReview}
        />
      </>
    );
  }

  if (known.startsAt === null) {
    return (
      <>
        {header}
        <FriendLobby match={state} isOffline={isOffline} ask={ask} onBack={onMenu} />
      </>
    );
  }

  if (state.game === 'battle') {
    return <BattleGame library={library} state={state} startsAt={known.startsAt} marks={marks!} isOffline={isOffline} ask={ask} onEnd={end} onLeave={onMenu} />;
  }
  return (
    <AnatomyGame
      library={library}
      start={{ game: 'blitz', filters: START_FILTERS, match: { code, marks: marks! } }}
      versus={{
        startsAt: known.startsAt,
        seconds: state.seconds,
        theirs: state.scores[2 - state.me],
        theirPoints: pointsOf(state)[2 - state.me],
        friend: friendName(state),
        hasLeft: state.friend_left,
        onAnswer: (session) => {
          answers.current.picks = picksOf(session);
          savePicks(code, answers.current.picks);
        },
      }}
      onEnd={(session) => {
        answers.current = { picks: picksOf(session), isDone: true };
        void ask({ action: 'done', code, picks: answers.current.picks });
        end(session.log);
      }}
      onQuit={onMenu}
    />
  );
}
