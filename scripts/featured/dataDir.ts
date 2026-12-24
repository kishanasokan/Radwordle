import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { PuzzleFileError } from './loadPuzzles';

/**
 * The local folder with the puzzle files, from FEATURED_DATA_DIR in the environment or .env.local.
 * Only that one setting is taken from .env.local, because the file also holds the live database's keys.
 */
export function getDataDir(): string {
  const settings = fs.existsSync('.env.local') ? parseEnv(fs.readFileSync('.env.local', 'utf8')) : {};
  const setting = process.env.FEATURED_DATA_DIR || settings.FEATURED_DATA_DIR;
  if (!setting) {
    throw new PuzzleFileError('FEATURED_DATA_DIR isn\'t set. Add a line to .env.local with the folder that holds puzzles.json:\nFEATURED_DATA_DIR="~/path/to/radiordle-data"');
  }
  const dataDir = path.resolve(setting.replace(/^~(?=\/|$)/, os.homedir()));
  if (!fs.existsSync(dataDir)) {
    throw new PuzzleFileError(`The folder ${dataDir} isn't there. Correct FEATURED_DATA_DIR in .env.local.`);
  }
  return dataDir;
}
