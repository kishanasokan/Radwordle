'use client';

import type { GameStart } from '@/hooks/useAnatomyGame';
import { countStructures, findMarks, type Library } from '@/lib/anatomy/library';
import type { Filters } from '@/lib/anatomy/systems';
import styles from './anatomy.module.css';

interface AnatomyMenuProps {
  library: Library;
  /** The last ones used on this device. */
  startFilters: Filters;
  onStart: (start: GameStart) => void;
}

/** The way into a game. The filters and All structures come with A08. */
export default function AnatomyMenu({ library, startFilters: filters, onStart }: AnatomyMenuProps) {
  return (
    <main className={`${styles.main} flex flex-col items-center justify-center gap-4 p-5 text-center`}>
      <h1 className={`${styles.title} text-[36px]`}>Learn Anatomy</h1>
      <p>{countStructures(findMarks(library, filters))} structures</p>
      <button type="button" className={styles.button} onClick={() => onStart({ game: 'learn', filters })}>
        Learn
      </button>
    </main>
  );
}
