'use client';

import { useState } from 'react';
import Link from 'next/link';
import { winRate } from '@/components/HowYouCompare';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import { useDisplayStatistics } from '@/hooks/useDisplayStatistics';
import GoogleButton from './GoogleButton';
import { Problem } from './Step';

interface NotConnectedProps {
  hasGoogle: boolean;
  isBusy: boolean;
  problem: string | null;
  onGoogle: () => void;
  onCreate: () => void;
  onCode: (code: string) => void;
}

export default function NotConnected({ hasGoogle, isBusy, problem, onGoogle, onCreate, onCode }: NotConnectedProps) {
  const stats = useDisplayStatistics();
  const [code, setCode] = useState('');
  // What went wrong belongs under what was used
  const [isAboutGoogle, setIsAboutGoogle] = useState(false);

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

      {hasGoogle && (
        <>
          <div>
            <GoogleButton
              className="w-full"
              isBusy={isBusy}
              aria-describedby="google-help"
              onClick={() => {
                setIsAboutGoogle(true);
                onGoogle();
              }}
            />
            <p id="google-help" className="mt-2 text-center text-[14px] leading-[1.5] text-muted text-balance">
              We keep only a shortened address, such as k•••@gmail.com.
            </p>
            <Problem>{isAboutGoogle && problem}</Problem>
          </div>
          <p className="flex items-center gap-3 text-[14px] text-muted before:h-0.5 before:flex-1 before:bg-line after:h-0.5 after:flex-1 after:bg-line">
            or use a sync code
          </p>
        </>
      )}

      <div>
        <Button size="lg" variant={hasGoogle ? 'quiet' : 'amber'} className="w-full" aria-disabled={isBusy} onClick={onCreate}>
          Create a code
        </Button>
        <p className="mt-2 text-center text-[14px] leading-[1.5] text-muted">For your first device. No email needed.</p>
      </div>

      <form
        className="flex flex-col gap-3 pt-5 border-t-2 border-line"
        onSubmit={(event) => {
          event.preventDefault();
          setIsAboutGoogle(false);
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
            {isBusy && !isAboutGoogle ? 'Checking…' : 'Connect'}
          </Button>
        </div>
        <Problem>{!isAboutGoogle && problem}</Problem>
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
