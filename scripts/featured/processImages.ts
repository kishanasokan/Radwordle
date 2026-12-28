import sharp, { type Sharp } from 'sharp';
import type { FeaturedSeriesKind } from '@/types/featured';
import { startIndex } from '@/lib/featuredImages';
import { PuzzleFileError } from './loadPuzzles';
import { mapLimit } from './mapLimit';

/** Raise this when a change below should give every picture a new version. */
export const RECIPE = 1;

export const MAX_STACK = 150;
export const STACK_EDGE = 768;
// Players zoom into single images.
export const SINGLE_EDGE = 1600;
const THUMB_EDGE = 160;
const FRAME_EDGE = 240;
const MAX_FRAMES = 16;
export const WEBP = { quality: 80 };
const BLACK = { r: 0, g: 0, b: 0 };
// JPG noise makes a black border slightly uneven.
const BLACK_LEVEL = 16;
const AT_ONCE = 4;

export interface ProcessedPicture {
  /** WebP files in scroll order, all of the same size. */
  images: Buffer[];
  thumb: Buffer;
  /** Counted from 0 in `images`. Null when the puzzle leaves it to the middle image. */
  start_slice: number | null;
  width: number;
  height: number;
}

interface Size {
  width: number;
  height: number;
}

export interface Box {
  left: number;
  top: number;
  /** Not included. */
  right: number;
  bottom: number;
}

export interface Pixels extends Size {
  data: Buffer;
  channels: 1 | 2 | 3 | 4;
}

/** `count` positions from 0 to `total` - 1, evenly spaced, with the first and the last. */
export function spread(total: number, count: number): number[] {
  if (total <= count) return Array.from({ length: total }, (_, i) => i);
  return Array.from({ length: count }, (_, i) => Math.round((i * (total - 1)) / (count - 1)));
}

/** The place in `positions` whose value is closest to `wanted`, the lower one when two are as close. */
function nearest(positions: number[], wanted: number): number {
  let best = 0;
  positions.forEach((position, i) => {
    if (Math.abs(position - wanted) < Math.abs(positions[best] - wanted)) best = i;
  });
  return best;
}

/** One image, turned upright, in plain colours, with see-through parts black. */
export async function readPixels(file: string): Promise<Pixels> {
  try {
    const { data, info } = await sharp(file, { failOn: 'error' })
      .autoOrient()
      .flatten({ background: BLACK })
      .toColourspace('srgb')
      .raw({ depth: 'uchar' })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, channels: info.channels as Pixels['channels'] };
  } catch (error) {
    throw new PuzzleFileError(`${file} can't be read: ${(error as Error).message}. Download it again.`);
  }
}

/** The part of an image inside its black border. Null when all of it is black. */
export function findContent({ data, width, height, channels }: Pixels): Box | null {
  const isBlack = (x: number, y: number) => {
    const at = (y * width + x) * channels;
    for (let i = 0; i < channels; i++) if (data[at + i] > BLACK_LEVEL) return false;
    return true;
  };
  const isBlackRow = (y: number) => {
    for (let x = 0; x < width; x++) if (!isBlack(x, y)) return false;
    return true;
  };
  let top = 0;
  while (top < height && isBlackRow(top)) top++;
  if (top === height) return null;
  let bottom = height;
  while (isBlackRow(bottom - 1)) bottom--;

  const isBlackColumn = (x: number) => {
    for (let y = top; y < bottom; y++) if (!isBlack(x, y)) return false;
    return true;
  };
  let left = 0;
  while (isBlackColumn(left)) left++;
  let right = width;
  while (isBlackColumn(right - 1)) right--;
  return { left, top, right, bottom };
}

/** Smaller images sit in the middle of the largest one's size. */
const centre = (image: Size, canvas: Size) => ({
  left: Math.floor((canvas.width - image.width) / 2),
  top: Math.floor((canvas.height - image.height) / 2),
});

export const fromPixels = ({ data, width, height, channels }: Pixels): Sharp => sharp(data, { raw: { width, height, channels } });

/**
 * Turns the images of one picture into what the site shows (plan §5.2): one crop for the whole series, so
 * nothing jumps while scrolling, then smaller, then at most 150.
 *
 * `files` are the images left after skip_slices. `positions` are their places in the folder, counted from
 * 1, and `startSlice` counts the same way.
 */
export async function processPicture(files: string[], positions: number[], kind: FeaturedSeriesKind, startSlice: number | null): Promise<ProcessedPicture> {
  // The first pass finds the common size and crop. Pixels aren't kept, because a stack can be over 1 GB.
  const sizes = await mapLimit(files, AT_ONCE, async (file) => {
    const pixels = await readPixels(file);
    return { width: pixels.width, height: pixels.height, box: findContent(pixels) };
  });
  const canvas = { width: Math.max(...sizes.map((size) => size.width)), height: Math.max(...sizes.map((size) => size.height)) };
  const boxes = sizes.flatMap(({ box, ...size }) => {
    if (!box) return [];
    const { left, top } = centre(size, canvas);
    return [{ left: box.left + left, top: box.top + top, right: box.right + left, bottom: box.bottom + top }];
  });
  const crop: Box = boxes.length === 0
    ? { left: 0, top: 0, right: canvas.width, bottom: canvas.height }
    : {
        left: Math.min(...boxes.map((box) => box.left)),
        top: Math.min(...boxes.map((box) => box.top)),
        right: Math.max(...boxes.map((box) => box.right)),
        bottom: Math.max(...boxes.map((box) => box.bottom)),
      };
  const cropped = { width: crop.right - crop.left, height: crop.bottom - crop.top };
  const scale = Math.min(1, (kind === 'stack' ? STACK_EDGE : SINGLE_EDGE) / Math.max(cropped.width, cropped.height));
  const width = Math.max(1, Math.round(cropped.width * scale));
  const height = Math.max(1, Math.round(cropped.height * scale));

  const used = spread(files.length, MAX_STACK);
  const images = await mapLimit(used, AT_ONCE, async (index) => {
    let pixels = await readPixels(files[index]);
    if (pixels.width !== canvas.width || pixels.height !== canvas.height) {
      const { left, top } = centre(pixels, canvas);
      const { data, info } = await fromPixels(pixels)
        .extend({ left, top, right: canvas.width - pixels.width - left, bottom: canvas.height - pixels.height - top, background: BLACK })
        .raw()
        .toBuffer({ resolveWithObject: true });
      pixels = { data, width: info.width, height: info.height, channels: info.channels as Pixels['channels'] };
    }
    return fromPixels(pixels)
      .extract({ left: crop.left, top: crop.top, ...cropped })
      .resize({ width, height, fit: 'fill' })
      .webp(WEBP)
      .toBuffer();
  });

  const start_slice = startSlice === null ? null : nearest(used.map((index) => positions[index]), startSlice);
  const thumb = await sharp(images[startIndex({ slice_count: images.length, start_slice })])
    .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside', withoutEnlargement: true })
    .webp(WEBP)
    .toBuffer();
  return { images, thumb, start_slice, width, height };
}

/** The popup strip: up to 16 square frames side by side, evenly spaced through one picture. */
export async function makePreview(images: Buffer[]): Promise<Buffer> {
  const frames = await Promise.all(
    spread(images.length, MAX_FRAMES).map((index) =>
      sharp(images[index]).resize({ width: FRAME_EDGE, height: FRAME_EDGE, fit: 'contain', background: BLACK }).toBuffer(),
    ),
  );
  return sharp({ create: { width: FRAME_EDGE * frames.length, height: FRAME_EDGE, channels: 3, background: BLACK } })
    .composite(frames.map((input, i) => ({ input, left: i * FRAME_EDGE, top: 0 })))
    .webp(WEBP)
    .toBuffer();
}
