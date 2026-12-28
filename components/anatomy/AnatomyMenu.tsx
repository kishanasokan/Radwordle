'use client';

import { useState, type ReactNode } from 'react';
import { BookOpen, Flame, ScanSearch, Timer, Users } from 'lucide-react';
import type { GameStart } from '@/hooks/useAnatomyGame';
import { canPlay, findMarks, type Library } from '@/lib/anatomy/library';
import { getBest, getCounts } from '@/lib/anatomy/storage';
import type { Game } from '@/lib/anatomy/session';
import type { Filters } from '@/lib/anatomy/systems';
import type { Level } from '@/types/anatomy';
import FilterRows from './FilterRows';
import StructureShelves from './StructureShelves';
import styles from './anatomy.module.css';

interface AnatomyMenuProps {
  library: Library;
  /** The last ones used on this device. */
  startFilters: Filters;
  onStart: (start: GameStart) => void;
  /** Without it, playing a friend is turned off. */
  onFriend?: () => void;
  onReview: (level: Level) => void;
}

/** The Anatomy menu: the games, the filters and All structures (ANATOMY_PLAN.md §4). */
export default function AnatomyMenu({ library, startFilters, onStart, onFriend, onReview }: AnatomyMenuProps) {
  const [filters, setFilters] = useState(startFilters);
  const isReady = canPlay(library, filters);

  const mode = (game: Game, name: string, about: string, icon: ReactNode, className = '') => (
    <button type="button" className={`${styles.mode} ${className}`} disabled={!isReady} onClick={() => onStart({ game, filters })}>
      <span className={styles.modeIcon}>{icon}</span>
      <span>
        <b>{name}</b>
        {about}
      </span>
      {game !== 'learn' && <span className={styles.best}>Best {getBest(game, filters)}</span>}
    </button>
  );
  return (
    <main className={styles.main}>
      <div className={styles.menu}>
        <div className={styles.top}>
          <h1 className={`${styles.title} text-[36px]`}>
            Learn Anatomy <span className={styles.beta}>Beta</span>
          </h1>
          <div className={styles.modes}>
            {mode('learn', 'Learn', 'Practice at your own pace', <BookOpen size={34} aria-hidden="true" />, styles.gold)}
            {mode('streak', 'Streak', 'Keep it going', <Flame size={34} aria-hidden="true" />)}
            {mode('blitz', 'Blitz', 'Beat the clock', <Timer size={34} aria-hidden="true" />)}
            {onFriend && (
              <button type="button" className={`${styles.mode} ${styles.friendMode}`} onClick={onFriend}>
                <span className={styles.modeIcon}>
                  <Users size={34} aria-hidden="true" />
                </span>
                <span>
                  <b>Play a friend</b>
                  Go head to head
                </span>
                <span className={styles.best}>Invite</span>
              </button>
            )}
            {library.review.length > 0 && (
              <button type="button" className={`${styles.mode} ${styles.friendMode}`} onClick={() => onReview(filters.level)}>
                <span className={styles.modeIcon}>
                  <ScanSearch size={34} aria-hidden="true" />
                </span>
                <span>
                  <b>Review</b>
                  Scroll through labeled scans
                </span>
              </button>
            )}
          </div>
          {!isReady && <p role="status">Too few structures for a game with these filters. Pick another body system or scan type.</p>}

          <FilterRows library={library} filters={filters} onChange={setFilters} />
        </div>
        <StructureShelves
          library={library}
          filters={filters}
          marks={findMarks(library, filters)}
          counts={getCounts()}
          onSet={(set) => onStart({ game: 'learn', filters, set })}
          onPick={(first) => onStart({ game: 'learn', filters, first })}
        />
      </div>
    </main>
  );
}
