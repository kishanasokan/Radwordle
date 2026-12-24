'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { NO_PROGRESS, WEEKDAYS, getNewestReleased, readArchiveProgress } from '@/lib/archive';
import { countBySystem, getChosenSystem, getDaySystems, getUnfinishedDays, loadDaySystems, setChosenSystem } from '@/lib/archiveSystems';
import { subscribeToFeaturedRestores } from '@/lib/featuredStorage';
import { getDayNumber } from '@/lib/gameLogic';
import { puzzleOf, type OrganSystem } from '@/lib/organSystems';
import { subscribeToSync } from '@/lib/sync/state';
import type { FeaturedArchiveCase } from '@/types/featured';
import ArchiveFilter, { type Filter } from './archive/ArchiveFilter';
import ArchiveMonths from './archive/ArchiveMonths';
import ArchiveSidebar from './archive/ArchiveSidebar';
import ArchiveWeeks from './archive/ArchiveWeeks';
import RandomPuzzleButton from './archive/RandomPuzzleButton';
import SystemChips from './archive/SystemChips';
import SystemList from './archive/SystemList';
import PageHeader from './PageHeader';
import Button from './ui/Button';

// Counts how often the player came back to this tab. They may have played in another one, or left the
// archive open overnight. Lost Featured Cases that are put back count too, and so does anything new from
// the player's other devices.
let returns = 0;
function onReturn(update: () => void) {
  const look = () => {
    returns += 1;
    update();
  };
  const handle = () => {
    if (document.visibilityState === 'visible') look();
  };
  document.addEventListener('visibilitychange', handle);
  const unsubscribes = [subscribeToFeaturedRestores(look), subscribeToSync(look)];
  return () => {
    document.removeEventListener('visibilitychange', handle);
    unsubscribes.forEach((unsubscribe) => unsubscribe());
  };
}

interface View {
  filter: Filter;
  /** The later of the two months on screen. Null is the current one. */
  month: number | null;
}

// Kept while the site is open, so that playing a few puzzles from March doesn't mean finding March
// again each time. It isn't saved: the archive writes nothing. The chosen organ system is kept in
// lib/archiveSystems.ts, because the results card uses it too.
let lastView: View = { filter: 'all', month: null };

interface ArchiveBrowserProps {
  /** Every released Featured Case, newest first. Null when they couldn't be loaded. */
  cases: FeaturedArchiveCase[] | null;
  /** The day the page was made. The player's device says which day it is now. */
  builtOn: number;
  /** For the rehearsal: the last day that has a daily. Normally that is today. */
  lastDaily?: number;
}

/**
 * The archive (FEATURED_PLAN.md §6.11): every past daily and Featured Case, with how the player did.
 * Under 1024px it is a list of weeks, and from there a sidebar and two months.
 */
export default function ArchiveBrowser({ cases, builtOn, lastDaily }: ArchiveBrowserProps) {
  // The server can't know what is on the device. So the page starts out as the server drew it
  const visit = useSyncExternalStore(onReturn, () => returns, () => null);
  const { today, progress } = useMemo(() => {
    if (visit === null) return { today: builtOn, progress: NO_PROGRESS };
    const today = getDayNumber();
    return { today, progress: readArchiveProgress(today, cases ?? [], lastDaily) };
  }, [visit, builtOn, cases, lastDaily]);

  const [view, setView] = useState(lastView);
  const change = (next: Partial<View>) => {
    lastView = { ...view, ...next };
    setView(lastView);
  };

  const [systems, setSystems] = useState(getDaySystems);
  const [systemsFailed, setSystemsFailed] = useState(false);
  useEffect(() => {
    if (visit === null) return;
    let isCurrent = true;
    loadDaySystems(today).then(
      (loaded) => {
        if (!isCurrent) return;
        setSystems(loaded);
        setSystemsFailed(false);
      },
      (error) => {
        console.error('Error getting organ systems:', error);
        if (isCurrent) setSystemsFailed(true);
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [visit, today]);

  const [system, setSystem] = useState(getChosenSystem);
  const chooseSystem = (next: OrganSystem | null) => {
    setChosenSystem(next);
    setSystem(next);
  };

  const latestCase = getNewestReleased(cases ?? [], today);
  // Before the first case there is nothing to choose between
  const shown = {
    today,
    lastDaily: lastDaily ?? today,
    lastDay: lastDaily === undefined ? today : Math.max(lastDaily, (cases?.[0]?.release_day ?? 0) + 6),
    progress,
    cases: cases ?? [],
    filter: latestCase ? view.filter : ('daily' as const),
    isInSystem: (day: number) => !system || !!systems?.get(day)?.includes(system),
  };
  const filter = latestCase && (
    <ArchiveFilter
      value={view.filter}
      onChange={(filter) => {
        // Only dailies have organ systems
        if (filter !== 'daily') chooseSystem(null);
        change({ filter });
      }}
    />
  );
  const failed = [!cases && 'Featured Cases', systemsFailed && !systems && 'organ systems'].filter(Boolean);
  const problem = failed.length > 0 && (
    <p className="text-center lg:text-left text-[13px] leading-[1.4] text-muted">
      The {failed.join(' and ')} didn’t load. Please try again in a minute.
    </p>
  );
  const hasPuzzlesLeft = getUnfinishedDays(today, progress.days, system, systems).length > 0;
  const randomPuzzle = (
    <RandomPuzzleButton size="lg" hasPuzzlesLeft={hasPuzzlesLeft}>
      {`Random ${puzzleOf(system)}`}
    </RandomPuzzleButton>
  );
  // Nothing to choose between when the list failed to load or is empty
  const hasSystems = systems ? systems.size > 0 : !systemsFailed;
  const systemProgress = useMemo(() => countBySystem(systems, progress.days), [systems, progress.days]);
  const systemFilter = {
    progress: systemProgress,
    value: system,
    onChange: (next: OrganSystem | null) => {
      chooseSystem(next);
      if (next) change({ filter: 'daily' });
    },
  };

  return (
    <div className="actual-size flex flex-col min-h-[100dvh] text-white">
      <div className="max-lg:sticky top-0 z-[61] bg-bar max-lg:[&>header]:border-b-0">
        <PageHeader
          title="Archive"
          backLabel="Daily puzzle"
          right={
            latestCase && (
              <span className="hidden lg:block pt-1">
                <Button variant="purple" href="/featured">
                  Featured Case
                  <span className="px-1.5 py-0.5 rounded-md bg-purple-edge font-sans text-[12px] leading-[1.3]">#{latestCase.case_number}</span>
                </Button>
              </span>
            )
          }
        />
      </div>

      {/* Under 1024px: these scroll away, and the filter below them stays under the title */}
      <div className="lg:hidden bg-bar">
        <div className="flex flex-col gap-2.5 w-full max-w-[640px] mx-auto px-5 pb-2.5">
          {randomPuzzle}
          {hasSystems && <SystemList {...systemFilter} />}
        </div>
      </div>
      <div className="lg:hidden sticky top-[calc(63px+env(safe-area-inset-top))] sm:top-[calc(69px+env(safe-area-inset-top))] z-[60] bg-bar border-b-2 border-bar-line">
        <div className="flex flex-col gap-2 w-full max-w-[640px] mx-auto px-5 pt-px pb-1.5">
          {filter}
          {problem}
          <p className="text-center text-[13px] leading-[1.3] text-muted">
            Daily {progress.days.size}/{shown.lastDaily + 1}
            {latestCase && (
              <>
                {' · '}
                <span className="text-[#c9b2f5]">Featured Case {progress.cases.size}/{shown.cases.length}</span>
              </>
            )}
          </p>
          {shown.filter !== 'featured' && (
            <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center text-[11px] leading-[1.3] text-dim">
              {WEEKDAYS.map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      <ArchiveWeeks {...shown} />

      <div className="hidden lg:flex flex-1 gap-5 min-[90rem]:gap-7 w-full max-w-[1680px] mx-auto p-5 low:py-4 min-[90rem]:px-8 not-low:min-[90rem]:py-6">
        <ArchiveSidebar {...shown} controls={<>{randomPuzzle}{filter}{problem}</>} />
        <ArchiveMonths {...shown} month={view.month} onMonthChange={(month) => change({ month })}>
          {hasSystems && <SystemChips {...systemFilter} />}
        </ArchiveMonths>
      </div>
    </div>
  );
}
