import type { ReactNode } from 'react';
import Link from 'next/link';
import { formatDay, type Outcome } from '@/lib/archive';

interface DayTileProps {
  day: number;
  today: number;
  outcome: Outcome | undefined;
  className: string;
  children: ReactNode;
}

/** A past daily in its result's colour, leading to its puzzle. Today's leads to the daily page. */
export default function DayTile({ day, today, outcome, className, children }: DayTileProps) {
  const isToday = day === today;
  const status = !outcome ? 'not played' : outcome.won ? 'won' : 'lost';
  const fill = !outcome ? 'bg-panel' : outcome.won ? 'bg-success' : 'bg-error';
  const border = isToday ? 'border-amber' : !outcome ? 'border-line' : outcome.won ? 'border-success' : 'border-error';
  const date = formatDay(day, { month: 'long', day: 'numeric', year: 'numeric' });

  return (
    <Link
      href={isToday ? '/' : `/archive/${day}`}
      prefetch={false}
      aria-label={`Day ${day + 1}, ${isToday ? 'today' : date}, ${status}`}
      className={
        'flex flex-col items-center justify-center border-2 font-baloo-2 font-bold leading-[1.2] text-white touch-manipulation ' +
        `hover:brightness-115 active:translate-y-px motion-reduce:active:translate-y-0 ${fill} ${border} ${className}`
      }
    >
      {children}
    </Link>
  );
}
