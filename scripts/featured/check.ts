/**
 * Checks the puzzle files and image folders. It reads only: no upload, no database, no changes.
 *
 *   pnpm featured:check all      every puzzle
 *   pnpm featured:check W01      one week
 *   pnpm featured:check c037     one case
 *
 * It exits with 1 when any of the chosen cases isn't ready.
 */
import { getDataDir } from './dataDir';
import { loadPuzzles, PuzzleFileError, selectCases } from './loadPuzzles';
import { formatReport } from './report';

try {
  const which = process.argv[2];
  if (!which) throw new PuzzleFileError('Say what to check: a week (W01), a case (c037) or all.');
  const dataDir = getDataDir();
  console.log(`Reading ${dataDir}\n`);
  const { cases, warnings } = loadPuzzles(dataDir);
  const chosen = selectCases(cases, which);
  console.log(formatReport(chosen, chosen === cases ? warnings : []));
  if (!chosen.every((item) => item.ready)) process.exitCode = 1;
} catch (error) {
  if (!(error instanceof PuzzleFileError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
