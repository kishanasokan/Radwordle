import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { caseFill, caseStatus, formatWeek, getWeeks, type ArchiveProgress, type Outcome } from '@/lib/archive';
import { weekStart } from '@/lib/gameLogic';
import { IS_REHEARSAL } from '@/lib/rehearsal';
import type { FeaturedArchiveCase } from '@/types/featured';
import type { Filter } from './ArchiveFilter';
import DayTile from './DayTile';

/** What every part of the archive is given. */
export interface ArchiveViewProps {
  today: number;
  /** The last day that has a daily, and the last one in the calendar. Both are today, except in the rehearsal. */
  lastDaily: number;
  lastDay: number;
  progress: ArchiveProgress;
  /** Newest first. */
  cases: FeaturedArchiveCase[];
  filter: Filter;
  /** Whether a day belongs to the chosen organ system. True for every day when none is chosen. */
  isInSystem: (day: number) => boolean;
}

function CaseBanner({ caseNumber, outcome }: { caseNumber: number; outcome: Outcome | undefined }) {
  const status = caseStatus(outcome);
  const pill = !outcome ? 'bg-warning text-ink' : outcome.won ? 'bg-success' : 'bg-error';
  return (
    <Link
      href={`/featured/${caseNumber}`}
      prefetch={false}
      className={
        'flex items-center justify-between gap-1.5 h-11 px-2.5 rounded-xl border-2 border-purple text-white ' +
        'touch-manipulation hover:brightness-115 active:translate-y-px motion-reduce:active:translate-y-0 ' +
        caseFill(outcome)
      }
    >
      <span className="font-baloo-2 font-bold text-[14px] whitespace-nowrap">Radiopaedia Featured Case · #{caseNumber}</span>
      <span className={`flex items-center gap-1 px-2 py-[3px] rounded-lg font-bold text-[12px] leading-[1.3] ${pill}`}>
        {outcome?.won && <Check size={12} strokeWidth={3} aria-hidden="true" />}
        {status}
      </span>
    </Link>
  );
}

/** The archive under 1024px: one section per week, newest first. */
export default function ArchiveWeeks({ today, lastDaily, lastDay, progress, cases, filter, isInSystem }: ArchiveViewProps) {
  // The rehearsal's list begins with weeks that are still to come
  const thisWeek = useRef<HTMLElement>(null);
  useEffect(() => {
    if (IS_REHEARSAL && window.scrollY === 0) thisWeek.current?.scrollIntoView();
  }, []);

  return (
    // The space at the end keeps the cookie banner from covering the last lines
    <main data-testid="archive-weeks" className="lg:hidden flex flex-col gap-4 w-full max-w-[640px] mx-auto px-5 pt-3 pb-28">
      {getWeeks(lastDay).map((sunday) => {
        const featuredCase = filter === 'daily' ? undefined : cases.find(({ release_day }) => release_day === sunday);
        const days = Array.from({ length: 7 }, (_, i) => sunday + i);
        if (filter === 'featured' ? !featuredCase : !days.some(isInSystem)) return null;
        const week = formatWeek(sunday);
        return (
          <section key={sunday} ref={sunday === weekStart(today) ? thisWeek : undefined} aria-label={week} className="flex flex-col gap-1.5 scroll-mt-52">
            <h2 className="px-0.5 text-[12px] leading-[1.3] text-muted">{week}</h2>
            {featuredCase && (
              <CaseBanner caseNumber={featuredCase.case_number} outcome={progress.cases.get(featuredCase.case_number)} />
            )}
            {filter !== 'featured' && (
              <div className="grid grid-cols-7 gap-1">
                {days.map((day) => {
                  if (day < 0) return <span key={day} />;
                  if (day > lastDaily || !isInSystem(day)) {
                    return (
                      <span key={day} aria-hidden="true" className="flex items-center justify-center font-baloo-2 font-bold text-[14px] text-dim opacity-50">
                        {day + 1}
                      </span>
                    );
                  }
                  const outcome = progress.days.get(day);
                  const mark = outcome ? (outcome.won ? 'Won' : 'Lost') : day === today && 'Today';
                  return (
                    <DayTile key={day} day={day} today={today} outcome={outcome} className="h-12 rounded-[10px] text-[14px]">
                      {day + 1}
                      {mark && <span className="font-sans font-semibold text-[11px]">{mark}</span>}
                    </DayTile>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </main>
  );
}
