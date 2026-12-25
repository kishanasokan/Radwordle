import { askServer } from '@/lib/sync/client';
import { getConnection, isSyncOn, notify, subscribeToSync } from '@/lib/sync/state';
import type { DeviceProgress } from './saved';
import { getOwn, saveFromServer } from './storage';

/**
 * Learn Anatomy in Save progress (ANATOMY_PLAN.md §7). A device sends all it has counted so far, never what
 * is new, so nothing is counted twice or lost when a request fails. The game never waits for this, and
 * without a connection nothing is sent.
 */
const AGAIN_MS = 60 * 1000;

/** What the last answer was for: the connection, and what this device had. */
let last = { connection: '', sent: '', at: 0 };
let running: Promise<void> | null = null;

async function exchange() {
  const connection = getConnection();
  if (!connection) return;
  const own = getOwn();
  const sent = JSON.stringify(own);
  const age = Date.now() - last.at;
  if (last.connection === connection.id && last.sent === sent && age >= 0 && age < AGAIN_MS) return;

  const hasOwn = [own.counts, own.bests].some((record) => Object.keys(record).length > 0);
  const reply = hasOwn ? await askServer('POST', 'anatomy', own) : await askServer('GET', 'anatomy');
  const devices = reply?.status === 200 ? (reply.body as { devices?: DeviceProgress[] }).devices : null;
  // Another tab can have connected or disconnected in the meantime
  if (!Array.isArray(devices) || getConnection()?.id !== connection.id) return;
  last = { connection: connection.id, sent, at: Date.now() };
  saveFromServer(connection.id, devices);
  notify();
}

/** Sends what this device has and fetches what the others have, unless nothing changed in the last minute. */
export function syncAnatomy(): Promise<void> {
  // What was answered during a request goes with the next
  if (running) return running.then(syncAnatomy);
  running = exchange().finally(() => {
    running = null;
  });
  return running;
}

/** Keeps the page in step while it is open. Returns a function that stops it. */
export function startAnatomySync(): () => void {
  if (!isSyncOn()) return () => {};
  const sync = () => void syncAnatomy();
  let connection = getConnection()?.id;
  const unsubscribe = subscribeToSync(() => {
    const now = getConnection()?.id;
    if (now === connection) return;
    connection = now;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('online', sync);
  sync();
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('online', sync);
  };
}
