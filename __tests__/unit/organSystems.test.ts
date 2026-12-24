import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ORGAN_SYSTEMS } from '@/lib/organSystems';
import { planSystems, readSystemsFile, type DailyPuzzle, type SystemsEntry } from '@/scripts/archive/organSystems';

const created: string[] = [];

afterEach(() => {
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true });
});

function read(lines: string[], header = 'puzzle_number,date,answer,organ_systems') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'organ-systems-'));
  created.push(dir);
  fs.writeFileSync(path.join(dir, 'organ_systems.csv'), [header, ...lines].join('\n'));
  return readSystemsFile(dir);
}

describe('the ten systems', () => {
  it('are the ones the database accepts', () => {
    const sql = fs.readFileSync('supabase/migrations/20261224030000_puzzle_systems.sql', 'utf8');
    const accepted = sql.match(/check \(system in\s*\(([^)]*)\)/)![1];
    expect([...accepted.matchAll(/'([^']*)'/g)].map((match) => match[1])).toEqual([...ORGAN_SYSTEMS]);
  });
});

describe('reading organ_systems.csv', () => {
  it('keeps every system of a puzzle, the main one first', () => {
    const { entries, mistakes } = read(['1,2025-12-29,Invented alpha,GI', '2,2025-12-30,"Invented beta, late",Head and neck; Chest']);
    expect(mistakes).toEqual([]);
    expect(entries).toEqual([
      { puzzleNumber: 1, answer: 'Invented alpha', systems: ['GI'] },
      { puzzleNumber: 2, answer: 'Invented beta, late', systems: ['Head and neck', 'Chest'] },
    ]);
  });

  it('reports mistakes and leaves those puzzles out', () => {
    const { entries, mistakes } = read(['1,,A,GI; GI', '2,,B,Lungs', '3,,C,', 'x,,D,GI', '5,,E,GI', '5,,E,Chest', '6,,F,gi']);
    expect(mistakes).toEqual([
      'Puzzle 1: has GI more than once.',
      `Puzzle 2: "Lungs" isn't one of ${ORGAN_SYSTEMS.join(', ')}.`,
      'Puzzle 3: has no organ system.',
      'Entry 4: "x" isn\'t a puzzle number.',
      'Puzzle 5: is in the file more than once. Keep one entry with all its systems.',
      `Puzzle 6: "gi" isn't one of ${ORGAN_SYSTEMS.join(', ')}.`,
    ]);
    expect(entries.map((entry) => entry.puzzleNumber)).toEqual([5]);
  });

  it('needs its columns', () => {
    expect(() => read(['1,A'], 'puzzle_number,answer')).toThrow('organ_systems.csv has no column named organ_systems.');
  });
});

describe('comparing with the database', () => {
  const TODAY = 10;
  const entry = (puzzleNumber: number, answer: string, ...systems: SystemsEntry['systems']): SystemsEntry => ({ puzzleNumber, answer, systems });
  const puzzle = (puzzleNumber: number, answer: string, ...days: number[]): DailyPuzzle => ({ puzzleNumber, answer, days });

  it('adds one row per system and ignores capitals and outer spaces in the answer', () => {
    const plan = planSystems([entry(1, 'Invented Alpha', 'Chest', 'Cardiovascular')], [puzzle(1, 'invented alpha ', 3)], [], TODAY);
    expect(plan).toEqual({
      mismatches: [],
      missingPast: [],
      missingUpcoming: [],
      add: [{ puzzle_number: 1, system: 'Chest' }, { puzzle_number: 1, system: 'Cardiovascular' }],
      remove: [],
    });
  });

  it('changes nothing when the same file was loaded before', () => {
    const entries = [entry(1, 'A', 'Chest', 'GI'), entry(2, 'B', 'GI')];
    const puzzles = [puzzle(1, 'A', 1), puzzle(2, 'B', 2)];
    const { add } = planSystems(entries, puzzles, [], TODAY);
    expect(planSystems(entries, puzzles, add, TODAY)).toMatchObject({ add: [], remove: [] });
  });

  it('never loads a renumbered puzzle, and removes what it had', () => {
    const plan = planSystems([entry(1, 'A', 'GI'), entry(9, 'Z', 'GI')], [puzzle(1, 'B', 1)], [{ puzzle_number: 1, system: 'GI' }], TODAY);
    expect(plan.mismatches).toEqual([
      'Puzzle 1: the file says "A", the database says "B".',
      'Puzzle 9: "Z" is in the file, but the database has no puzzle 9.',
    ]);
    expect(plan.add).toEqual([]);
    expect(plan.remove).toEqual([{ puzzle_number: 1, system: 'GI' }]);
    expect(plan.missingPast.map((item) => item.puzzleNumber)).toEqual([1]);
  });

  it('follows a changed system', () => {
    const plan = planSystems([entry(1, 'A', 'GU')], [puzzle(1, 'A', 1)], [{ puzzle_number: 1, system: 'GI' }], TODAY);
    expect(plan.add).toEqual([{ puzzle_number: 1, system: 'GU' }]);
    expect(plan.remove).toEqual([{ puzzle_number: 1, system: 'GI' }]);
  });

  it('lists every past puzzle with no system apart from the upcoming ones', () => {
    const puzzles = [puzzle(1, 'A', 2, TODAY + 5), puzzle(2, 'B', TODAY - 1), puzzle(3, 'C', TODAY), puzzle(4, 'D', TODAY + 1), puzzle(5, 'E')];
    const { missingPast, missingUpcoming } = planSystems([], puzzles, [], TODAY);
    expect(missingPast.map((item) => item.puzzleNumber)).toEqual([1, 2]);
    expect(missingUpcoming.map((item) => item.puzzleNumber)).toEqual([3, 4, 5]);
  });
});
