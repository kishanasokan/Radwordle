/**
 * Builds the library into a folder on this computer, to play it with `pnpm dev:fake`. It sends nothing.
 *
 *   pnpm anatomy:build [--drafts]
 */
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../featured/cli';
import { mapLimit } from '../featured/mapLimit';
import { buildLibrary } from './buildLibrary';
import { openFiles } from './commands';
import { builtDir } from './dataDir';
import { formatReport } from './report';

run(async () => {
  const { dataDir, files } = openFiles(process.argv.includes('--drafts'));
  console.log(formatReport(files));
  const built = await buildLibrary(files, (done, total) => console.log(`Scan ${done} of ${total}`));
  const target = builtDir(dataDir);
  await mapLimit([...built.files], 4, async ([key, make]) => {
    const file = path.join(target, key);
    // A name stands for its contents, so a file that is there is the right one
    if (fs.existsSync(file)) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.part`, await make());
    fs.renameSync(`${file}.part`, file);
  });
  fs.writeFileSync(path.join(target, 'current.json'), JSON.stringify({ version: built.version }));
  console.log(`Built ${built.version}: ${built.files.size} files in ${target}`);
});
