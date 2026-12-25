'use client';

import Link from 'next/link';
import { winRate } from '@/components/HowYouCompare';
import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import { useDisplayProgress } from '@/hooks/useDisplayStatistics';
import GoogleButton from './GoogleButton';
import OtherGames from './OtherGames';
import { Problem } from './Step';

interface NotConnectedProps {
  isBusy: boolean;
  problem: string | null;
  onGoogle: () => void;
}

export default function NotConnected({ isBusy, problem, onGoogle }: NotConnectedProps) {
  const { daily, archive, featured } = useDisplayProgress();
  return (
    <>
      <p className="-mt-2.5 text-center text-[16px] leading-[1.5] text-muted text-balance">Keep your streak and stats on every device.</p>

      <Panel card className="flex flex-col gap-4 px-3 py-5">
        <h2 className="text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">This device</h2>
        <StatRow
          stats={[
            { label: 'Played', value: daily.gamesPlayed },
            { label: 'Win %', value: winRate(daily) },
            { label: 'Streak', value: daily.currentStreak },
          ]}
        />
        <OtherGames archive={archive} featured={featured} />
      </Panel>

      <div className="relative mt-1 p-4 pt-5 rounded-2xl border-2 border-amber bg-bar">
        <p className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-3 rounded-full bg-amber font-baloo-2 font-bold text-[14px] leading-6 text-ink">Recommended</p>
        <GoogleButton className="w-full" isBusy={isBusy} aria-describedby="google-help" onClick={onGoogle} />
        <Problem>{problem}</Problem>
        <div id="google-help" className="mt-3 flex flex-col gap-2 text-center text-[15px] leading-[1.5] text-balance">
          <p>Everything you’ve played on this device comes along. Nothing here is lost.</p>
          <p className="text-[14px] text-muted">On your other devices, sign in the same way. We keep only a shortened address, such as k•••@gmail.com.</p>
        </div>
      </div>

      <p className="text-center text-[14px] leading-[1.5] text-muted text-balance">
        Syncing is optional. Without it, your games stay on this device.{' '}
        <Link href="/privacy" prefetch={false} className="underline underline-offset-2 hover:text-white">
          What we save, and how to delete it
        </Link>
      </p>
    </>
  );
}
