import type { Filters } from './systems';
import type { Game } from './session';

/**
 * What the device keeps about Learn Anatomy (ANATOMY_PLAN.md §7). These three keys are Anatomy's own, and
 * this is the only Anatomy file that writes to the device's storage. Nothing here removes a key.
 */
const COUNTS_KEY = 'radiordle_anatomy_counts';
const BESTS_KEY = 'radiordle_anatomy_bests';
const SETTINGS_KEY = 'radiordle_anatomy_settings';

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

export function getCounts(): Counts {
  const counts: Counts = {};
  for (const [id, value] of Object.entries(read(COUNTS_KEY))) {
    if (Array.isArray(value) && isCount(value[0]) && isCount(value[1])) counts[id] = [value[0], value[1]];
  }
  return counts;
}

/** Counts one answer. Reads first, because another tab may be playing too. */
export function countAnswer(structure: string, isRight: boolean): Counts {
  const counts = getCounts();
  const [asked, right] = counts[structure] ?? [0, 0];
  counts[structure] = [asked + 1, right + (isRight ? 1 : 0)];
  write(COUNTS_KEY, counts);
  return counts;
}

// ── Bests ────────────────────────────────────────────────────────────────────

/** Streak and Blitz have a best for each combination of filters. */
const bestName = (game: Game, { system, scan, level }: Filters) => `${game}.${system}.${scan}.${level}`;

export function getBest(game: Game, filters: Filters): number {
  const best = read(BESTS_KEY)[bestName(game, filters)];
  return isCount(best) ? best : 0;
}

/** Saves a score if it is the best with these filters. Returns the best. */
export function saveBest(game: Game, filters: Filters, score: number): number {
  const best = getBest(game, filters);
  if (score <= best) return best;
  write(BESTS_KEY, { ...read(BESTS_KEY), [bestName(game, filters)]: score });
  return score;
}

// ── Settings ─────────────────────────────────────────────────────────────────

export interface Settings {
  filters: Filters;
  showHighlight: boolean;
  /** The marks that came up in this round, oldest first (`drawMark`). */
  shown: string[];
}

export function getSettings(): Partial<Settings> {
  const { filters, showHighlight, shown } = read(SETTINGS_KEY);
  return {
    ...(isRecord(filters) && typeof filters.system === 'string' && typeof filters.scan === 'string' && [0, 1, 2].includes(filters.level as number) && { filters: filters as unknown as Filters }),
    ...(typeof showHighlight === 'boolean' && { showHighlight }),
    ...(Array.isArray(shown) && { shown: shown.filter((id): id is string => typeof id === 'string') }),
  };
}

export function saveSettings(change: Partial<Settings>) {
  write(SETTINGS_KEY, { ...read(SETTINGS_KEY), ...change });
}
