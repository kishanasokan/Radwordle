'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import Button from '@/components/ui/Button';
import StatRow from '@/components/ui/StatRow';
import { useDisplayFeaturedStatistics, useDisplayStatistics } from '@/hooks/useDisplayStatistics';
import { syncNow } from '@/lib/sync/client';
import { connectWithCode, createCode, disconnect, type Failed } from '@/lib/sync/connect';
import { getConnection, subscribeToSync } from '@/lib/sync/state';

type Result = { ok: true; code?: string } | Failed;

function Numbers() {
  const daily = useDisplayStatistics();
  const featured = useDisplayFeaturedStatistics();
  return (
    <StatRow
      stats={[
        { label: 'Played', value: daily.gamesPlayed },
        { label: 'Won', value: daily.gamesWon },
        { label: 'Streak', value: daily.currentStreak },
        { label: 'Max Streak', value: daily.maxStreak },
        { label: 'Featured', value: featured.played },
      ]}
    />
  );
}

export default function SyncTester() {
  // Null on the server, which can't know
  const isConnected = useSyncExternalStore(subscribeToSync, () => getConnection() !== null, () => null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const run = async (done: string, action: () => Promise<Result>) => {
    setIsBusy(true);
    setMessage('…');
    const result = await action();
    setIsBusy(false);
    if (result.ok && result.code) setCode(result.code);
    setMessage(result.ok ? done : `That didn’t work: ${result.reason}`);
  };

  if (isConnected === null) return null;
  return (
    <main className="actual-size mx-auto flex max-w-[460px] flex-col gap-6 px-5 py-10 text-white">
      <h1 className="font-baloo-2 text-[32px] font-extrabold leading-none">Sync, for testing</h1>
      <p data-testid="status">{isConnected ? 'This device is connected' : 'This device isn’t connected'}</p>
      <Numbers />
      <label className="flex flex-col gap-2">
        Code
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          className="rounded-xl border-2 border-line bg-panel px-4 py-3 text-[16px]"
        />
      </label>
      {isConnected ? (
        <>
          <Button disabled={isBusy} onClick={() => run('Up to date (it asks at most once a minute)', async () => ((await syncNow()) ? { ok: true } : { ok: false, reason: 'unreachable' }))}>
            Sync now
          </Button>
          <Button variant="quiet" disabled={isBusy} onClick={() => run('Disconnected', disconnect)}>
            Disconnect
          </Button>
        </>
      ) : (
        <>
          <Button disabled={isBusy} onClick={() => run('Saved. Type this code on your other device', () => createCode('test'))}>
            Save my progress under a new code
          </Button>
          <Button variant="quiet" disabled={isBusy} onClick={() => run('Connected', () => connectWithCode(code, { onlySaved: false }))}>
            Combine them
          </Button>
          <Button variant="quiet" disabled={isBusy} onClick={() => run('Connected', () => connectWithCode(code, { onlySaved: true }))}>
            Use only my saved progress
          </Button>
        </>
      )}
      <p role="status" data-testid="message">{message}</p>
      <p>
        <Link href="/" className="underline">Today’s puzzle</Link> · <Link href="/archive" className="underline">Archive</Link>
      </p>
    </main>
  );
}
