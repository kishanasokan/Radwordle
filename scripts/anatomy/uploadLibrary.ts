import { mapLimit } from '../featured/mapLimit';
import type { ImageStore, StoreArea } from '../featured/imageStore';
import type { BuiltLibrary } from './buildLibrary';

/** New files in the `anatomy/` folder only. No other part of the storage can be listed or added to. */
export const ANATOMY_AREA: StoreArea = {
  name: 'a Learn Anatomy',
  key: /^anatomy\/([a-z0-9]{6,16}\/[a-f0-9]{8}\/(\d{4}\.webp|[a-z0-9]{6,16}-[a-f0-9]{8}\.json)|library\/[a-f0-9]{12}\.json)$/,
  folder: /^anatomy\/$/,
};

const UPLOADS_AT_ONCE = 8;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Opens a file at the address players will use, and waits a little for a new one to appear there. */
async function checkAddress(address: string, pauses: number[]) {
  for (let attempt = 0; ; attempt++) {
    const answer = await fetch(address).then(
      async (response) => {
        await response.arrayBuffer();
        return response.status === 200 ? null : `status ${response.status}`;
      },
      (error: Error) => error.message,
    );
    if (answer === null) return;
    if (attempt === pauses.length) throw new Error(`${address} doesn't load (${answer}).`);
    await wait(pauses[attempt]);
  }
}

/**
 * Sends the files that aren't there yet, and opens some of every scan's at `base`. The library file goes up
 * last, so an upload that stops halfway never leaves a question without its picture. Running it again
 * continues where it stopped. The game uses the new library only once the database names it.
 */
export async function uploadLibrary({ library, files }: BuiltLibrary, store: ImageStore, base: string, pauses = [1000, 3000, 8000]): Promise<number> {
  const stored = await store.list('anatomy/');
  const keys = [...files.keys()];
  const libraryFile = keys.pop()!;
  const missing = keys.filter((key) => !stored.has(key));
  await mapLimit(missing, UPLOADS_AT_ONCE, async (key) => store.add(key, await files.get(key)!()));

  const samples = library.scans.flatMap(({ folder }) => {
    const own = keys.filter((key) => key.startsWith(`${folder}/`));
    return [own[0], own[Math.floor(own.length / 2)], own[own.length - 1]];
  });
  await mapLimit([...new Set(samples)], UPLOADS_AT_ONCE, (key) => checkAddress(`${base}/${key}`, pauses));

  const isNew = !stored.has(libraryFile);
  if (isNew) await store.add(libraryFile, await files.get(libraryFile)!());
  await checkAddress(`${base}/${libraryFile}`, pauses);
  return missing.length + (isNew ? 1 : 0);
}
