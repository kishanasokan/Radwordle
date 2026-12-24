'use client';

import { useState } from 'react';
import Link from 'next/link';
import { winRate } from '@/components/HowYouCompare';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import { useDisplayStatistics } from '@/hooks/useDisplayStatistics';
import { Problem } from './Step';

interface NotConnectedProps {
  isBusy: boolean;
  problem: string | null;
  onCreate: () => void;
  onCode: (code: string) => void;
}

export default function NotConnected({ isBusy, problem, onCreate, onCode }: NotConnectedProps) {
  const stats = useDisplayStatistics();
  const [code, setCode] = useState('');

  return (
    <>
      <p className="-mt-2.5 text-center text-[16px] leading-[1.5] text-muted text-balance">Keep your streak and stats on every device.</p>

      <Panel card className="flex flex-col gap-4 px-3 py-5">
        <h2 className="text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">This device</h2>
        <StatRow
          stats={[
            { label: 'Played', value: stats.gamesPlayed },
            { label: 'Win %', value: winRate(stats) },
            { label: 'Streak', value: stats.currentStreak },
          ]}
        />
      </Panel>

      <div>
        <Button size="lg" className="w-full" aria-disabled={isBusy} onClick={onCreate}>
          Create a code
        </Button>
        <p className="mt-2 text-center text-[14px] leading-[1.5] text-muted">For your first device. No email needed.</p>
      </div>

      <form
        className="flex flex-col gap-3 pt-5 border-t-2 border-line"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim()) onCode(code);
        }}
      >
        <label htmlFor="sync-code" className="font-baloo-2 font-bold text-[18px] leading-tight">
          I have a code
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            id="sync-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="NAME-XXXX-XXXX-XXXX"
            maxLength={60}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="w-full h-12 px-4 rounded-xl border-2 border-line bg-panel text-[16px] placeholder:text-dim"
          />
          <Button type="submit" size="lg" variant="quiet" aria-disabled={isBusy || !code.trim()} className="sm:min-w-32">
            {isBusy ? 'Checking…' : 'Connect'}
          </Button>
        </div>
        <Problem>{problem}</Problem>
      </form>

      <p className="text-center text-[14px] leading-[1.5] text-muted">
        Saving is optional.{' '}
        <Link href="/privacy" prefetch={false} className="underline underline-offset-2 hover:text-white">
          What we save, and how to delete it
        </Link>
      </p>
    </>
  );
}
