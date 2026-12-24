/**
 * Uploads cases: images to Cloudflare R2, then the case to the database, as a draft players can't see.
 *
 *   pnpm featured:upload W01      one week
 *   pnpm featured:upload c037     one case
 *   pnpm featured:upload all      every case that is ready
 *
 * The database is the local one from .env.featured.local. `--live` uses .env.featured.live instead.
 * It is safe to stop and run again: finished work is skipped, and no uploaded image is ever replaced.
 */
import { createCaseDatabase } from './caseDatabase';
import { confirm, openDatabase, readArguments, requireWord, run } from './cli';
import { getDataDir } from './dataDir';
import { createImageStore } from './imageStore';
import { loadPuzzles, PuzzleFileError, selectCases } from './loadPuzzles';
import { formatReport } from './report';
import { getStorageSettings } from './settings';
import { uploadCase, type UploadOutcome } from './uploadCase';

void run(async () => {
  const { live, which } = readArguments();
  if (!which) throw new PuzzleFileError('Say what to upload: a week (W01), a case (c037) or all.');
  const database = await openDatabase(live);
  const storage = getStorageSettings(live);
  console.log(`Images:   ${storage.bucket} at ${storage.endpoint}`);

  const chosen = selectCases(loadPuzzles(getDataDir()).cases, which);
  const ready = chosen.filter((item) => item.ready);
  const notReady = chosen.filter((item) => !item.ready);
  if (ready.length === 0) throw new PuzzleFileError(`${formatReport(notReady)}\n\nNothing to upload yet.`);
  console.log(`Cases:    ${ready.length} ready, ${notReady.length} not ready\n`);
  // With --live the person has just said yes to the live site.
  if (!live && !storage.imageBase) {
    await requireWord('The database is a local one, but the images go to the storage the live site uses, as new files.', 'upload');
  }

  const tools = { db: createCaseDatabase(database), store: createImageStore(storage), imageBase: storage.imageBase, confirm, log: console.log };
  const outcomes: UploadOutcome[] = [];
  for (const item of ready) {
    console.log(`${item.name}  ${item.title}`);
    outcomes.push(await uploadCase(item, tools));
  }

  const count = (outcome: UploadOutcome) => outcomes.filter((value) => value === outcome).length;
  console.log(`\n${count('saved')} saved, ${count('unchanged')} already up to date, ${count('skipped')} left as they were.`);
  if (notReady.length > 0) {
    console.log(`\nNot uploaded, because they aren't ready:\n${formatReport(notReady)}`);
    process.exitCode = 1;
  }
});
