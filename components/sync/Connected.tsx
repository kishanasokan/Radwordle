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

export type ConnectedAction = 'rename' | 'replace' | 'disconnect' | 'delete' | { remove: SyncDevice };

export default function Connected({ connection, onAction }: { connection: Connection; onAction: (action: ConnectedAction) => void }) {
  const stats = useDisplayStatistics();
  const { codeName, devices } = connection.saved;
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

      {codeName && (
        <Section title="Your sync code">
          <HiddenCode name={codeName} />
          <p className="text-[14px] leading-[1.5] text-muted">
            Type it on another device to connect that one. If you’ve lost it, make a new one here. Without the code or a connected device, nobody can open your progress, not even us.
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
