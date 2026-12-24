import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { PuzzleFileError } from './loadPuzzles';

/**
 * upload.json in a case folder: which images were uploaded, and where. It is written before the first
 * image goes up, so an interrupted upload continues in the same place. Keep it with the images.
 */
const uploadStateSchema = z.object({
  storage_token: z.string().regex(/^[a-z0-9]{6}$/),
  /** By picture number. */
  pictures: z.record(
    z.string(),
    z.object({
      /** Of the images and the settings that decide how they look. */
      hash: z.string(),
      storage_prefix: z.string(),
      slice_count: z.int(),
      start_slice: z.int().nullable(),
      width: z.int(),
      height: z.int(),
    }),
  ),
  preview: z.object({ hash: z.string(), path: z.string() }).nullable(),
});

export type UploadState = z.infer<typeof uploadStateSchema>;
export type UploadedPicture = UploadState['pictures'][string];

const TOKEN_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const newToken = () => Array.from({ length: 6 }, () => TOKEN_LETTERS[randomInt(TOKEN_LETTERS.length)]).join('');

export function readUploadState(caseDir: string): UploadState | null {
  const file = path.join(caseDir, 'upload.json');
  if (!fs.existsSync(file)) return null;
  try {
    return uploadStateSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    throw new PuzzleFileError(`${file} is damaged. Restore it from a copy, or delete it to upload this case again under new addresses.`);
  }
}

export function writeUploadState(caseDir: string, state: UploadState) {
  const file = path.join(caseDir, 'upload.json');
  // Written beside it first, so stopping halfway never leaves half a file.
  fs.writeFileSync(`${file}.new`, `${JSON.stringify(state, null, 2)}\n`);
  fs.renameSync(`${file}.new`, file);
}
