import type { AnatomyLibrary, AnatomyMark, AnatomyScan, AnatomyStructure } from '@/types/anatomy';
import { makeJudge, type Judge } from './judge';
import { isInSystem, type Filters } from './systems';

/** The library, ready to play with: quick to look things up in, and able to judge an answer. */
export interface Library {
  /** Where its files are: the image storage, or this computer in development. */
  base: string;
  marks: AnatomyMark[];
  structures: Map<string, AnatomyStructure>;
  scans: Map<string, AnatomyScan>;
  judge: Judge;
}

export function prepareLibrary({ structures, scans, marks }: AnatomyLibrary, base: string): Library {
  return {
    base,
    marks,
    structures: new Map(structures.map((structure) => [structure.id, structure])),
    scans: new Map(scans.map((scan) => [scan.id, scan])),
    judge: makeJudge(structures),
  };
}

export interface LibrarySource {
  base: string;
  /** The library's name in the storage, such as `anatomy/library/abc.json`. */
  path: string;
}

export async function loadLibrary({ base, path }: LibrarySource): Promise<Library> {
  const response = await fetch(`${base}/${path}`);
  if (!response.ok) throw new Error(`The library couldn't be loaded: ${response.status}`);
  return prepareLibrary(await response.json(), base);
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
