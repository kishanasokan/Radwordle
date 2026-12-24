import { CONNECTED_COOKIE, type SavedProgress } from './saved';

/**
 * What this device knows about its connection (FEATURED_PLAN.md §9.6 and §9.9), and the copy of the
 * player's data from before the first one.
 */
const STATE_KEY = 'radiordle_sync_state';
const BACKUP_KEY = 'radiordle_sync_backup';
const PREFIX = 'radiordle_';

/** Turns all of sync off, for the whole site, without losing anything (§9.6). */
export const isSyncOn = () => process.env.NEXT_PUBLIC_SYNC_ENABLED === 'true';

export interface Connection {
  connected: true;
  /** A new one each time the device connects, so that a late answer to an earlier connection is noticed. */
  id: string;
  /** The label under which this device's games are saved. */
  playerHash: string;
  /**
   * The guess time that "Use only my saved progress" left out, in seconds. Below 0 it is what this device had
   * counted before its browser was cleared.
   */
  guessTimeLeftOut: { seconds: number; guesses: number };
  /** Games that were in the play log when the device connected, by logKey(). They came along then, or were left out. */
  settled: string[];
  /** When the server last answered, by this device's clock. */
  syncedAt: number;
  /** The last copy of everything that is saved. */
  saved: SavedProgress;
}

interface NoConnection {
  connected: false;
  /** The server ended the connection, and the player hasn't been told yet. */
  isNews: boolean;
}

type State = Connection | NoConnection;
const NONE: NoConnection = { connected: false, isNews: false };

const isState = (state: Partial<State> | null): state is State =>
  state?.connected === false ||
  (state?.connected === true && typeof state.playerHash === 'string' && Array.isArray(state.saved?.games) && Array.isArray(state.saved.startingPoints));

// Read from storage every time, because another tab can have changed it, but only parsed when it did
let known: { text: string | null; state: State } = { text: null, state: NONE };

function readState(): State {
  let text: string | null;
  try {
    text = localStorage.getItem(STATE_KEY);
  } catch {
    return NONE;
  }
  if (text !== known.text) {
    let state: Partial<State> | null = null;
    try {
      state = JSON.parse(text ?? 'null');
    } catch {}
    known = { text, state: isState(state) ? state : NONE };
  }
  return known.state;
}

/** False when it doesn't fit in the storage. It then lasts until the page closes or another tab saves its own. */
function writeState(state: State): boolean {
  const text = JSON.stringify(state);
  let isSaved = true;
  try {
    localStorage.setItem(STATE_KEY, text);
  } catch {
    isSaved = false;
  }
  known = { text: isSaved ? text : known.text, state };
  notify();
  return isSaved;
}

/** Null while this device isn't connected, or sync is turned off. */
export function getConnection(): Connection | null {
  const state = isSyncOn() ? readState() : NONE;
  return state.connected ? state : null;
}

/**
 * Whether this browser is connected but has lost what the site saved in it. Safari clears that after a week
 * without a visit, and keeps the cookies. A device that was disconnected, or that was stopped while it
 * connected, still has a state.
 */
export function isCleared(): boolean {
  if (!isSyncOn() || getConnection()) return false;
  try {
    return localStorage.getItem(STATE_KEY) === null && document.cookie.split('; ').includes(`${CONNECTED_COOKIE}=1`);
  } catch {
    return false;
  }
}

export const saveConnection = (connection: Connection): boolean => writeState(connection);

/** Forgets the connection and its copy, and nothing else. The device then shows its own numbers again. */
export const forgetConnection = ({ isNews }: { isNews: boolean }) => void writeState({ connected: false, isNews });

/** Whether to tell the player that this device isn't connected any more. */
export function hasDisconnectNews(): boolean {
  const state = isSyncOn() ? readState() : NONE;
  return !state.connected && state.isNews;
}
export const markDisconnectNewsSeen = () => void writeState(NONE);

// ── Telling the page ─────────────────────────────────────────────────────────

let changes = 0;
const listeners = new Set<() => void>();

/** Something that is shown can have changed: a game arrived, or this device connected or disconnected. */
export function notify() {
  changes += 1;
  listeners.forEach((listener) => listener());
}

function onStorage({ key }: StorageEvent) {
  if (key === STATE_KEY) notify();
}

/** For useSyncExternalStore, with getSyncChanges. */
export const getSyncChanges = () => changes;
export function subscribeToSync(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

// ── The copy from before the first connection ────────────────────────────────

/**
 * Copies everything the site has saved here into one new key, before sync writes anything. Returns false
 * when there is no such copy, and then the device must not connect. The site never changes or removes it.
 */
export function hasBackup(): boolean {
  try {
    if (localStorage.getItem(BACKUP_KEY) === null) {
      const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
      const values = Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)]));
      localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: Date.now(), values }));
      const { values: copy } = JSON.parse(localStorage.getItem(BACKUP_KEY)!);
      return keys.every((key) => copy[key] === localStorage.getItem(key));
    }
    return typeof JSON.parse(localStorage.getItem(BACKUP_KEY)!).values === 'object';
  } catch {
    return false;
  }
}
