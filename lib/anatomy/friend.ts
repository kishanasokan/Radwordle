import { findMarks, type Library } from './library';
import { BLITZ_PER_SECOND, filterText, type MatchAnswer, type MatchGame, type MatchRequest, type MatchState } from './match';
import { drawMatch } from './questions';
import { getDeviceCode, getSettings } from './storage';
import type { Filters } from './systems';

/** A friend match, from the page's side (ANATOMY_PLAN.md §8). */

type Distributed<T> = T extends unknown ? Omit<T, 'player'> : never;
export type MatchTurn = Distributed<MatchRequest>;

/** Asks the server. Null when it can't be reached, or has a problem. */
export async function askMatch(turn: MatchTurn): Promise<MatchAnswer | null> {
  try {
    const response = await fetch('/api/anatomy/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...turn, player: getDeviceCode() }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export interface MatchPlan {
  game: MatchGame;
  /** Battle: how many structures. */
  length: number;
  seconds: number;
  filters: Filters;
}

/** @param after the match that is played again, so that both players end up in the same new one */
export function makeMatch(library: Library, { game, length, seconds, filters }: MatchPlan, after?: string) {
  const marks = drawMatch(findMarks(library, filters), game === 'blitz' ? seconds * BLITZ_PER_SECOND : length, getSettings().shown ?? []);
  return askMatch({ action: 'create', game, seconds, marks: marks.map(({ id }) => id), filters: filterText(filters), after, name: getSettings().name ?? '' });
}

/** What the page knows about a match. */
export interface Known {
  state: MatchState;
  /** On this device's clock: when the structure that is on, or Blitz, began or will begin. */
  startsAt: number | null;
  /** How long the answer took that `startsAt` comes from. The quickest one is the most exact. */
  trip: number;
  /** When the newest question to the server was sent. */
  sentAt: number;
}

/** Adds an answer to what is known. Answers can overtake each other, so an older one changes nothing. */
export function learn(known: Known | null, state: MatchState, sentAt: number, now: number): Known {
  const before = known?.state;
  if (before && (state.winners.length < before.winners.length || (before.starts_in !== null && state.starts_in === null) || (before.is_over && !state.is_over) || (before.starts_in === null && state.starts_in === null && sentAt < known.sentAt))) return known;
  const trip = now - sentAt;
  const startsAt = state.starts_in === null ? null : sentAt + trip / 2 + state.starts_in;
  const isSameRound = before && before.starts_in !== null && before.winners.length === state.winners.length;
  if (!isSameRound) return { state, startsAt, trip, sentAt };
  return {
    sentAt,
    state: { ...state, is_longer: state.is_longer || before.is_longer },
    ...(trip < known.trip ? { startsAt, trip } : { startsAt: known.startsAt, trip: known.trip }),
  };
}
