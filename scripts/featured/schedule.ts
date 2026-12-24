/**
 * Gives every uploaded case its Sunday and number, from its week in puzzles.json.
 *
 *   pnpm featured:schedule --start 2027-01-17 [--live]
 *
 * It shows the list and asks before saving. A case that is already out never moves.
 */
import { getDayNumber } from '@/lib/gameLogic';
import { createCaseDatabase } from './caseDatabase';
import { confirm, openDatabase, readArguments, run } from './cli';
import { getDataDir } from './dataDir';
import { loadPuzzles, PuzzleFileError } from './loadPuzzles';
import { codeOf, formatDay, parseSunday, planSchedule } from './schedulePlan';

const LABELS = { out: 'already out', same: 'no change', new: 'NEW', moved: 'MOVED' };

void run(async () => {
  const { live, values } = readArguments(['start']);
  if (!values.start) throw new PuzzleFileError('Give the Sunday of week 1, such as --start 2027-01-17.');
  const start = parseSunday(values.start);
  const db = createCaseDatabase(await openDatabase(live));

  const { cases } = loadPuzzles(getDataDir());
  const weeks = new Map(cases.flatMap(({ week, catalogN }) => (week !== null && catalogN !== null ? [[catalogN, week] as const] : [])));
  const today = getDayNumber();
  const { rows, left } = planSchedule(await db.readStatuses(), weeks, start, today);

  console.log('');
  for (const { item, week, day, change } of rows) {
    const from = change === 'moved' ? ` from #${item.case_number}, ${formatDay(item.release_day!)}` : '';
    console.log(`${formatDay(day).padEnd(17)}  #${String(week).padEnd(3)} ${codeOf(item)}  ${item.radiopaedia_title}  (${LABELS[change]}${from})`);
  }
  for (const { item, reason } of left) console.log(`NOT SCHEDULED  ${codeOf(item)}  ${item.radiopaedia_title}: ${reason}.`);

  const changes = rows.filter((row) => row.change === 'new' || row.change === 'moved');
  if (changes.length === 0) return console.log('\nNothing to change.');
  const atOnce = changes.some((row) => row.day === today) ? ' One of them is for today, so players can see it at once.' : '';
  if (!(await confirm(`\nSchedule ${changes.length} of these?${atOnce}`))) return console.log('Nothing was changed.');

  // Two cases can't share a Sunday, even for a moment, so the ones that move are taken off first.
  const moved = changes.filter((row) => row.change === 'moved');
  if (moved.length > 0) await db.unschedule(moved.map((row) => row.item.id), today);
  for (const { item, day, week } of changes) await db.schedule(item.id, day, week);
  console.log(`${changes.length} scheduled.`);
});
