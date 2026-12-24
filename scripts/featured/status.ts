/**
 * Shows this week's case and the next 8 Sundays, and warns when one of the next 4 is empty. Reads only.
 *
 *   pnpm featured:status [--live]
 */
import { getDayNumber } from '@/lib/gameLogic';
import { createCaseDatabase } from './caseDatabase';
import { openDatabase, readArguments, run } from './cli';
import { describeSundays } from './schedulePlan';

void run(async () => {
  const db = createCaseDatabase(await openDatabase(readArguments().live));
  console.log(`\n${describeSundays(await db.readStatuses(), getDayNumber()).join('\n')}`);
});
