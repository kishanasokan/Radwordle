import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

/**
 * The local folder with the Anatomy files, from ANATOMY_DATA_DIR in the environment or .env.local. Only that
 * one setting is taken from .env.local, because the file also holds the live database's keys.
 */
export function findAnatomyDataDir(): string | null {
  const settings = fs.existsSync('.env.local') ? parseEnv(fs.readFileSync('.env.local', 'utf8')) : {};
  const setting = process.env.ANATOMY_DATA_DIR || settings.ANATOMY_DATA_DIR;
  return setting ? path.resolve(setting.replace(/^~(?=\/|$)/, os.homedir())) : null;
}

/** Where `pnpm anatomy:build` puts a library to play on this computer. */
export const builtDir = (dataDir: string) => path.join(dataDir, 'built');
