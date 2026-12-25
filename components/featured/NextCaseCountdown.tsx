'use client';

import { useEffect, useState } from 'react';
import { msUntilNextSundayEastern } from '@/lib/gameLogic';

const MINUTE_MS = 60_000;

const count = (value: number, unit: string) => (value > 0 ? `${value} ${unit}${value === 1 ? '' : 's'}` : null);

/** "2 days, 11 hours", and on the last day "11 hours, 5 minutes". */
function timeLeft(ms: number): string {
  const minutes = Math.ceil(ms / MINUTE_MS);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  return [count(days, 'day'), count(hours, 'hour'), days === 0 && count(minutes % 60, 'minute')].filter(Boolean).join(', ');
}

/** "Next case in 2 days, 11 hours", until Sunday at midnight US Eastern. */
export default function NextCaseCountdown() {
  const [now, setNow] = useState(() => new Date());

  // Each update is set for the start of the next minute
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), MINUTE_MS - (Date.now() % MINUTE_MS));
    return () => clearTimeout(timer);
  }, [now]);

  return (
    <p role="timer" className="text-center text-[14px] leading-[1.2] text-muted">
      Next case in {timeLeft(msUntilNextSundayEastern(now))}
    </p>
  );
}
