/**
 * The organ systems of the daily puzzles, from organ_systems.csv in FEATURED_DATA_DIR (plan §10.2).
 *
 *   pnpm archive:systems check [--live]     compares the file with the database, changes nothing
 *   pnpm archive:systems load [--live]      makes the puzzle_systems table the same as the file
 *
 * `load` shows what will change and asks first. It writes to puzzle_systems only.
 */
import { getDayNumber } from '@/lib/gameLogic';
import { confirm, openDatabase, readArguments, run } from '../featured/cli';
import { getDataDir } from '../featured/dataDir';
import { PuzzleFileError } from '../featured/loadPuzzles';
import { planSystems, readSystemsFile, SYSTEMS_FILE, type DailyPuzzle, type SystemRow } from './organSystems';
import { createSystemsDatabase } from './systemsDatabase';

function show(title: string, lines: string[]) {
  if (lines.length > 0) console.log(`\n${title}\n${lines.map((line) => `  ${line}`).join('\n')}`);
}

const nameOf = ({ puzzleNumber, answer }: DailyPuzzle) => `Puzzle ${puzzleNumber}: ${answer}`;
const rowName = ({ puzzle_number, system }: SystemRow) => `Puzzle ${puzzle_number}: ${system}`;

void run(async () => {
  const { live, which: action } = readArguments();
  if (action !== 'check' && action !== 'load') throw new PuzzleFileError('Say what to do: check or load.');

  const { entries, mistakes } = readSystemsFile(getDataDir());
  const db = createSystemsDatabase(await openDatabase(live));
  const { mismatches, missingPast, missingUpcoming, add, remove } = planSystems(entries, await db.readPuzzles(), await db.readSystems(), getDayNumber());

  show(`MISTAKES in ${SYSTEMS_FILE}:`, mistakes);
  show('DIFFERENT PUZZLE, so not loaded:', mismatches);
  show('PAST PUZZLES WITH NO SYSTEM:', missingPast.map(nameOf));
  show('Upcoming puzzles with no system:', missingUpcoming.map(nameOf));
  show('To remove, because the file no longer gives them:', remove.map(rowName));
  if (mistakes.length + mismatches.length + missingPast.length > 0) process.exitCode = 1;

  console.log(`\n${entries.length} puzzles read. To add: ${add.length}. To remove: ${remove.length}.`);
  if (action === 'check') return;
  if (mistakes.length > 0) throw new PuzzleFileError(`Correct ${SYSTEMS_FILE} first. Nothing was changed.`);
  if (add.length + remove.length === 0) return console.log('Nothing to change.');
  if (!(await confirm('\nSave this?'))) return console.log('Nothing was changed.');

  // If this stops halfway, running it again finishes the job.
  if (add.length > 0) await db.addSystems(add);
  for (const row of remove) await db.removeSystem(row);
  console.log('Saved.');
});
