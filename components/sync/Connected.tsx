'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { winRate } from '@/components/HowYouCompare';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import { useSyncFailed } from '@/hooks/useConnection';
import { useDisplayStatistics } from '@/hooks/useDisplayStatistics';
import { syncAgain, syncNow } from '@/lib/sync/client';
import type { SyncDevice } from '@/lib/sync/saved';
import type { Connection } from '@/lib/sync/state';
import { HiddenCode } from './CodeName';
import GoogleButton from './GoogleButton';
import { Problem } from './Step';
import { timeAgo } from './words';

const CLOCK_MS = 10 * 1000;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel card className="flex flex-col gap-3.5 p-5">
      <h2 className="font-baloo-2 font-extrabold text-[20px] leading-none">{title}</h2>
      {children}
    </Panel>
  );
}

/** When this device last heard from the server, or that it can't reach it. */
function SyncStatus({ syncedAt, now }: { syncedAt: number; now: number }) {
  const hasFailed = useSyncFailed();
  const [isTrying, setIsTrying] = useState(false);
  const tryAgain = async () => {
    if (isTrying) return;
    setIsTrying(true);
    await syncAgain();
    setIsTrying(false);
  };
  return (
    <div className="flex flex-col items-center gap-3 -mt-2.5 text-center">
      <p role="status" className={`text-[16px] leading-[1.5] text-balance ${hasFailed ? 'text-[#ffb4ab]' : 'text-muted'}`}>
        {hasFailed ? 'Can’t reach the server. Your games are safe on this device and will sync later.' : `Synced ${timeAgo(syncedAt, now)}`}
      </p>
      {hasFailed && (
        <Button variant="quiet" aria-disabled={isTrying} onClick={tryAgain}>
          {isTrying ? 'Trying…' : 'Try again'}
        </Button>
      )}
    </div>
  );
}

export type ConnectedAction = 'rename' | 'replace' | 'add-code' | 'disconnect' | 'delete' | { remove: SyncDevice };

interface ConnectedProps {
  connection: Connection;
  hasGoogle: boolean;
  isBusy: boolean;
  problem: string | null;
  onAction: (action: ConnectedAction) => void;
  onGoogle: () => void;
}

export default function Connected({ connection, hasGoogle, isBusy, problem, onAction, onGoogle }: ConnectedProps) {
  const stats = useDisplayStatistics();
  const { codeName, googleHint, devices } = connection.saved;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void syncNow();
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <SyncStatus syncedAt={connection.syncedAt} now={now} />

      <Panel card className="flex flex-col gap-4 px-3 py-5">
        <h2 className="text-center font-baloo-2 font-bold text-[16px] leading-none text-muted">All your devices together</h2>
        <StatRow
          stats={[
            { label: 'Played', value: stats.gamesPlayed },
            { label: 'Win %', value: winRate(stats) },
            { label: 'Streak', value: stats.currentStreak },
            { label: 'Max Streak', value: stats.maxStreak },
          ]}
        />
      </Panel>

      {googleHint && (
        <Section title="Your Google account">
          <p className="font-semibold text-[16px] leading-[1.35] break-words">{googleHint}</p>
          <p className="text-[14px] leading-[1.5] text-muted">To connect another device, continue with Google there.</p>
        </Section>
      )}
      {hasGoogle && !googleHint && (
        <Section title="Add Google">
          <p id="google-help" className="text-[14px] leading-[1.5] text-muted">
            Then you can still open your progress if you lose your code. We keep only a shortened address, such as k•••@gmail.com.
          </p>
          <div>
            <GoogleButton className="w-full" isBusy={isBusy} aria-describedby="google-help" onClick={onGoogle} />
            <Problem>{problem}</Problem>
          </div>
        </Section>
      )}

      {codeName ? (
        <Section title="Your sync code">
          <HiddenCode name={codeName} />
          <p className="text-[14px] leading-[1.5] text-muted">
            Type it on another device to connect that one. If you’ve lost it, make a new one here.
            {!googleHint && ' Without the code or a connected device, nobody can open your progress, not even us.'}
          </p>
          {/* Halves where both texts fit. On a very narrow phone each is as wide as its text needs */}
          <div className="flex flex-wrap gap-3">
            <Button variant="quiet" className="flex-1" onClick={() => onAction('rename')}>
              Change
            </Button>
            <Button variant="quiet" className="flex-1" onClick={() => onAction('replace')}>
              Make a new code
            </Button>
          </div>
        </Section>
      ) : (
        <Section title="Add a sync code">
          <p className="text-[14px] leading-[1.5] text-muted">It connects a device without signing in to Google there, such as a shared computer.</p>
          <Button variant="quiet" onClick={() => onAction('add-code')}>
            Create a code
          </Button>
        </Section>
      )}

      <Section title="Your devices">
        <ul className="flex flex-col">
          {devices.map((device) => (
            <li key={device.id} className="flex items-center justify-between gap-3 min-h-[60px] py-1.5 not-first:border-t-2 border-line">
              <div className="min-w-0">
                <p className="font-semibold text-[16px] leading-[1.35] break-words">{device.name}</p>
                <p className="text-[14px] leading-[1.35] text-muted">{device.isThis ? 'This device' : `Last seen ${timeAgo(device.lastSeenAt, now)}`}</p>
              </div>
              {!device.isThis && (
                <Button size="sm" variant="quiet" aria-label={`Remove ${device.name}`} onClick={() => onAction({ remove: device })}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <div className="flex flex-col items-center gap-2">
        <Button size="lg" variant="quiet" className="w-full" onClick={() => onAction('disconnect')}>
          Disconnect this device
        </Button>
        <button
          type="button"
          onClick={() => onAction('delete')}
          className="min-h-11 px-3 rounded-xl text-[15px] text-[#ffb4ab] underline underline-offset-4 cursor-pointer touch-manipulation"
        >
          Delete saved progress
        </button>
      </div>
    </>
  );
}
