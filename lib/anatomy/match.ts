import { SYSTEM_NAMES, SCAN_NAMES, type Filters, type SystemFilter } from './systems';

/** A friend match as the page and the server talk about it (ANATOMY_PLAN.md §8). */

export type MatchGame = 'battle' | 'blitz';
export const BATTLE_LENGTHS = [5, 10, 15, 20];
export const BATTLE_SECONDS = [5, 7, 10];
export const BLITZ_SECONDS = 60;
/** With a friend, the host picks one of these. */
export const BLITZ_TIMES = [60, 90, 120, 180];
/** How many structures a friend's Blitz has for each second. That is more than anyone answers. */
export const BLITZ_PER_SECOND = 1;
/** Extra time for someone who is still typing. */
export const LONGER_SECONDS = 3;

export interface MatchState {
  status: 'ok';
  code: string;
  game: MatchGame;
  seconds: number;
  /** The marks in order, by id. */
  marks: string[];
  /** As `filterText` writes them. */
  filters: string;
  library: string;
  /** 1 is the host. */
  me: 1 | 2;
  players: 1 | 2;
  /** What each player here wants to be called, or empty. The host first. */
  names: string[];
  is_ready: [boolean, boolean];
  friend_left: boolean;
  /** Milliseconds until the structure that is next, or since the one that is on when negative. Null before the start. */
  starts_in: number | null;
  is_longer: boolean;
  /** Battle: who got each structure that is over. 0 is nobody. */
  winners: (0 | 1 | 2)[];
  /** Blitz: how many each player has right. */
  scores: [number, number];
  /** Wrong answers of each player. Each takes a point away. */
  misses: [number, number];
  is_done: [boolean, boolean];
  is_over: boolean;
  /** The match of whoever pressed Play again first. */
  next: string | null;
}

/** `none`: there is no such match, or no longer. `full`: two others play it, or too many were made from here. `off`: nobody can play a friend now. */
export type MatchProblem = 'none' | 'full' | 'off';
export type MatchAnswer = MatchState | { status: MatchProblem };

/** Blitz: a structure id picked for a mark. */
export type Picked = [mark: string, structure: string];

/** `library` is the version that the match is played with. */
export type MatchRequest = { player: string; library?: string } & (
  | { action: 'create'; game: MatchGame; seconds: number; marks: string[]; filters: string; after?: string; name: string }
  | { action: 'join' | 'name'; code: string; name: string }
  | { action: 'ready'; code: string; isReady: boolean }
  | { action: 'look'; code: string }
  | { action: 'claim'; code: string; round: number; mark: string; ms: number; typed: string }
  /** `misses` is how many there are so far in this match, with this one. */
  | { action: 'miss'; code: string; mark: string; typed: string; misses: number }
  | { action: 'typing'; code: string; round: number }
  | { action: 'score' | 'done'; code: string; picks: Picked[] }
);

type Counted = Pick<MatchState, 'game' | 'winners' | 'scores' | 'misses'>;
/** How many each player named first, or in Blitz has right. */
export const rightOf = ({ game, winners, scores }: Counted): [number, number] =>
  game === 'blitz' ? scores : [winners.filter((winner) => winner === 1).length, winners.filter((winner) => winner === 2).length];

/** Each player's points: one for each right answer, and one less for each wrong one. It can be less than 0. */
export function pointsOf(match: Counted): [number, number] {
  const right = rightOf(match);
  return [right[0] - match.misses[0], right[1] - match.misses[1]];
}

/** Points as text, with a real minus. */
export const pointsText = (points: number) => String(points).replace('-', '−');

export const NAME_LENGTH = 16;
/** A name as it is saved: one line, without anything invisible, and not too long. */
export const cleanName = (name: string) => Array.from(name.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, NAME_LENGTH).join('').trim();

/** What the other player is called on this page. */
export const friendName = ({ names, me }: Pick<MatchState, 'names' | 'me'>) => names[2 - me] || 'Friend';

export const CODE_LENGTH = 6;
/** The code in what someone typed or pasted, which can be the whole link. */
export const readCode = (text: string) => (text.split('/a/').at(-1)!.toUpperCase().match(/[2-9A-HJ-NP-Z]/g) ?? []).slice(0, CODE_LENGTH).join('');

export const filterText = ({ system, scan, level }: Filters) => `${system}.${scan}.${level}`;
export function readFilters(text: string): Filters | null {
  const [system, scan, level] = text.split('.');
  if (!Object.hasOwn(SYSTEM_NAMES, system) || !(scan === 'any' || Object.hasOwn(SCAN_NAMES, scan)) || !['0', '1'].includes(level)) return null;
  return { system: system as SystemFilter, scan: scan as Filters['scan'], level: Number(level) as Filters['level'] };
}

/** The version in a match on the library of this computer, which has none. */
export const NO_VERSION = '000000000000';
