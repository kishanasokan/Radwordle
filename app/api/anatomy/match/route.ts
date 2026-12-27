import type { NextRequest } from 'next/server';
import { loadLibrary, type Library, type LibrarySource } from '@/lib/anatomy/library';
import { NO_VERSION, type MatchAnswer } from '@/lib/anatomy/match';
import { BadRequest, callAsSite, hashAddress, hashPlayer, siteRoute } from '@/lib/anatomy/server/site';
import { findLibrary } from '@/lib/anatomy/source';
import { IMAGE_BASE } from '@/lib/featuredImages';

/** The database gives a point this long after the first right answer. */
const DECIDED_MS = 350;
const TYPED_LENGTH = 100;

/** The newest and the one before it, for matches that began before an update. */
const KEPT = 2;
const known = new Map<string, Promise<Library>>();

function load(source: LibrarySource, request: NextRequest): Promise<Library> {
  const before = known.get(source.path);
  if (before) return before;
  // In development it comes from this site itself
  const base = source.base.startsWith('/') ? new URL(source.base, request.headers.get('origin')!).toString() : source.base;
  const library = loadLibrary({ ...source, base });
  known.set(source.path, library);
  library.catch(() => known.delete(source.path));
  if (known.size > KEPT) known.delete(known.keys().next().value!);
  return library;
}

/** The library that a new match gets. */
async function getNewest(request: NextRequest): Promise<Library> {
  const source = await findLibrary();
  if (!source) throw new BadRequest();
  return load(source, request);
}

/**
 * The library that a match is played with, to check answers. The page says which, so an update changes nothing
 * for a match that is on, and nothing has to be looked up. The files of older versions stay in the storage.
 */
async function getPlayed(request: NextRequest, version: unknown): Promise<Library> {
  if (typeof version !== 'string' || version === NO_VERSION) return getNewest(request);
  if (!/^[0-9a-f]{12}$/.test(version)) throw new BadRequest();
  return load({ base: IMAGE_BASE, path: `anatomy/library/${version}.json` }, request);
}

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

/** How many of the picks are right. One for each mark. */
function countRight(library: Library, picks: unknown): number {
  if (!Array.isArray(picks) || !picks.every(isStrings)) throw new BadRequest();
  const byMark = new Map(picks.map(([mark, structure]) => [mark, structure]));
  return library.marks.filter(({ id, structure }) => byMark.get(id) === structure).length;
}

/** Everything about a friend match (ANATOMY_PLAN.md §8). The database keeps the time and gives the points. */
export const POST = siteRoute(async (body, request): Promise<MatchAnswer> => {
  const { action, player, code } = body;
  if (typeof player !== 'string' || !/^[\w-]{20,60}$/.test(player)) throw new BadRequest();
  const p_player = hashPlayer(player);

  if (action === 'create') {
    const library = await getNewest(request);
    const isKnown = new Set(library.marks.map(({ id }) => id));
    if (!isStrings(body.marks) || !body.marks.every((id) => isKnown.has(id))) throw new BadRequest();
    return callAsSite('anatomy_match_create', {
      p_player,
      p_address: hashAddress(request),
      p_game: body.game,
      p_seconds: body.seconds,
      p_marks: body.marks,
      p_filters: body.filters,
      p_library: library.version ?? NO_VERSION,
      ...(typeof body.after === 'string' && { p_after: body.after }),
    });
  }

  if (typeof code !== 'string') throw new BadRequest();
  if (action === 'join') return callAsSite('anatomy_match_join', { p_code: code, p_player });
  const turn = (args: Record<string, unknown> = {}) => callAsSite<MatchAnswer>('anatomy_match_turn', { p_code: code, p_player, ...args });

  switch (action) {
    case 'look':
      return turn();
    case 'start':
      return turn({ p_action: 'start' });
    case 'typing':
      return turn({ p_action: 'typing', p_round: body.round });
    case 'claim': {
      const library = await getPlayed(request, body.library);
      const mark = library.marks.find(({ id }) => id === body.mark);
      const isRight = mark && typeof body.typed === 'string' && library.judge(mark.structure, body.typed.slice(0, TYPED_LENGTH)).result === 'right';
      if (!isRight || !Number.isInteger(body.ms)) throw new BadRequest();
      await turn({ p_action: 'claim', p_round: body.round, p_ms: body.ms, p_mark: mark.id });
      // The answer says who got it, so that the page doesn't have to ask again
      await new Promise((resolve) => setTimeout(resolve, DECIDED_MS));
      return turn();
    }
    case 'score':
    case 'done':
      return turn({ p_action: action, p_score: countRight(await getPlayed(request, body.library), body.picks) });
    default:
      throw new BadRequest();
  }
});
