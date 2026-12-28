'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { winRate } from '@/components/HowYouCompare';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';
import StatRow from '@/components/ui/StatRow';
import { useSyncFailed } from '@/hooks/useConnection';
import { useDisplayProgress } from '@/hooks/useDisplayStatistics';
import { getCounts } from '@/lib/anatomy/storage';
import { syncAnatomy } from '@/lib/anatomy/sync';
import { syncAgain, syncNow } from '@/lib/sync/client';
import type { SyncAccount, SyncDevice } from '@/lib/sync/saved';
import type { Connection } from '@/lib/sync/state';
import OtherGames from './OtherGames';
import { timeAgo } from './words';

const CLOCK_MS = 10 * 1000;
/** One line of a list, with its button at the end. */
const ROW = 'flex items-center justify-between gap-3 min-h-[60px] py-1.5 not-first:border-t-2 border-line';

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

export type ConnectedAction = 'add-account' | 'disconnect' | 'delete' | { remove: SyncDevice } | { removeAccount: SyncAccount };

interface ConnectedProps {
  connection: Connection;
  onAction: (action: ConnectedAction) => void;
}

export default function Connected({ connection, onAction }: ConnectedProps) {
  const { daily, archive, featured } = useDisplayProgress();
  const { accounts, devices } = connection.saved;
  const [now, setNow] = useState(() => Date.now());
  const rightInAnatomy = Object.values(getCounts()).reduce((sum, [, right]) => sum + right, 0);

  useEffect(() => {
    void syncNow();
    void syncAnatomy();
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
            { label: 'Played', value: daily.gamesPlayed },
            { label: 'Win %', value: winRate(daily) },
            { label: 'Streak', value: daily.currentStreak },
            { label: 'Max Streak', value: daily.maxStreak },
          ]}
        />
        <OtherGames archive={archive} featured={featured} />
        {rightInAnatomy > 0 && (
          <p className="text-center text-[15px] leading-[1.4] text-muted">
            Learn Anatomy: {rightInAnatomy.toLocaleString('en-US')} right {rightInAnatomy === 1 ? 'answer' : 'answers'}
          </p>
        )}
      </Panel>

      <Section title={accounts.length > 1 ? 'Your Google accounts' : 'Your Google account'}>
        <ul className="flex flex-col">
          {accounts.map((account) => (
            <li key={account.id} className={accounts.length > 1 ? ROW : undefined}>
              <p className="min-w-0 font-semibold text-[16px] leading-[1.35] break-words">{account.hint}</p>
              {/* The last one can't go: nothing else opens the progress */}
              {accounts.length > 1 && (
                <Button size="sm" variant="quiet" aria-label={`Remove ${account.hint}`} onClick={() => onAction({ removeAccount: account })}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-[14px] leading-[1.5] text-muted">
          To sync another device, continue with Google there and pick {accounts.length > 1 ? 'one of these accounts' : 'this account'}.
        </p>
        <Button variant="quiet" onClick={() => onAction('add-account')}>
          Use another account too
        </Button>
      </Section>

      <Section title="Your devices">
        <ul className="flex flex-col">
          {devices.map((device) => (
            <li key={device.id} className={ROW}>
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
          Stop syncing this device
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
