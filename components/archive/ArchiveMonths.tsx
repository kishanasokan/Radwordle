import type { ReactNode } from 'react';
import Link from 'next/link';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  WEEKDAYS,
  caseFill,
  caseStatus,
  firstDayOf,
  formatMonth,
  formatWeek,
  getMonthShortcuts,
  getMonthWeeks,
  monthOf,
} from '@/lib/archive';
import Panel from '../ui/Panel';
import type { ArchiveViewProps } from './ArchiveWeeks';
import type { Filter } from './ArchiveFilter';
import DayTile from './DayTile';

/**
 * Seven days and the case. With only the cases showing, the days are thin strips of their colours.
 * There are eight columns each time, so that the browser can slide from one to the other. The margin
 * hides the gap in front of an empty case column.
 */
const COLUMNS: Record<Filter, string> = {
  all: 'grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.3fr)]',
  daily: 'grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,0fr)] -mr-1.5',
  featured: 'grid-cols-[repeat(7,minmax(0,.18fr))_minmax(0,5.5fr)]',
};
const GRID = 'grid gap-1.5 transition-[grid-template-columns,margin] duration-[220ms] ease-out motion-reduce:transition-none';

const TILE = 'h-[58px] low:h-[50px] min-w-0 rounded-[11px] overflow-hidden';

interface MonthProps extends ArchiveViewProps {
  month: number;
}

function Month({ month, today, lastDaily, progress, cases, filter, isInSystem }: MonthProps) {
  const first = firstDayOf(month);
  const next = firstDayOf(month + 1);
  const isInMonth = (day: number) => day >= first && day < next;

  const released = Array.from({ length: next - first }, (_, i) => first + i).filter((day) => day >= 0 && day <= lastDaily && isInSystem(day));
  // A week that runs into the next month shows its case in both, and counts in the month of its Sunday
  const ownCases = cases.filter(({ release_day }) => isInMonth(release_day));
  const summary = [
    filter !== 'featured' && released.length > 0 && `Daily ${released.filter((day) => progress.days.has(day)).length}/${released.length}`,
    filter !== 'daily' && ownCases.length > 0 && `Cases ${ownCases.filter((c) => progress.cases.has(c.case_number)).length}/${ownCases.length}`,
  ].filter(Boolean);

  const renderDay = (day: number): ReactNode => {
    if (!isInMonth(day)) return <span key={day} />;
    const date = day - first + 1;
    const outcome = progress.days.get(day);
    if (filter === 'featured') {
      const fill = day < 0 || day > lastDaily ? '' : !outcome ? 'bg-panel' : outcome.won ? 'bg-success' : 'bg-error';
      return <span key={day} className={`rounded-sm opacity-60 ${fill}`} />;
    }
    if (day < 0 || day > lastDaily || !isInSystem(day)) {
      return (
        <span key={day} aria-hidden="true" className={`${TILE} flex items-center justify-center font-baloo-2 font-bold text-[16px] text-dim opacity-50`}>
          {date}
        </span>
      );
    }
    return (
      <DayTile key={day} day={day} today={today} outcome={outcome} className={`${TILE} text-[16px]`}>
        <span className="flex items-center gap-0.5">
          {date}
          {outcome?.won && <Check size={13} strokeWidth={3} aria-hidden="true" />}
          {outcome && !outcome.won && <X size={13} strokeWidth={3} aria-hidden="true" />}
        </span>
        {!outcome && day === today && <span className="font-sans text-[10px]">TODAY</span>}
      </DayTile>
    );
  };

  const renderCase = (sunday: number): ReactNode => {
    const caseNumber = filter === 'daily' ? undefined : cases.find(({ release_day }) => release_day === sunday)?.case_number;
    if (caseNumber === undefined) return <span key={`case-${sunday}`} className={TILE} />;
    const outcome = progress.cases.get(caseNumber);
    const status = caseStatus(outcome);
    const colour = !outcome ? 'text-warning' : outcome.won ? 'text-[#a8e6cf]' : 'text-[#ff8f85]';
    return (
      <Link
        key={`case-${sunday}`}
        href={`/featured/${caseNumber}`}
        prefetch={false}
        aria-label={`Radiopaedia Featured Case #${caseNumber}, ${formatWeek(sunday)}, ${status}`}
        className={
          `${TILE} flex border-2 border-purple ${caseFill(outcome)} leading-[1.2] text-white hover:brightness-115 ` +
          'active:translate-y-px motion-reduce:active:translate-y-0 ' +
          (filter === 'featured' ? 'items-center gap-3 px-3.5' : 'flex-col items-center justify-center')
        }
      >
        <span className="font-baloo-2 font-extrabold text-[16px]">#{caseNumber}</span>
        {filter === 'featured' && <span className="mr-auto text-[13px] truncate">{formatWeek(sunday)}</span>}
        <span className={`font-bold text-[11px] ${colour}`}>{status}</span>
      </Link>
    );
  };

  return (
    <Panel card className="flex-1 min-w-0 flex flex-col gap-2 p-3.5 min-[90rem]:p-[18px]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-baloo-2 font-extrabold text-[22px] min-[90rem]:text-[24px] leading-[1.2] whitespace-nowrap">{formatMonth(month)}</h2>
        <span className="text-[12px] text-muted">{summary.join(' · ')}</span>
      </div>
      <div aria-hidden="true" className={`${GRID} ${COLUMNS[filter]} pb-0.5 font-semibold text-[12px] text-center text-dim`}>
        {WEEKDAYS.map((name) => (
          <span key={name}>{filter !== 'featured' && name}</span>
        ))}
        <span className="text-[#c9b2f5]">{filter !== 'daily' && 'Case'}</span>
      </div>
      <div className={`${GRID} ${COLUMNS[filter]}`}>
        {getMonthWeeks(month).flatMap((sunday) => [
          ...Array.from({ length: 7 }, (_, i) => renderDay(sunday + i)),
          renderCase(sunday),
        ])}
      </div>
    </Panel>
  );
}

const CONTROL =
  'flex items-center justify-center h-11 border-2 cursor-pointer touch-manipulation active:translate-y-px motion-reduce:active:translate-y-0';

interface ArchiveMonthsProps extends ArchiveViewProps {
  /** The later of the two months. Null is the current one. */
  month: number | null;
  onMonthChange: (month: number | null) => void;
  /** What stands below the calendars. */
  children: ReactNode;
}

/** The archive's calendar from 1024px: two months, side by side from 1280px and stacked below that. */
export default function ArchiveMonths({ month, onMonthChange, children, ...view }: ArchiveMonthsProps) {
  const newest = monthOf(view.lastDay);
  const current = monthOf(view.today);
  const right = month ?? current;
  const left = right - 1;
  const show = (next: number) => onMonthChange(next === current ? null : Math.max(1, next));

  const arrow = (label: string, next: number, disabled: boolean, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => show(next)}
      className={`${CONTROL} w-11 rounded-xl border-line bg-panel hover:bg-hover disabled:opacity-40 disabled:pointer-events-none`}
    >
      {icon}
    </button>
  );

  return (
    <main className="flex-1 min-w-0 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex gap-2">
          {arrow('Earlier months', right - 1, left <= 0, <ChevronLeft size={20} />)}
          {arrow('Later months', right + 1, right >= newest, <ChevronRight size={20} />)}
        </div>
        {/* The two calendars have their names too, so a narrow window can do without this */}
        <p aria-live="polite" className="max-[90rem]:sr-only font-baloo-2 font-bold text-[20px] leading-none">
          {formatMonth(left, right % 12 === 1 ? undefined : { month: 'long' })} – {formatMonth(right)}
        </p>
        <div role="group" aria-label="Jump to a month" className="flex flex-wrap gap-0.5 xl:gap-1 ml-auto">
          {getMonthShortcuts(right, newest).map((shortcut) => {
            const isOn = shortcut === left || shortcut === right;
            // Only the months that belong to another year say which
            const isOtherYear = Math.floor((shortcut - 1) / 12) !== Math.floor((right - 1) / 12);
            return (
              <button
                key={shortcut}
                type="button"
                aria-pressed={isOn}
                aria-label={formatMonth(shortcut)}
                onClick={() => show(shortcut)}
                className={
                  `${CONTROL} min-w-9 xl:min-w-10 px-1 rounded-lg font-semibold text-[13px] ` +
                  (isOn ? 'border-line bg-quiet text-white' : 'border-transparent text-muted hover:bg-hover')
                }
              >
                {formatMonth(shortcut, { month: 'short' })}
                {isOtherYear && ` ’${formatMonth(shortcut, { year: '2-digit' })}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stacked, the later month comes first */}
      <div className="flex flex-col-reverse xl:flex-row xl:items-start justify-end gap-4 min-[90rem]:gap-5">
        <Month key={left} month={left} {...view} />
        <Month key={right} month={right} {...view} />
      </div>
      {children}
    </main>
  );
}
