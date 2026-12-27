import type { AnatomyLibrary, AnatomyMark, AnatomyScan, AnatomySet, AnatomyStructure, ReviewScan } from '@/types/anatomy';
import { dataUrl } from './dataUrl';
import { makeJudge, type Judge, type Judgement } from './judge';
import { isInSystem, type Filters } from './systems';

/** The library, ready to play with: quick to look things up in, and able to judge an answer. */
export interface Library {
  /** Where its files are: the image storage, or this computer in development. */
  base: string;
  /** Null for the one in development, about which nothing is sent. */
  version: string | null;
  /** The ones the games ask. */
  marks: AnatomyMark[];
  /** Also those that only Review mode names. */
  named: AnatomyMark[];
  sets: AnatomySet[];
  structures: Map<string, AnatomyStructure>;
  scans: Map<string, AnatomyScan>;
  judge: Judge;
  /** The scans to pick from in Review mode. */
  review: ReviewScan[];
}

export function prepareLibrary({ structures, sets, scans, marks, review }: AnatomyLibrary, { base, path, takenOut = [], plain = [] }: LibrarySource): Library {
  const isPlain = new Set(plain);
  const named = marks.filter(({ id }) => !takenOut.includes(id)).map((mark) => (isPlain.has(mark.id) ? { ...mark, plain: true } : mark));
  return {
    base,
    version: path.match(/([0-9a-f]{12})\.json$/)?.[1] ?? null,
    marks: named.filter(({ ask }) => ask !== false),
    named,
    sets,
    structures: new Map(structures.map((structure) => [structure.id, structure])),
    scans: new Map(scans.map((scan) => [scan.id, scan])),
    judge: makeJudge(structures),
    review,
  };
}

export interface LibrarySource {
  base: string;
  /** The library's name in the storage, such as `anatomy/library/abc.json`. */
  path: string;
  /** Marks that turned out to be bad, by id. */
  takenOut?: string[];
  /** Marks whose highlight isn't shown, by id. */
  plain?: string[];
  /** Playing a friend is turned off in `anatomy_library`. */
  isFriendOff?: boolean;
}

export async function loadLibrary(source: LibrarySource): Promise<Library> {
  const { base, path } = source;
  const response = await fetch(dataUrl(base, path));
  if (!response.ok) throw new Error(`The library couldn't be loaded: ${response.status}`);
  return prepareLibrary(await response.json(), source);
}

/** Judges a typed answer to a question. Naming something else that the arrow lies on is fair, and gets another try. */
export function judgeAnswer(library: Library, { structure, parts = [], near = [] }: AnatomyMark, typed: string): Judgement {
  const judged = library.judge(structure, typed);
  if (judged.result === 'right' || judged.result === 'empty') return judged;
  const isNamed = (id: string) => library.judge(id, typed).result === 'right';
  const part = parts.find(isNamed);
  if (part) return { result: 'close', why: 'part', hint: 'inside', matched: library.structures.get(part)!.name };
  const other = judged.result === 'wrong' ? near.find(isNamed) : undefined;
  return other ? { result: 'close', why: 'near', hint: 'place', matched: library.structures.get(other)!.name } : judged;
}

export const structureOf = (library: Library, mark: AnatomyMark): AnatomyStructure => library.structures.get(mark.structure)!;

/** The marks that fit the filters. Each level includes the ones below it. */
export function findMarks(library: Library, { system, scan, level }: Filters): AnatomyMark[] {
  return library.marks.filter((mark) => {
    const structure = structureOf(library, mark);
    return (
      isInSystem(structure, system) &&
      (structure.level ?? 0) <= level &&
      (scan === 'any' || library.scans.get(mark.scan)!.type === scan)
    );
  });
}

/** A choice stays gray below this many structures, because a game would repeat itself too soon (ANATOMY_PLAN.md §3). */
export const MIN_STRUCTURES = 12;

export const countStructures = (marks: AnatomyMark[]) => new Set(marks.map((mark) => mark.structure)).size;

export const canPlay = (library: Library, filters: Filters) => countStructures(findMarks(library, filters)) >= MIN_STRUCTURES;
