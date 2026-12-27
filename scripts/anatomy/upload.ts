/**
 * Builds the library from approved marks and adds its new files to the image storage. It never replaces or
 * deletes a file, and it doesn't touch the database, so players see no change.
 *
 *   pnpm anatomy:upload           with the settings in .env.featured.local
 *   pnpm anatomy:upload --live    with .env.featured.live. It asks first
 */
import { IMAGE_BASE } from '@/lib/featuredImages';
import { readArguments, requireWord, run } from '../featured/cli';
import { createImageStore } from '../featured/imageStore';
import { PuzzleFileError } from '../featured/loadPuzzles';
import { getStorageSettings } from '../featured/settings';
import { buildLibrary } from './buildLibrary';
import { openFiles } from './commands';
import { formatReport } from './report';
import { ANATOMY_AREA, uploadLibrary } from './uploadLibrary';

run(async () => {
  const { live, which } = readArguments();
  if (which) throw new PuzzleFileError('This command always takes the whole library.');
  const settings = getStorageSettings(live);
  const { files } = openFiles(false);
  console.log(formatReport(files));
  const built = await buildLibrary(files, (done, total) => console.log(`Scan ${done} of ${total}`));
  console.log(`Library ${built.version}: ${built.files.size} files.`);
  // The local settings normally use the real storage too
  if (!settings.imageBase) await requireWord('New files go into the storage that the live site uses.', 'upload');
  const added = await uploadLibrary(built, createImageStore(settings, ANATOMY_AREA), settings.imageBase ?? IMAGE_BASE);
  console.log(`Added ${added} files. Nothing uses library ${built.version} until the database names it.`);
});
