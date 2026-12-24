'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { NO_PROGRESS, WEEKDAYS, readArchiveProgress } from '@/lib/archive';
import { getDayNumber } from '@/lib/gameLogic';
import type { FeaturedArchiveCase } from '@/types/featured';
import ArchiveFilter, { type Filter } from './archive/ArchiveFilter';
import ArchiveMonths from './archive/ArchiveMonths';
import ArchiveSidebar from './archive/ArchiveSidebar';
import ArchiveWeeks from './archive/ArchiveWeeks';
import PageHeader from './PageHeader';
import Button from './ui/Button';

// Counts how often the player came back to this tab. They may have played in another one, or left the
// archive open overnight.
let returns = 0;
function onReturn(update: () => void) {
  const handle = () => {
    if (document.visibilityState !== 'visible') return;
    returns += 1;
    update();
  };
  document.addEventListener('visibilitychange', handle);
  return () => document.removeEventListener('visibilitychange', handle);
}

interface View {
  filter: Filter;
  /** The later of the two months on screen. Null is the current one. */
  month: number | null;
}

// Kept while the site is open, so that playing a few puzzles from March doesn't mean finding March
// again each time. It isn't saved: the archive writes nothing.
let lastView: View = { filter: 'all', month: null };

interface ArchiveBrowserProps {
  /** Every released Featured Case, newest first. Null when they couldn't be loaded. */
  cases: FeaturedArchiveCase[] | null;
  /** The day the page was made. The player's device says which day it is now. */
  builtOn: number;
}

/**
 * The archive (FEATURED_PLAN.md §6.11): every past daily and Featured Case, with how the player did.
 * Under 1024px it is a list of weeks, and from there a sidebar and two months.
 */
export default function ArchiveBrowser({ cases, builtOn }: ArchiveBrowserProps) {
  // The server can't know what is on the device. So the page starts out as the server drew it
  const visit = useSyncExternalStore(onReturn, () => returns, () => null);
  const { today, progress } = useMemo(() => {
    if (visit === null) return { today: builtOn, progress: NO_PROGRESS };
    const today = getDayNumber();
    return { today, progress: readArchiveProgress(today, cases ?? []) };
  }, [visit, builtOn, cases]);

  const [view, setView] = useState(lastView);
  const change = (next: Partial<View>) => {
    lastView = { ...view, ...next };
    setView(lastView);
  };

  const latestCase = cases?.[0];
  // Before the first case there is nothing to choose between
  const shown = { today, progress, cases: cases ?? [], filter: latestCase ? view.filter : 'daily' as const };
  const filter = latestCase && <ArchiveFilter value={view.filter} onChange={(filter) => change({ filter })} />;
  const problem = !cases && (
    <p className="text-center lg:text-left text-[13px] leading-[1.4] text-muted">
      The Featured Cases didn’t load. Please try again in a minute.
    </p>
  );

  return (
    <div className="actual-size flex flex-col min-h-[100dvh] text-white">
      <div className="max-lg:sticky top-0 z-[60] bg-bar max-lg:border-b-2 border-bar-line max-lg:[&>header]:border-b-0">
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
        <div className="lg:hidden flex flex-col gap-2 w-full max-w-[640px] mx-auto px-5 pb-1.5">
          {filter}
          {problem}
          <p className="text-center text-[13px] leading-[1.3] text-muted">
            Daily {progress.days.size}/{today + 1}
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
        <ArchiveSidebar {...shown} controls={<>{filter}{problem}</>} />
        <ArchiveMonths {...shown} month={view.month} onMonthChange={(month) => change({ month })} />
      </div>
    </div>
  );
}
