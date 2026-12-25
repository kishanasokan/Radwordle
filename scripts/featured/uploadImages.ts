import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { previewPicture, previewUrl, sliceUrl, thumbUrl } from '@/lib/featuredImages';
import { isSkipped } from './checkPuzzle';
import type { ImageStore } from './imageStore';
import type { LoadedCase } from './loadPuzzles';
import { mapLimit } from './mapLimit';
import { makePreview, processPicture, RECIPE, type ProcessedPicture } from './processImages';
import { newToken, readUploadState, writeUploadState, type UploadState } from './uploadState';

const UPLOADS_AT_ONCE = 8;

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

const slugOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'picture';

/** The highest version already used below `folder`, in the storage or in upload.json. 0 when there is none. */
function lastVersion(names: Iterable<string>, folder: RegExp): number {
  let last = 0;
  for (const name of names) last = Math.max(last, Number(name.match(folder)?.[1] ?? 0));
  return last;
}

export interface UploadedImages {
  state: UploadState;
  /** How many files went up in this run. */
  added: number;
}

/**
 * Brings the images of one ready case into the storage. A picture whose images and settings are
 * unchanged keeps its place, and only files that are missing there are sent. Changed pictures go to a new
 * version. `knownToken` is the case's token in the database, for when upload.json is lost.
 */
export async function uploadImages(item: LoadedCase, store: ImageStore, knownToken: string | null): Promise<UploadedImages> {
  const { puzzle, pictures } = item;
  if (!item.ready || !puzzle) throw new Error(`${item.name} isn't ready.`);
  const caseDir = path.dirname(pictures[0].dir!);
  const state = readUploadState(caseDir) ?? { storage_token: knownToken ?? newToken(), pictures: {}, preview: null };
  const caseFolder = `featured/c${String(puzzle.catalog_n).padStart(3, '0')}-${state.storage_token}/`;
  const stored = await store.list(caseFolder);
  const shown = previewPicture(puzzle.series.map((picture) => ({ ...picture, stage_order: picture.stage })))!.picture_no;
  let added = 0;

  const addMissing = async (files: [key: string, body: Buffer][]) => {
    const missing = files.filter(([key]) => !stored.has(key));
    await mapLimit(missing, UPLOADS_AT_ONCE, ([key, body]) => store.add(key, body));
    added += missing.length;
  };

  const processed = new Map<number, ProcessedPicture>();
  const getProcessed = async (pictureNo: number) => {
    const picture = puzzle.series.find((entry) => entry.picture_no === pictureNo)!;
    const { dir, images } = pictures.find((entry) => entry.pictureNo === pictureNo)!;
    const kept = images.flatMap((name, i) => (isSkipped(picture, i + 1) ? [] : [{ file: path.join(dir!, name), position: i + 1 }]));
    const result = processed.get(pictureNo)
      ?? (await processPicture(kept.map(({ file }) => file), kept.map(({ position }) => position), picture.kind, picture.start_slice));
    processed.set(pictureNo, result);
    return result;
  };

  for (const picture of puzzle.series) {
    const number = picture.picture_no;
    const folder = String(number).padStart(2, '0');
    const { dir, images } = pictures.find((entry) => entry.pictureNo === number)!;
    const contents = await mapLimit(images, UPLOADS_AT_ONCE, async (name) => sha256(await fs.promises.readFile(path.join(dir!, name))));
    const hash = sha256(JSON.stringify([RECIPE, picture.kind === 'stack', picture.skip_slices, picture.start_slice, contents]));

    let entry = state.pictures[number];
    if (entry?.hash !== hash) {
      const { images: files, start_slice, width, height } = await getProcessed(number);
      const used = lastVersion([...stored, `${entry?.storage_prefix}/`], new RegExp(`^${caseFolder}${folder}-[^/]+/v(\\d+)/`));
      const storage_prefix = `${caseFolder}${folder}-${slugOf(picture.label)}/v${used + 1}`;
      entry = { hash, storage_prefix, slice_count: files.length, start_slice, width, height };
      state.pictures[number] = entry;
      writeUploadState(caseDir, state);
    }

    const { storage_prefix: prefix, slice_count: count } = entry;
    const keys = [...Array.from({ length: count }, (_, i) => sliceUrl(prefix, i, '')), thumbUrl(prefix, '')].map((key) => key.slice(1));
    if (keys.some((key) => !stored.has(key))) {
      const { images: files, thumb } = await getProcessed(number);
      await addMissing([...files, thumb].map((body, i) => [keys[i], body]));
    }
    // Only the popup strip needs a picture again. A stack can hold many megabytes.
    if (number !== shown) processed.delete(number);
  }

  const previewHash = sha256(JSON.stringify([RECIPE, shown, state.pictures[shown].hash]));
  if (state.preview?.hash !== previewHash) {
    const used = lastVersion([...stored, state.preview?.path ?? ''], new RegExp(`^${caseFolder}preview-v(\\d+)\\.webp$`));
    state.preview = { hash: previewHash, path: `${caseFolder}preview-v${used + 1}.webp` };
    writeUploadState(caseDir, state);
  }
  if (!stored.has(state.preview.path)) await addMissing([[state.preview.path, await makePreview((await getProcessed(shown)).images)]]);

  // A picture that was taken out of the puzzle keeps its files and its entry, but isn't used.
  return { state, added };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The first, middle and last image of each picture, its thumbnail and the popup strip. */
function addressesToCheck(state: UploadState, pictureNumbers: number[], base?: string): string[] {
  const addresses = pictureNumbers.flatMap((number) => {
    const { storage_prefix: prefix, slice_count: count } = state.pictures[number];
    return [...[0, Math.floor(count / 2), count - 1].map((i) => sliceUrl(prefix, i, base)), thumbUrl(prefix, base)];
  });
  if (state.preview) addresses.push(previewUrl(state.preview.path, base));
  return [...new Set(addresses)];
}

/** Opens images at the address players will use. Throws when one doesn't load as WebP. */
export async function checkAddresses(state: UploadState, pictureNumbers: number[], base?: string, pauses = [1000, 3000, 8000]) {
  await mapLimit(addressesToCheck(state, pictureNumbers, base), UPLOADS_AT_ONCE, async (address) => {
    for (let attempt = 0; ; attempt++) {
      const answer = await fetch(address).then(
        async (response) => {
          await response.arrayBuffer();
          const type = response.headers.get('content-type');
          return response.status === 200 && type === 'image/webp' ? null : `status ${response.status}, ${type ?? 'no type'}`;
        },
        (error: Error) => error.message,
      );
      if (answer === null) return;
      if (attempt === pauses.length) throw new Error(`${address} doesn't load (${answer}).`);
      await wait(pauses[attempt]);
    }
  });
}
