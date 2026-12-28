import { getConnection } from '@/lib/sync/state';
import { cleanName, type Picked } from './match';
import type { DeviceProgress } from './saved';
import type { Game } from './session';
import type { Filters } from './systems';

/**
 * What the device keeps about Learn Anatomy (ANATOMY_PLAN.md §7). These keys are Anatomy's own, and
 * this is the only Anatomy file that writes to the device's storage. Nothing here removes a key.
 */
const COUNTS_KEY = 'radiordle_anatomy_counts';
const BESTS_KEY = 'radiordle_anatomy_bests';
const SETTINGS_KEY = 'radiordle_anatomy_settings';
/** Only with Save progress: what the player's other devices have. */
const SYNCED_KEY = 'radiordle_anatomy_synced';
/** Answers that aren't in the totals of the marks yet. */
const UNSENT_KEY = 'radiordle_anatomy_unsent';

/** The answers so far in a friend's Blitz, in case the page is loaded again. */
const MATCH_KEY = 'radiordle_anatomy_match';

/** Used when the browser blocks storage, so that a visit still adds up. */
const memory = new Map<string, unknown>();

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** An empty record when nothing is saved or it can't be read. */
function read(key: string): Record<string, unknown> {
  if (memory.has(key)) return memory.get(key) as Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

function write(key: string, value: Record<string, unknown>) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

// ── Counts ───────────────────────────────────────────────────────────────────

/** For each structure, how often it was asked and how often the answer was right. */
export type Counts = Record<string, [asked: number, right: number]>;

function toCounts(record: unknown): Counts {
  const counts: Counts = {};
  for (const [id, value] of Object.entries(isRecord(record) ? record : {})) {
    if (Array.isArray(value) && isCount(value[0]) && isCount(value[1])) counts[id] = [value[0], value[1]];
  }
  return counts;
}

/** Adds up the counts of several devices. */
export function sumCounts(all: Counts[]): Counts {
  const sum: Counts = {};
  for (const [id, [asked, right]] of all.flatMap((counts) => Object.entries(counts))) {
    sum[id] = [(sum[id]?.[0] ?? 0) + asked, (sum[id]?.[1] ?? 0) + right];
  }
  return sum;
}

const getOwnCounts = () => toCounts(read(COUNTS_KEY));

/** Everything that counts for the player: of this device, and with Save progress of the others too. */
export const getCounts = (): Counts => sumCounts([getOwnCounts(), getOthers().counts]);

/** Counts one answer. Reads first, because another tab may be playing too. Returns the new `getCounts`. */
export function countAnswer(structure: string, isRight: boolean): Counts {
  const counts = getOwnCounts();
  const [asked, right] = counts[structure] ?? [0, 0];
  counts[structure] = [asked + 1, right + (isRight ? 1 : 0)];
  write(COUNTS_KEY, counts);
  return getCounts();
}

// ── Bests ────────────────────────────────────────────────────────────────────

/** Streak and Blitz have a best for each combination of filters. */
const bestName = (game: Game, { system, scan, level }: Filters) => `${game}.${system}.${scan}.${level}`;

type Bests = DeviceProgress['bests'];
const toBests = (record: unknown): Bests => Object.fromEntries(Object.entries(isRecord(record) ? record : {}).filter(([, best]) => isCount(best))) as Bests;
function highestBests(all: Bests[]): Bests {
  const highest: Bests = {};
  for (const [name, best] of all.flatMap((bests) => Object.entries(bests))) highest[name] = Math.max(highest[name] ?? 0, best);
  return highest;
}

/** The best of all the player's devices. */
export const getBest = (game: Game, filters: Filters): number =>
  highestBests([toBests(read(BESTS_KEY)), getOthers().bests])[bestName(game, filters)] ?? 0;

/** Saves a score if it is the best with these filters. Returns the best. */
export function saveBest(game: Game, filters: Filters, score: number): number {
  const best = getBest(game, filters);
  if (score <= best) return best;
  write(BESTS_KEY, { ...read(BESTS_KEY), [bestName(game, filters)]: score });
  return score;
}

// ── Save progress ────────────────────────────────────────────────────────────

/** What the player's other devices have, or nothing while this device isn't connected. */
function getOthers(): Omit<DeviceProgress, 'isThis'> {
  const connection = getConnection();
  const { connection: id, counts, bests } = connection ? read(SYNCED_KEY) : {};
  // Of an earlier connection, which can have been another account
  if (!connection || id !== connection.id) return { counts: {}, bests: {} };
  return { counts: toCounts(counts), bests: toBests(bests) };
}

/** What this device sends: only its own. */
export const getOwn = () => ({ counts: getOwnCounts(), bests: toBests(read(BESTS_KEY)) });

/**
 * Keeps what the server has. This device's own numbers come back too, and are higher than here when the
 * browser was cleared. A number here never goes down.
 */
export function saveFromServer(connection: string, devices: DeviceProgress[]) {
  const others = devices.filter(({ isThis }) => !isThis);
  write(SYNCED_KEY, {
    connection,
    counts: sumCounts(others.map(({ counts }) => toCounts(counts))),
    bests: highestBests(others.map(({ bests }) => toBests(bests))),
  });

  const saved = devices.find(({ isThis }) => isThis);
  if (!saved) return;
  // Read now, because the player can have gone on during the request
  const own = getOwn();
  const counts = { ...own.counts };
  for (const [id, [asked, right]] of Object.entries(toCounts(saved.counts))) {
    counts[id] = [Math.max(asked, counts[id]?.[0] ?? 0), Math.max(right, counts[id]?.[1] ?? 0)];
  }
  const bests = highestBests([own.bests, toBests(saved.bests)]);
  if (JSON.stringify(counts) !== JSON.stringify(own.counts)) write(COUNTS_KEY, counts);
  if (JSON.stringify(bests) !== JSON.stringify(own.bests)) write(BESTS_KEY, bests);
}

// ── Settings ─────────────────────────────────────────────────────────────────

export interface Settings {
  filters: Filters;
  showHighlight: boolean;
  /** The same in Review mode, where it is on until someone turns it off. */
  showInReview: boolean;
  /** What friends see in a match. */
  name: string;
  /** The marks that came up in this round, oldest first (`drawMark`). */
  shown: string[];
}

export function getSettings(): Partial<Settings> {
  const { filters, showHighlight, showInReview, shown, name } = read(SETTINGS_KEY);
  return {
    ...(isRecord(filters) && typeof filters.system === 'string' && typeof filters.scan === 'string' && [0, 1].includes(filters.level as number) && { filters: filters as unknown as Filters }),
    ...(typeof showHighlight === 'boolean' && { showHighlight }),
    ...(typeof showInReview === 'boolean' && { showInReview }),
    ...(typeof name === 'string' && { name: cleanName(name) }),
    ...(Array.isArray(shown) && { shown: shown.filter((id): id is string => typeof id === 'string') }),
  };
}

export function saveSettings(change: Partial<Settings>) {
  write(SETTINGS_KEY, { ...read(SETTINGS_KEY), ...change });
}

export const savePicks = (code: string, picks: Picked[]) => write(MATCH_KEY, { code, picks });
export function getPicks(code: string): Picked[] {
  const saved = read(MATCH_KEY);
  if (saved.code !== code || !Array.isArray(saved.picks)) return [];
  return saved.picks.filter((pick): pick is Picked => Array.isArray(pick) && pick.length === 2 && pick.every((id) => typeof id === 'string'));
}

/** A random code for this device's reports and friend matches, made with the first one. It says nothing about the player. */
export function getDeviceCode(): string {
  const { device } = read(SETTINGS_KEY);
  if (typeof device === 'string') return device;
  const code = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  write(SETTINGS_KEY, { ...read(SETTINGS_KEY), device: code });
  return code;
}

// ── Totals of the marks ──────────────────────────────────────────────────────

/** For each mark, how often it was answered right and wrong. */
export type Totals = Record<string, [right: number, wrong: number]>;

export const getUnsent = (): Totals => {
  const totals: Totals = {};
  for (const [mark, value] of Object.entries(read(UNSENT_KEY))) {
    if (Array.isArray(value) && isCount(value[0]) && isCount(value[1])) totals[mark] = [value[0], value[1]];
  }
  return totals;
};

export function addToUnsent(mark: string, isRight: boolean) {
  const totals = getUnsent();
  const [right, wrong] = totals[mark] ?? [0, 0];
  write(UNSENT_KEY, { ...totals, [mark]: [right + (isRight ? 1 : 0), wrong + (isRight ? 0 : 1)] });
}

/** Takes off what was sent, and keeps what was answered in the meantime. */
export function removeFromUnsent(sent: Totals) {
  const left = Object.entries(getUnsent()).map(([mark, [right, wrong]]) => [mark, [Math.max(right - (sent[mark]?.[0] ?? 0), 0), Math.max(wrong - (sent[mark]?.[1] ?? 0), 0)]] as const);
  write(UNSENT_KEY, Object.fromEntries(left.filter(([, [right, wrong]]) => right + wrong > 0)));
}
