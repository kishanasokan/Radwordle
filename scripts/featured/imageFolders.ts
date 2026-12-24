import fs from 'node:fs';
import path from 'node:path';
import type { Problem } from './checkPuzzle';
import type { Puzzle } from './puzzleSchema';

const naturalOrder = new Intl.Collator('en', { numeric: true });

/** Folder names by the number they carry. Names without a number are listed apart. */
interface NumberedFolders {
  byNumber: Map<number, string[]>;
  unnumbered: string[];
}

function readNumberedFolders(parent: string, pattern: RegExp): NumberedFolders {
  const byNumber = new Map<number, string[]>();
  const unnumbered: string[] = [];
  const names = fs.existsSync(parent) ? fs.readdirSync(parent) : [];
  for (const name of names.sort(naturalOrder.compare)) {
    if (name.startsWith('.') || !fs.statSync(path.join(parent, name)).isDirectory()) continue;
    const number = name.match(pattern)?.[1];
    if (number === undefined) unnumbered.push(name);
    else byNumber.set(Number(number), [...(byNumber.get(Number(number)) ?? []), name]);
  }
  return { byNumber, unnumbered };
}

/** Case folders by catalog number: the c037 in "W01-c037". The week is only there for people. */
export const readCaseFolders = (casesDir: string) => readNumberedFolders(casesDir, /(?:^|[^a-z0-9])c(\d{3})(?![a-z0-9])/i);

/** Picture folders by the number they start with: the 1 in "01 MRI Axial DWI". */
const readPictureFolders = (caseDir: string) => readNumberedFolders(caseDir, /^(\d+)(?![a-z0-9])/i);

/** The images in a folder in scroll order. Everything else in it is ignored, macOS "._" files too. */
export function readImages(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith('.') && /\.(png|jpe?g|webp)$/i.test(name))
    .sort((a, b) => naturalOrder.compare(a, b) || (a < b ? -1 : 1));
}

export interface PictureFiles {
  pictureNo: number;
  /** Null when the folder isn't there. */
  dir: string | null;
  /** Every image in scroll order, the skipped ones included. */
  images: string[];
}

function checkImageCount(picture: Puzzle['series'][number], folder: string, count: number): Problem[] {
  const field = `picture ${picture.picture_no}`;
  if (count === 0) {
    return [{ level: 'missing', field, message: `no images in "${folder}".` }];
  }
  if (picture.kind === 'stack' && count === 1) {
    return [{ level: 'error', field, message: `is a stack, but "${folder}" holds 1 image. Add the rest, or change kind.` }];
  }
  if (picture.kind !== 'stack' && count !== 1) {
    return [{ level: 'error', field, message: `is a ${picture.kind} picture, but "${folder}" holds ${count} images. Keep one, or change kind to stack.` }];
  }
  if (count === picture.slices) return [];

  const difference = `"${folder}" holds ${count} images, but slices is ${picture.slices}.`;
  return picture.skip_slices.length > 0
    ? [{ level: 'error', field, message: `${difference} skip_slices would remove the wrong images. Download the folder again, or correct slices and skip_slices.` }]
    : [{ level: 'warning', field, message: `${difference} Check that the folder is complete, then correct slices if needed.` }];
}

/** Finds and counts the images of one case. The label in a folder's name is never compared. */
export function findImages(puzzle: Puzzle, casesDir: string, caseFolders: string[]): { pictures: PictureFiles[]; problems: Problem[] } {
  const nothing = puzzle.series.map((picture) => ({ pictureNo: picture.picture_no, dir: null, images: [] }));
  if (caseFolders.length === 0) {
    const name = `W${String(puzzle.week).padStart(2, '0')}-c${String(puzzle.catalog_n).padStart(3, '0')}`;
    return { pictures: nothing, problems: [{ level: 'missing', message: `The folder cases/${name} isn't there. All ${puzzle.series.length} pictures are missing.` }] };
  }
  if (caseFolders.length > 1) {
    return { pictures: nothing, problems: [{ level: 'error', field: 'case folder', message: `more than one matches: ${caseFolders.join(', ')}. Keep one.` }] };
  }

  const problems: Problem[] = [];
  const caseDir = path.join(casesDir, caseFolders[0]);
  const { byNumber, unnumbered } = readPictureFolders(caseDir);

  const pictures = puzzle.series.map((picture): PictureFiles => {
    const pictureNo = picture.picture_no;
    const field = `picture ${pictureNo}`;
    const folders = byNumber.get(pictureNo) ?? [];
    if (folders.length === 1) {
      const dir = path.join(caseDir, folders[0]);
      const images = readImages(dir);
      problems.push(...checkImageCount(picture, folders[0], images.length));
      return { pictureNo, dir, images };
    }
    problems.push(
      folders.length === 0
        ? { level: 'missing', field, message: `the folder "${String(pictureNo).padStart(2, '0')} ${picture.label}" isn't there.` }
        : { level: 'error', field, message: `more than one folder starts with ${pictureNo}: ${folders.join(', ')}. Keep one.` },
    );
    return { pictureNo, dir: null, images: [] };
  });

  const known = new Set(puzzle.series.map((picture) => picture.picture_no));
  const extra = [...[...byNumber].filter(([number]) => !known.has(number)).flatMap(([, names]) => names), ...unnumbered];
  for (const name of extra) {
    problems.push({ level: 'warning', message: `The folder "${name}" matches no picture and won't be used. Correct its number or remove it.` });
  }
  return { pictures, problems };
}
