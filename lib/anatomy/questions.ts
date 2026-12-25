import type { AnatomyMark } from '@/types/anatomy';
import { structureOf, type Library } from './library';
import { systemOf } from './systems';

/** Which question comes next, and Blitz's choices (ANATOMY_PLAN.md §3). `random` is only given by tests. */

const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)];

function shuffle<T>(list: T[], random: () => number): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The same structure in another scan waits for up to this many questions. */
const APART = 10;

/** Puts a mark at the end of the ones that were shown. */
export const showMark = (shown: string[], id: string) => [...shown.filter((other) => other !== id), id];

/**
 * Draws the next mark, like a card from a shuffled deck: each one comes up once before any comes back.
 *
 * @param pool the marks that fit the filters, at least one
 * @param shown ids of the marks that came up in this round, oldest first, in every game on this device
 * @returns the mark, and the new list with it at the end
 */
export function drawMark(pool: AnatomyMark[], shown: string[], random = Math.random): { mark: AnatomyMark; shown: string[] } {
  const marks = new Map(pool.map((mark) => [mark.id, mark]));
  const isShown = new Set(shown);
  let left = pool.filter((mark) => !isShown.has(mark.id));
  let rest = shown;
  if (left.length === 0) {
    // A full round. The later half stays out, so a mark returns only after half of the others
    const inPool = shown.filter((id) => marks.has(id));
    const back = new Set(inPool.slice(0, inPool.length - Math.floor(pool.length / 2)));
    rest = shown.filter((id) => !back.has(id));
    left = pool.filter((mark) => back.has(mark.id));
  }

  // From the whole list, because after a full round the ones that are back came up long ago
  const structures = new Set(pool.map((mark) => mark.structure)).size;
  const apart = Math.min(APART, Math.floor(structures / 2));
  const recent = new Set(apart > 0 ? shown.slice(-apart).map((id) => marks.get(id)?.structure) : []);
  const fresh = left.filter((mark) => !recent.has(mark.structure));
  const mark = pick(fresh.length > 0 ? fresh : left, random);
  return { mark, shown: showMark(rest, mark.id) };
}

/**
 * Blitz's four choices, as structure ids in random order. The wrong ones come from the same scan type. Those
 * from the same scan come first, because a name from another part of the body is easy to rule out. A name that
 * would also be right or close is never one of them.
 */
export function makeChoices(library: Library, mark: AnatomyMark, pool: AnatomyMark[], random = Math.random): string[] {
  const answer = structureOf(library, mark);
  const { type } = library.scans.get(mark.scan)!;
  const isSameSystem = (other: AnatomyMark) => systemOf(structureOf(library, other)) === systemOf(answer);
  const sameType = library.marks.filter((other) => library.scans.get(other.scan)!.type === type);
  const inPool = new Set(pool.map((other) => other.id));
  /** Names from the player's own filters first, so that Pre-med doesn't get a Resident's names. */
  const known = sameType.filter((other) => inPool.has(other.id));

  const candidates = [
    known.filter((other) => other.scan === mark.scan && isSameSystem(other)),
    known.filter((other) => other.scan === mark.scan),
    known.filter(isSameSystem),
    known,
    sameType,
    library.marks,
  ];
  const wrong: string[] = [];
  const refused = new Set([answer.id]);
  for (const group of candidates) {
    for (const { structure } of shuffle(group, random)) {
      if (wrong.length === 3) return shuffle([answer.id, ...wrong], random);
      if (refused.has(structure)) continue;
      refused.add(structure);
      const { name, close } = library.structures.get(structure)!;
      const isClose = close.some(([id]) => id === answer.id) || library.judge(answer.id, name).result !== 'wrong';
      if (!isClose) wrong.push(structure);
    }
  }
  return shuffle([answer.id, ...wrong], random);
}
