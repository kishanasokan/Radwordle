import { createHash } from 'node:crypto';
import fs from 'node:fs';
import sharp from 'sharp';
import type { AnatomyHighlight, AnatomyMark, AnatomyReview, AnatomyScan, ReviewSpot, ReviewStructure } from '@/types/anatomy';
import { PuzzleFileError } from '../featured/loadPuzzles';
import { mapLimit } from '../featured/mapLimit';
import { findContent, fromPixels, readPixels, SINGLE_EDGE, STACK_EDGE, WEBP, type Box } from '../featured/processImages';
import type { MarkEntry, Ring, ScanEntry } from './files';
import { placeArrows, placeDot, simplify, toPath, toSmoothPath, turnInside } from './geometry';

/** Raise this when a change below should give every scan new files. */
const RECIPE = 1;

/** A question shows this many images before and after the structure, and never more than MAX_IMAGES. */
const AROUND = 5;
const MAX_IMAGES = 30;

/** How much a finished outline must cover the same area as the original one. */
const MIN_OVERLAP = 0.98;
/** An outline with less area than this, in pixels, is checked by distance: a few edge pixels are already 2% of it. */
const SMALL_AREA = 1500;
const MAX_DISTANCE = 2;

/** Rounds of smoothing. The strongest one that still covers the same area is taken, for which a little less will do. */
const SMOOTHING = [60, 24, 8, 3];
const MIN_SMOOTH_OVERLAP = 0.93;

const AT_ONCE = 4;

export interface ProcessedScan {
  scan: AnatomyScan;
  marks: AnatomyMark[];
  /** The files to store, by their full name. */
  files: Map<string, () => Promise<Buffer>>;
}

const hash = (...parts: (string | Buffer)[]) => {
  const sum = createHash('sha256');
  for (const part of parts) sum.update(part).update('\0');
  return sum.digest('hex');
};

/** The images a question shows: those with the structure and 5 on each side, or the 30 around the marked one. */
export function imagesFor(image: number, first: number, last: number, count: number): { from: number; to: number } {
  const from = Math.max(0, first - AROUND);
  const to = Math.min(count - 1, last + AROUND);
  if (to - from < MAX_IMAGES) return { from, to };
  const start = Math.min(Math.max(from, image - MAX_IMAGES / 2), to - MAX_IMAGES + 1);
  return { from: start, to: start + MAX_IMAGES - 1 };
}

const round = (value: number) => Math.round(value * 10) / 10;

interface Move {
  crop: Box;
  /** From cropped pixels to final ones. They differ a little because sizes are whole numbers. */
  scaleX: number;
  scaleY: number;
  width: number;
  height: number;
}

const movePoint = ([x, y]: [number, number], { crop, scaleX, scaleY }: Move): [number, number] => [(x - crop.left) * scaleX, (y - crop.top) * scaleY];

function svg(rings: string, width: number, height: number, viewBox: string) {
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}"><path d="${rings}" fill="#fff" fill-rule="evenodd"/></svg>`;
  return sharp(Buffer.from(markup));
}

const extractOf = ({ left, top, right, bottom }: Box) => ({ left, top, width: right - left, height: bottom - top });

/** How much is drawn, and where its middle is. */
function measure(pixels: Buffer, width: number) {
  let [area, x, y] = [0, 0, 0];
  pixels.forEach((value, i) => {
    area += value;
    x += value * (i % width);
    y += value * Math.floor(i / width);
  });
  return { area: area / 255, x: x / area, y: y / area };
}

/**
 * Draws the original outline as a picture, sends it through the same crop and change of size as the scan, and
 * compares it with the finished outline (ANATOMY_PLAN.md §6). Returns what is wrong, or null.
 */
export async function compareOutline(original: Ring[], finished: string, move: Move, scan: { width: number; height: number }, minOverlap = MIN_OVERLAP): Promise<string | null> {
  const exact = original.map((ring) => ring.map((point) => movePoint(point, move)));
  const xs = exact.flat().map(([x]) => x);
  const ys = exact.flat().map(([, y]) => y);
  // Only the outline and a little around it, which is much faster than the whole image
  const box: Box = {
    left: Math.max(0, Math.floor(Math.min(...xs)) - 4),
    top: Math.max(0, Math.floor(Math.min(...ys)) - 4),
    right: Math.min(move.width, Math.ceil(Math.max(...xs)) + 4),
    bottom: Math.min(move.height, Math.ceil(Math.max(...ys)) + 4),
  };
  if (box.left >= box.right || box.top >= box.bottom) return 'is on the black border that is cut off';
  const moved = await svg(toPath(original), scan.width, scan.height, `0 0 ${scan.width} ${scan.height}`)
    .extractChannel('alpha')
    .raw()
    .toBuffer({ resolveWithObject: true })
    .then(({ data }) => sharp(data, { raw: { width: scan.width, height: scan.height, channels: 1 } }).extract(extractOf(move.crop)).resize({ width: move.width, height: move.height, fit: 'fill' }).toColourspace('b-w').raw().toBuffer());
  const [before, after] = await Promise.all([
    sharp(moved, { raw: { width: move.width, height: move.height, channels: 1 } }).extract(extractOf(box)).toColourspace('b-w').raw().toBuffer(),
    svg(finished, box.right - box.left, box.bottom - box.top, `${box.left} ${box.top} ${box.right - box.left} ${box.bottom - box.top}`).extractChannel('alpha').raw().toBuffer(),
  ]);
  const width = box.right - box.left;
  const [was, is] = [measure(before, width), measure(after, width)];
  if (was.area === 0 || is.area === 0) return 'disappears when the image is made smaller';
  if (was.area >= SMALL_AREA) {
    let [both, either] = [0, 0];
    before.forEach((value, i) => {
      both += Math.min(value, after[i]);
      either += Math.max(value, after[i]);
    });
    return both / either >= minOverlap ? null : `covers only ${((both / either) * 100).toFixed(1)}% of the original outline`;
  }
  const distance = Math.hypot(was.x - is.x, was.y - is.y);
  return distance <= MAX_DISTANCE ? null : `is ${distance.toFixed(1)} pixels away from the original outline`;
}

/** One crop for the whole scan, so nothing jumps while scrolling and every outline moves the same way. */
async function findMove({ scan, images }: ScanEntry): Promise<Move> {
  const boxes = await mapLimit(images, AT_ONCE, async (file) => {
    const pixels = await readPixels(file);
    if (pixels.width !== scan.width || pixels.height !== scan.height) {
      throw new PuzzleFileError(`${file} is ${pixels.width} × ${pixels.height}, but its marks were made at ${scan.width} × ${scan.height}.`);
    }
    return findContent(pixels);
  });
  const found = boxes.filter((box) => box !== null);
  const crop: Box = found.length === 0
    ? { left: 0, top: 0, right: scan.width, bottom: scan.height }
    : {
        left: Math.min(...found.map((box) => box.left)),
        top: Math.min(...found.map((box) => box.top)),
        right: Math.max(...found.map((box) => box.right)),
        bottom: Math.max(...found.map((box) => box.bottom)),
      };
  const size = { width: crop.right - crop.left, height: crop.bottom - crop.top };
  const scale = Math.min(1, (images.length > 1 ? STACK_EDGE : SINGLE_EDGE) / Math.max(size.width, size.height));
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  return { crop, scaleX: width / size.width, scaleY: height / size.height, width, height };
}

interface FinishedMark {
  mark: AnatomyMark;
  highlight: AnatomyHighlight;
  /** Also those on images that the question doesn't show. */
  outlines?: Record<number, string>;
}

const pickImages = <T>(byImage: Record<number, T>, { from, to }: { from: number; to: number }): Record<number, T> =>
  Object.fromEntries(Object.entries(byImage).filter(([image]) => Number(image) >= from && Number(image) <= to));

async function finishMark(mark: MarkEntry, move: Move, entry: ScanEntry): Promise<FinishedMark> {
  const { scan, images } = entry;
  const fail = (message: string) => {
    throw new PuzzleFileError(`${scan.id}  mark ${mark.id}  ${message}.`);
  };
  const shown = mark.outlines ? Object.keys(mark.outlines).map(Number) : [mark.image];
  // The images of an ultrasound or X-ray are separate pictures, not neighbours
  const isStack = scan.type === 'ct' || scan.type === 'mr';
  const [first, last] =
    mark.first !== undefined && mark.last !== undefined
      ? [Math.min(mark.image, mark.first + AROUND), Math.max(mark.image, mark.last - AROUND)]
      : [Math.min(...shown), Math.max(...shown)];
  const window = isStack ? imagesFor(mark.image, first, last, images.length) : { from: mark.image, to: mark.image };
  let highlight: AnatomyHighlight;
  let everywhere: Record<number, string> | undefined;
  const tipOf = (tip: [number, number]): [number, number] => {
    const [x, y] = movePoint(tip, move);
    if (x < 0 || y < 0 || x > move.width || y > move.height) fail('points at the black border');
    return [round(x), round(y)];
  };
  if (mark.outlines) {
    const all: Record<number, Ring[]> = {};
    everywhere = {};
    for (const image of shown.sort((a, b) => a - b)) {
      const rings = mark.outlines[image];
      all[image] = rings.map((ring) => ring.map((point) => movePoint(point, move)));
      everywhere[image] = toPath(all[image]);
      const problem = await compareOutline(rings, everywhere[image], move, scan);
      if (problem) fail(`on image ${image} ${problem}`);
      for (const rounds of SMOOTHING) {
        const smooth = toSmoothPath(all[image], rounds, Math.max(move.width, move.height) / STACK_EDGE);
        if (await compareOutline(rings, smooth, move, scan, MIN_SMOOTH_OVERLAP)) continue;
        everywhere[image] = smooth;
        break;
      }
    }
    const [moved, outlines] = [pickImages(all, window), pickImages(everywhere, window)];
    if (mark.tip) {
      // An outline never moves or turns the arrow that someone placed
      const tip = tipOf(mark.tip);
      const from = mark.from && turnInside(tip, mark.from, move);
      highlight = { ...placeArrows(moved, move, from), outlines };
      highlight.arrows[mark.image] = tip;
      if (from) highlight.from = from;
    } else highlight = { ...placeArrows(moved, move), outlines };
  } else {
    const tip = tipOf(mark.tip!);
    highlight = { arrows: { [mark.image]: tip }, from: turnInside(tip, mark.from!, move) };
  }
  const { from, to } = window;
  const near = findNear(entry, mark);
  const inside = shown.filter((image) => image >= from && image <= to);
  return {
    mark: {
      id: mark.id,
      scan: scan.id,
      structure: mark.name_id,
      file: `${mark.id}-${hash(JSON.stringify(highlight)).slice(0, 8)}`,
      image: mark.image,
      first: Math.min(...inside),
      last: Math.max(...inside),
      from,
      to,
      ...(mark.show_whole && { whole: true as const }),
      ...(mark.part_at_tip?.length && { parts: mark.part_at_tip }),
      ...(near.length > 0 && { near }),
      ...(mark.ask === false && { ask: false as const }),
    },
    highlight,
    outlines: everywhere,
  };
}

/** Two arrow tips this close, as a part of the image's longer edge, point at the same spot. */
const SAME_SPOT = 0.012;

function isInside([x, y]: [number, number], rings: Ring[]): boolean {
  let result = false;
  for (const ring of rings) {
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring.at(i - 1)!;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) result = !result;
    });
  }
  return result;
}

/** The other structures that are at the tip of a mark's arrow, so that a game doesn't call them plain wrong. */
export function findNear({ scan, marks, outlines = {} }: Pick<ScanEntry, 'scan' | 'marks' | 'outlines'>, { name_id, image, tip }: MarkEntry): string[] {
  if (!tip) return [];
  const within = Math.max(scan.width, scan.height) * SAME_SPOT;
  const found = new Set<string>();
  for (const other of marks) {
    const isSameSpot = other.image === image && other.tip && Math.hypot(other.tip[0] - tip[0], other.tip[1] - tip[1]) < within;
    if (isSameSpot || isInside(tip, other.outlines?.[image] ?? [])) found.add(other.name_id);
  }
  for (const [id, byImage] of Object.entries(outlines)) if (isInside(tip, byImage[image] ?? [])) found.add(id);
  found.delete(name_id);
  return [...found].sort();
}

/** What Review mode shows: each structure of the scan on every image where it is marked. */
function makeReview(entry: ScanEntry, finished: FinishedMark[], move: Move): AnatomyReview {
  const structures = new Map<string, ReviewStructure>();
  const isStack = entry.scan.type === 'ct' || entry.scan.type === 'mr';
  entry.marks.forEach((value, i) => {
    const { mark, highlight, outlines } = finished[i];
    const { id, structure, image } = mark;
    const { arrows, from } = highlight;
    const found = structures.get(structure) ?? { id: structure, marks: [], image, spots: {} };
    structures.set(structure, found);
    found.marks.push(id);
    if (outlines) found.outlines = { ...outlines, ...found.outlines };
    const spots: Record<number, ReviewSpot> = {};
    for (const { image: at, tip, from: side } of value.more ?? []) {
      const [x, y] = movePoint(tip, move);
      if (x >= 0 && y >= 0 && x <= move.width && y <= move.height) spots[at] = [round(x), round(y), ...turnInside([x, y], side, move)];
    }
    // Where nobody placed an arrow the spot lies on the structure
    for (const at of Object.keys(value.outlines ?? {}).map(Number)) {
      spots[at] = [...placeDot(value.outlines![at].map((ring) => ring.map((point) => movePoint(point, move)))), ...from];
    }
    if (value.tip) spots[image] = [...arrows[image], ...from];
    found.spots = { ...spots, ...found.spots };
  });
  for (const [id, byImage] of Object.entries(entry.outlines ?? {})) {
    const found = structures.get(id);
    if (!found) continue;
    found.outlines ??= {};
    for (const [image, original] of Object.entries(byImage)) {
      const rings = original.map((ring) => ring.map((point) => movePoint(point, move)));
      found.outlines[Number(image)] = toPath(rings.map((ring) => simplify(ring)));
      found.spots[Number(image)] ??= [...placeDot(rings), 0.707, -0.707];
    }
  }
  return { reach: entry.reach ?? (isStack ? 1 : 0), structures: [...structures.values()] };
}

/**
 * Turns one scan and its marks into what the game shows. The images and the outlines go through the same
 * crop and the same change of size. Names come from the contents, so an unchanged scan keeps its files and a
 * changed one gets new ones. Images before the first question's and after the last one's are left out.
 */
export async function processScan(entry: ScanEntry): Promise<ProcessedScan> {
  const { scan, images } = entry;
  const move = await findMove(entry);
  const contents = await mapLimit(images, AT_ONCE, async (file) => hash(await fs.promises.readFile(file)));
  const folder = `anatomy/${scan.id}/${hash(String(RECIPE), ...contents).slice(0, 8)}`;
  const files: ProcessedScan['files'] = new Map();
  const finished: FinishedMark[] = [];

  await mapLimit(entry.marks, AT_ONCE, async (value, i) => {
    finished[i] = await finishMark(value, move, entry);
    const { mark, highlight } = finished[i];
    files.set(`${folder}/${mark.file}.json`, async () => Buffer.from(JSON.stringify(highlight)));
  });

  const { crop, width, height } = move;
  const marks = finished.map(({ mark }) => mark);
  const review = makeReview(entry, finished, move);
  const reviewFile = `review-${hash(JSON.stringify(review)).slice(0, 8)}`;
  files.set(`${folder}/${reviewFile}.json`, async () => Buffer.from(JSON.stringify(review)));
  // Review mode scrolls through everything between the first question's images and the last one's, or further if
  // something is outlined there
  const outlined = finished.flatMap(({ outlines = {} }) => Object.keys(outlines).map(Number));
  const from = Math.min(...marks.map((mark) => mark.from), ...outlined);
  const to = Math.max(...marks.map((mark) => mark.to), ...outlined);
  for (let image = from; image <= to; image++) {
    files.set(`${folder}/${String(image).padStart(4, '0')}.webp`, async () =>
      fromPixels(await readPixels(images[image]))
        .extract(extractOf(crop))
        .resize({ width, height, fit: 'fill' })
        .webp(WEBP)
        .toBuffer(),
    );
  }
  const { id, type, title, credit, link, licence, changed } = scan;
  return { scan: { id, type, title, folder, width, height, credit, link, licence, changed, review: { file: reviewFile, from, to } }, marks, files };
}
