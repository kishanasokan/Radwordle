import { ORGAN_SYSTEMS, type OrganSystem } from '@/lib/organSystems';
import { sameName } from '../featured/checkPuzzle';
import { readCsv } from '../featured/loadPuzzles';

export const SYSTEMS_FILE = 'organ_systems.csv';

/** One puzzle in the file, with every system it involves. */
export interface SystemsEntry {
  puzzleNumber: number;
  answer: string;
  systems: OrganSystem[];
}

/** One row of the puzzle_systems table. */
export interface SystemRow {
  puzzle_number: number;
  system: string;
}

/** A daily puzzle as the database has it, with the days it is scheduled for. */
export interface DailyPuzzle {
  puzzleNumber: number;
  answer: string;
  days: number[];
}

const isSystem = (name: string): name is OrganSystem => (ORGAN_SYSTEMS as readonly string[]).includes(name);

/** Reads organ_systems.csv. An entry with a mistake is described in `mistakes` and left out of `entries`. */
export function readSystemsFile(dataDir: string): { entries: SystemsEntry[]; mistakes: string[] } {
  const entries: SystemsEntry[] = [];
  const mistakes: string[] = [];
  const seen = new Set<number>();

  readCsv(dataDir, SYSTEMS_FILE, ['puzzle_number', 'answer', 'organ_systems']).forEach((row, i) => {
    const puzzleNumber = Number(row.puzzle_number);
    if (!Number.isInteger(puzzleNumber) || puzzleNumber < 1) {
      mistakes.push(`Entry ${i + 1}: "${row.puzzle_number}" isn't a puzzle number.`);
      return;
    }
    const problems: string[] = [];
    if (seen.has(puzzleNumber)) problems.push('is in the file more than once. Keep one entry with all its systems');
    seen.add(puzzleNumber);

    const names = row.organ_systems.split(';').map((name) => name.trim()).filter(Boolean);
    if (names.length === 0) problems.push('has no organ system');
    for (const name of new Set(names)) {
      if (!isSystem(name)) problems.push(`"${name}" isn't one of ${ORGAN_SYSTEMS.join(', ')}`);
      if (names.indexOf(name) !== names.lastIndexOf(name)) problems.push(`has ${name} more than once`);
    }
    mistakes.push(...problems.map((problem) => `Puzzle ${puzzleNumber}: ${problem}.`));
    if (problems.length === 0) entries.push({ puzzleNumber, answer: row.answer, systems: names.filter(isSystem) });
  });
  return { entries, mistakes };
}

export interface SystemsPlan {
  /** Entries whose number and answer belong to different puzzles. They are never loaded. */
  mismatches: string[];
  /** Past dailies that would have no system. */
  missingPast: DailyPuzzle[];
  /** Puzzles that haven't been the daily yet and would have no system. */
  missingUpcoming: DailyPuzzle[];
  /** What makes the table the same as the file. */
  add: SystemRow[];
  remove: SystemRow[];
}

/** Compares the file with the database. An entry counts only when its number and its answer both match. */
export function planSystems(entries: SystemsEntry[], puzzles: DailyPuzzle[], stored: SystemRow[], today: number): SystemsPlan {
  const byNumber = new Map(puzzles.map((puzzle) => [puzzle.puzzleNumber, puzzle]));
  const mismatches: string[] = [];
  const matched = new Set<number>();
  const wanted: SystemRow[] = [];

  for (const { puzzleNumber, answer, systems } of entries) {
    const puzzle = byNumber.get(puzzleNumber);
    if (!puzzle) mismatches.push(`Puzzle ${puzzleNumber}: "${answer}" is in the file, but the database has no puzzle ${puzzleNumber}.`);
    else if (!sameName(puzzle.answer, answer)) mismatches.push(`Puzzle ${puzzleNumber}: the file says "${answer}", the database says "${puzzle.answer}".`);
    else {
      matched.add(puzzleNumber);
      wanted.push(...systems.map((system) => ({ puzzle_number: puzzleNumber, system })));
    }
  }

  const without = puzzles.filter((puzzle) => !matched.has(puzzle.puzzleNumber));
  const isPast = (puzzle: DailyPuzzle) => puzzle.days.some((day) => day < today);
  const notIn = (rows: SystemRow[]) => {
    const keys = new Set(rows.map((row) => `${row.puzzle_number} ${row.system}`));
    return (row: SystemRow) => !keys.has(`${row.puzzle_number} ${row.system}`);
  };
  return {
    mismatches,
    missingPast: without.filter(isPast),
    missingUpcoming: without.filter((puzzle) => !isPast(puzzle)),
    add: wanted.filter(notIn(stored)),
    remove: stored.filter(notIn(wanted)),
  };
}
