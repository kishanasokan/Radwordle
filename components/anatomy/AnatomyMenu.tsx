'use client';

import { useState, type ReactNode } from 'react';
import { BookOpen, Flame, Timer } from 'lucide-react';
import type { GameStart } from '@/hooks/useAnatomyGame';
import { canPlay, findMarks, type Library } from '@/lib/anatomy/library';
import { getBest, getCounts, saveSettings } from '@/lib/anatomy/storage';
import type { Game } from '@/lib/anatomy/session';
import { BODY_SYSTEMS, LEVEL_NAMES, SCAN_NAMES, SYSTEM_NAMES, type Filters, type SystemFilter } from '@/lib/anatomy/systems';
import type { Level, ScanType } from '@/types/anatomy';
import AnatomyIcon, { type IconName } from './AnatomyIcon';
import StructureShelves from './StructureShelves';
import styles from './anatomy.module.css';

const SYSTEM_FILTERS: SystemFilter[] = ['all', 'major', ...BODY_SYSTEMS];
const MSK_FILTERS: [SystemFilter, string][] = [['msk', 'All MSK'], ['bone', 'Bones'], ['muscle', 'Muscles']];
const SCAN_FILTERS: Filters['scan'][] = ['any', 'ct', 'mr', 'xr', 'us'];

interface AnatomyMenuProps {
  library: Library;
  /** The last ones used on this device. */
  startFilters: Filters;
  onStart: (start: GameStart) => void;
}

/** The Anatomy menu: the games, the filters and All structures (ANATOMY_PLAN.md §4). */
export default function AnatomyMenu({ library, startFilters, onStart }: AnatomyMenuProps) {
  const [filters, setFilters] = useState(startFilters);
  const { system, scan, level } = filters;
  const isMsk = ['msk', 'bone', 'muscle'].includes(system);
  const isReady = canPlay(library, filters);

  const change = (part: Partial<Filters>) => {
    const next = { ...filters, ...part };
    setFilters(next);
    saveSettings({ filters: next });
  };
  /** Whether a choice has enough structures, together with the filters it would join. */
  const has = (part: Partial<Filters>) => canPlay(library, { ...filters, ...part });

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
  const chip = (part: Partial<Filters>, name: string, isOn: boolean, icon?: IconName, className = '') => (
    <button key={name} type="button" className={`${styles.chip} ${className}`} aria-pressed={isOn} disabled={!isOn && !has(part)} onClick={() => change(part)}>
      {icon && <AnatomyIcon name={icon} size={22} />}
      {name}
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
          </div>
          {!isReady && <p role="status">Too few structures for a game with these filters. Pick another body system or scan type.</p>}

          <div className="flex flex-col gap-2">
            <section className={styles.filter} role="group" aria-label="Body system">
              <span className={styles.filterName}>Body system</span>
              <div className="min-w-0">
                <div className={styles.systems}>
                  {SYSTEM_FILTERS.map((name) => {
                    const isOn = name === 'msk' ? isMsk : name === system;
                    return (
                      <button key={name} type="button" className={styles.system} aria-pressed={isOn} disabled={!isOn && !has({ system: name })} onClick={() => change({ system: name })}>
                        <AnatomyIcon name={name} size={34} />
                        {SYSTEM_NAMES[name]}
                      </button>
                    );
                  })}
                </div>
                {isMsk && (
                  <div className={`${styles.chips} pt-2`}>
                    {MSK_FILTERS.map(([part, name]) => chip({ system: part }, name, system === part, part as IconName))}
                  </div>
                )}
              </div>
            </section>
            <section className={styles.filter} role="group" aria-label="Scan type">
              <span className={styles.filterName}>Scan type</span>
              <div className={styles.chips}>{SCAN_FILTERS.map((type) => chip({ scan: type }, type === 'any' ? 'Any' : SCAN_NAMES[type as ScanType], scan === type))}</div>
            </section>
            <section className={styles.filter} role="group" aria-label="Difficulty">
              <span className={styles.filterName}>Difficulty</span>
              <div className={styles.chips}>{LEVEL_NAMES.map((name, i) => chip({ level: i as Level }, name, level === i, undefined, i < level ? styles.included : ''))}</div>
            </section>
          </div>
        </div>
        <StructureShelves
          library={library}
          filters={filters}
          marks={findMarks(library, filters)}
          counts={getCounts()}
          onPick={(first) => onStart({ game: 'learn', filters, first })}
        />
      </div>
    </main>
  );
}
