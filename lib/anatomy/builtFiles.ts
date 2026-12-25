import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Reads a file that `pnpm anatomy:build` made. `anatomy/library/current.json` is the newest library. For development only. */
export async function findBuiltFile(dataDir: string, name: string): Promise<Buffer | null> {
  if (!/^anatomy\/[\w-]+(\/[\w-]+)?(\/[\w-]+)?\.(json|webp)$/.test(name)) return null;
  const built = path.join(/* turbopackIgnore: true */ dataDir.replace(/^~(?=\/|$)/, os.homedir()), 'built');
  try {
    const { version } = JSON.parse(await fs.readFile(path.join(built, 'current.json'), 'utf8'));
    return await fs.readFile(path.join(built, name.replace('library/current.json', `library/${version}.json`)));
  } catch {
    return null;
  }
}
