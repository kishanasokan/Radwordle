import type { ReactNode } from 'react';
import { countWins, formatDay, getNewestReleased, type Outcome } from '@/lib/archive';
import Button from '../ui/Button';
import Panel from '../ui/Panel';
import type { ArchiveViewProps } from './ArchiveWeeks';

/** One of the two totals at the top. */
function StatTile({ name, played, total, detail, ...rest }: { name: string; played: number; total: number; detail: string; 'data-mode'?: string }) {
  return (
    <Panel {...rest} className="px-3.5 py-3 low:py-1.5">
      <p className="font-semibold text-[12px] leading-[1.3] text-muted">{name}</p>
      <p className="font-baloo-2 font-extrabold text-[28px] leading-[1.1]">
        {played}
        <span className="text-[16px] text-muted">/{total}</span>
      </p>
      <p className="text-[12px] leading-[1.35] text-muted">{detail}</p>
    </Panel>
  );
}

interface PuzzleCardProps {
  kind: string;
  /** "Day 341" or "Case #12". */
  name: string;
  dates: string;
  outcome: Outcome | undefined;
  /** What the pill says before the puzzle is finished. */
  unplayed: string;
  href: string;
  variant: 'quiet' | 'purple';
  'data-mode'?: string;
}

/** Today's daily, or this week's case. */
function PuzzleCard({ kind, name, dates, outcome, unplayed, href, variant, ...rest }: PuzzleCardProps) {
  return (
    <Panel card {...rest} className="flex flex-col gap-1 low:gap-0.5 px-3.5 py-3.5 low:py-2">
      <div className="flex items-center justify-between gap-1">
        <span className="font-semibold text-[12px] text-muted">{kind}</span>
        <span className={`px-1.5 py-[3px] rounded-lg font-bold text-[12px] leading-[1.3] whitespace-nowrap ${outcome ? 'bg-success' : 'bg-warning text-ink'}`}>
          {outcome ? 'Completed' : unplayed}
        </span>
      </div>
      <h2 className="font-baloo-2 font-extrabold text-[22px] leading-[1.1]">{name}</h2>
      {/* A low window has room for one of these lines */}
      <p className={`text-[13px] leading-[1.4] text-muted ${outcome ? 'low:hidden' : ''}`}>{dates}</p>
      {outcome && (
        <p className="text-[13px] leading-[1.4]">
          {outcome.won ? `Solved in ${outcome.guesses} ${outcome.guesses === 1 ? 'guess' : 'guesses'}` : 'Not solved'}
        </p>
      )}
      <Button variant={outcome ? 'quiet' : variant} href={href} prefetch={false} className="mt-1.5 low:mt-1">
        {outcome ? 'Review' : 'Play'} {name}
      </Button>
    </Panel>
  );
}

function LegendItem({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className={`size-3.5 rounded ${colour}`} />
      {children}
    </span>
  );
}

/** The left side of the archive from 1024px: totals, random puzzle, filter, today's puzzle, this week's case and what the colours mean. */
export default function ArchiveSidebar({ today, lastDaily, progress, cases, filter, controls }: ArchiveViewProps & { controls: ReactNode }) {
  const latestCase = getNewestReleased(cases, today);
  const played = progress.days.size;
  const wonPercent = played > 0 && `${Math.round((countWins(progress.days) / played) * 100)}% won`;

  return (
    <aside className="flex flex-col gap-3.5 low:gap-2.5 shrink-0 w-[280px] xl:w-[300px] min-[90rem]:w-[320px]">
      <h1 className="font-baloo-2 font-extrabold text-[36px] low:text-[30px] leading-none">Archive</h1>
      <div className="grid grid-cols-2 gap-2.5">
        <StatTile
          name="Daily"
          played={played}
          total={lastDaily + 1}
          detail={[wonPercent, `streak ${progress.streak}`].filter(Boolean).join(' · ')}
        />
        {latestCase && (
          <StatTile
            data-mode="featured"
            name="Featured Case"
            played={progress.cases.size}
            total={cases.length}
            detail={`${countWins(progress.cases)} solved · weekly streak ${progress.weeklyStreak}`}
          />
        )}
      </div>
      {controls}
      {filter !== 'featured' && (
        <PuzzleCard
          kind="Daily puzzle"
          name={`Day ${today + 1}`}
          dates={formatDay(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          outcome={progress.days.get(today)}
          unplayed="Today"
          href="/"
          variant="quiet"
        />
      )}
      {latestCase && filter !== 'daily' && (
        <PuzzleCard
          data-mode="featured"
          kind="Radiopaedia Featured Case"
          name={`Case #${latestCase.case_number}`}
          dates={`${formatDay(latestCase.release_day)} – ${formatDay(latestCase.release_day + 6, { month: 'short', day: 'numeric', year: 'numeric' })}`}
          outcome={progress.cases.get(latestCase.case_number)}
          unplayed="Not played"
          href={`/featured/${latestCase.case_number}`}
          variant="purple"
        />
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 low:gap-y-1.5 mt-auto pt-1 text-[12px] text-muted">
        <LegendItem colour="bg-success">Won</LegendItem>
        <LegendItem colour="bg-error">Lost</LegendItem>
        <LegendItem colour="border-2 border-line bg-panel">Not played</LegendItem>
        {latestCase && <LegendItem colour="border-2 border-purple bg-case-bar">Featured Case</LegendItem>}
      </div>
    </aside>
  );
}
