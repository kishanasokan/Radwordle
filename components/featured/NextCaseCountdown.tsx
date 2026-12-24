'use client';

import { useEffect, useState } from 'react';
import { msUntilNextSundayEastern } from '@/lib/gameLogic';

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** "Next case in 02 days 04 hours 09 min 31 sec", until Sunday at midnight US Eastern. */
export default function NextCaseCountdown() {
  const [now, setNow] = useState(() => new Date());

  // Each tick is set for the start of the next second, so none is skipped
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), 1000 - (Date.now() % 1000));
    return () => clearTimeout(timer);
  }, [now]);

  const seconds = Math.ceil(msUntilNextSundayEastern(now) / 1000);
  const parts = [
    { value: Math.floor(seconds / 86400), unit: 'days' },
    { value: Math.floor(seconds / 3600) % 24, unit: 'hours' },
    { value: Math.floor(seconds / 60) % 60, unit: 'min' },
    { value: seconds % 60, unit: 'sec' },
  ];

  return (
    <p role="timer" className="flex items-baseline justify-center gap-3.5 text-[14px] leading-none text-muted">
      <span>Next case in</span>{' '}
      {parts.map(({ value, unit }) => (
        <span key={unit}>
          <strong className="font-baloo-2 font-extrabold text-[20px] leading-none text-white tabular-nums">{twoDigits(value)}</strong> {unit}{' '}
        </span>
      ))}
    </p>
  );
}
