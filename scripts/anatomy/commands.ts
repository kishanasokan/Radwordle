import { PuzzleFileError } from '../featured/loadPuzzles';
import { toStructure } from './buildLibrary';
import { checkNames } from './checkNames';
import { findAnatomyDataDir } from './dataDir';
import { readAnatomyFiles } from './files';

/** Reads the files that a command works on. `--drafts` also takes marks that nobody has approved yet. */
export function openFiles(drafts: boolean) {
  const dataDir = findAnatomyDataDir();
  if (!dataDir) {
    throw new PuzzleFileError('ANATOMY_DATA_DIR isn\'t set. Add a line to .env.local with the folder that holds names.json and library:\nANATOMY_DATA_DIR="~/path/to/radiordle-anatomy"');
  }
  console.log(`Reading ${dataDir}${drafts ? ', with drafts' : ''}`);
  const files = readAnatomyFiles(dataDir, drafts);
  // Names can only be tried once they are complete
  if (files.problems.length === 0) files.problems.push(...checkNames(files.names.map(toStructure)));
  return { dataDir, files };
}
