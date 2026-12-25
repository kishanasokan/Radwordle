import type { AnatomyMark, AnatomySet, AnatomyStop } from '@/types/anatomy';
import { findMarks, type Library } from './library';
import type { Session } from './session';
import { isGroupIn, type Filters } from './systems';

/**
 * A set of structures in Learn (ANATOMY_PLAN.md §3). The game stays on one scan and moves through it from
 * structure to structure, so a player learns how they lie next to each other.
 */

/** A set is only shown when a scan has at least this many of its structures under the filters. */
const MIN_IN_SET = 3;
/** More images than this at once would take too long to download. */
const MAX_IMAGES = 80;

/** The marks of a set that fit the scan type and the difficulty. */
export const marksInSet = (library: Library, set: AnatomySet, filters: Filters): AnatomyMark[] => pickMarks(marksForSets(library, filters), set);

/** Whatever the body system, because a set such as Shoulder has bones, muscles and nerves. */
const marksForSets = (library: Library, filters: Filters) => findMarks(library, { ...filters, system: 'all' });

function pickMarks(marks: AnatomyMark[], { structures }: AnatomySet): AnatomyMark[] {
  const own = new Set(structures);
  return marks.filter(({ structure }) => own.has(structure));
}

/** The sets of a choice in the Body system filter that have a scan to learn them on, with their structures. */
export function findSets(library: Library, filters: Filters): { set: AnatomySet; structures: string[] }[] {
  const all = marksForSets(library, filters);
  return library.sets
    .filter(({ group }) => isGroupIn(group, filters.system))
    .map((set) => ({ set, marks: pickMarks(all, set) }))
    .filter(({ marks }) => canLearn(marks))
    .map(({ set, marks }) => ({ set, structures: [...new Set(marks.map(({ structure }) => structure))] }));
}

function canLearn(marks: AnatomyMark[]): boolean {
  const onScan = new Map<string, Set<string>>();
  for (const { scan, structure } of marks) onScan.set(scan, (onScan.get(scan) ?? new Set()).add(structure));
  return [...onScan.values()].some(({ size }) => size >= MIN_IN_SET);
}

/** Whether two questions show the same images, so that the viewer can stay where it is. */
export const isSameStack = (a: AnatomyMark, b: AnatomyMark) => a.scan === b.scan && a.from === b.from && a.to === b.to;

/** Where the structures of a set are in the scan on screen, and how the player did. */
export function stopsOf({ set, pool, mark, log, isAnswered }: Session): AnatomyStop[] {
  if (!set) return [];
  const results = new Map(log.map((answered) => [answered.mark.id, answered.result]));
  return pool
    .filter((other) => isSameStack(other, mark))
    .map(({ id, image }) => {
      const result = results.get(id);
      const state = id === mark.id && !isAnswered ? 'now' : !result ? 'next' : result === 'wrong' ? 'wrong' : 'right';
      return { id, image, state };
    });
}

/**
 * Puts marks of one scan together, in scroll order. Each group shares the images of all its marks. The storage
 * only has images that some question shows, so a gap between them starts a new group.
 */
function toStacks(library: Library, marks: AnatomyMark[]): AnatomyMark[][] {
  const { scan } = marks[0];
  // The images of an ultrasound or X-ray are separate pictures, not neighbours
  const isStack = ['ct', 'mr'].includes(library.scans.get(scan)!.type);
  const stored = new Set(library.marks.filter((mark) => mark.scan === scan).flatMap(({ from, to }) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
  const stacks: AnatomyMark[][] = [];
  let [from, to] = [0, -1];
  for (const mark of [...marks].sort((a, b) => a.image - b.image)) {
    const [start, end] = [Math.min(from, mark.from), Math.max(to, mark.to)];
    const isNear = isStack
      ? end - start < MAX_IMAGES && Array.from({ length: end - start + 1 }, (_, i) => start + i).every((image) => stored.has(image))
      : mark.image === from;
    if (stacks.length > 0 && isNear) {
      stacks.at(-1)!.push(mark);
      [from, to] = [start, end];
    } else {
      stacks.push([mark]);
      [from, to] = [mark.from, mark.to];
    }
    stacks[stacks.length - 1] = stacks.at(-1)!.map((other) => ({ ...other, from, to }));
  }
  return stacks;
}

/**
 * The questions of one game with a set: each structure once. The scan with the most of them comes first, and
 * others only add what it doesn't show. Marks from earlier games count half, so the next game takes other scans.
 *
 * @param shown ids of the marks that came up before
 */
export function planSet(library: Library, marks: AnatomyMark[], shown: string[]): AnatomyMark[] {
  const isShown = new Set(shown);
  const scans = [...new Set(marks.map(({ scan }) => scan))];
  const stacks = scans.flatMap((scan) => toStacks(library, marks.filter((mark) => mark.scan === scan)));
  const asked = new Set<string>();
  const plan: AnatomyMark[] = [];
  /** What a stack would add, each structure once. */
  const fresh = (stack: AnatomyMark[]) => {
    const own = new Set<string>();
    return stack.filter(({ structure }) => !asked.has(structure) && !own.has(structure) && own.add(structure));
  };
  const worth = (stack: AnatomyMark[]) => fresh(stack).reduce((sum, { id }) => sum + (isShown.has(id) ? 0.5 : 1), 0);
  for (;;) {
    const best = stacks.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    const next = fresh(best);
    if (next.length === 0) return plan;
    plan.push(...next);
    next.forEach(({ structure }) => asked.add(structure));
  }
}
