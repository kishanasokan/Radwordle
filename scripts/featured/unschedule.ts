/**
 * Takes cases off the schedule and makes them drafts again. Only before their release day.
 *
 *   pnpm featured:unschedule W05 [--live]      or c037, or all
 */
import { getDayNumber } from '@/lib/gameLogic';
import { createCaseDatabase } from './caseDatabase';
import { confirm, openDatabase, readArguments, run } from './cli';
import { getDataDir } from './dataDir';
import { loadPuzzles, PuzzleFileError, selectCases } from './loadPuzzles';
import { codeOf, formatDay, isOut } from './schedulePlan';

void run(async () => {
  const { live, which } = readArguments();
  if (!which) throw new PuzzleFileError('Say what to take off: a week (W05), a case (c037) or all.');
  const db = createCaseDatabase(await openDatabase(live));

  const today = getDayNumber();
  const chosen = new Set(selectCases(loadPuzzles(getDataDir()).cases, which).map((item) => item.catalogN));
  const onSchedule = (await db.readStatuses()).filter((item) => chosen.has(item.catalog_n) && item.status !== 'draft' && item.status !== 'ready');
  const out = onSchedule.filter((item) => isOut(item, today));
  const upcoming = onSchedule.filter((item) => !isOut(item, today));

  console.log('');
  for (const item of out) console.log(`#${item.case_number}  ${codeOf(item)}  ${item.radiopaedia_title}: already out, so it stays.`);
  for (const item of upcoming) console.log(`#${item.case_number}  ${codeOf(item)}  ${item.radiopaedia_title}: ${formatDay(item.release_day!)}`);
  if (upcoming.length === 0) return console.log('Nothing to take off the schedule.');
  if (!(await confirm(`\nTake ${upcoming.length} off the schedule?`))) return console.log('Nothing was changed.');
  await db.unschedule(upcoming.map((item) => item.id), today);
  console.log(`${upcoming.length} back to draft.`);
});
