import { SYSTEM_NAMES, SCAN_NAMES, type Filters, type SystemFilter } from './systems';

/** A friend match as the page and the server talk about it (ANATOMY_PLAN.md §8). */

export type MatchGame = 'battle' | 'blitz';
export const BATTLE_LENGTHS = [5, 10, 15, 20];
export const BATTLE_SECONDS = [5, 7, 10];
export const BLITZ_SECONDS = 60;
/** More than anyone answers in a minute. */
export const BLITZ_LENGTH = 80;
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
  friend_left: boolean;
  /** Milliseconds until the structure that is next, or since the one that is on when negative. Null before the start. */
  starts_in: number | null;
  is_longer: boolean;
  /** Battle: who got each structure that is over. 0 is nobody. */
  winners: (0 | 1 | 2)[];
  /** Blitz: how many each player has right. */
  scores: [number, number];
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
  | { action: 'create'; game: MatchGame; seconds: number; marks: string[]; filters: string; after?: string }
  | { action: 'join' | 'start' | 'look'; code: string }
  | { action: 'claim'; code: string; round: number; mark: string; ms: number; typed: string }
  | { action: 'typing'; code: string; round: number }
  | { action: 'score' | 'done'; code: string; picks: Picked[] }
);

/** Each player's points. */
export const pointsOf = ({ game, winners, scores }: Pick<MatchState, 'game' | 'winners' | 'scores'>): [number, number] =>
  game === 'blitz' ? scores : [winners.filter((winner) => winner === 1).length, winners.filter((winner) => winner === 2).length];

export const filterText = ({ system, scan, level }: Filters) => `${system}.${scan}.${level}`;
export function readFilters(text: string): Filters | null {
  const [system, scan, level] = text.split('.');
  if (!Object.hasOwn(SYSTEM_NAMES, system) || !(scan === 'any' || Object.hasOwn(SCAN_NAMES, scan)) || !['0', '1', '2'].includes(level)) return null;
  return { system: system as SystemFilter, scan: scan as Filters['scan'], level: Number(level) as Filters['level'] };
}

/** The version in a match on the library of this computer, which has none. */
export const NO_VERSION = '000000000000';
