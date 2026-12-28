/** The scans that daily puzzles can scroll through. Each is a row of the `daily_stacks` table. */

/** Points at the finding. x and y are its tip, and `rotation` is where it points: 0 is right, 90 is down. */
export interface ArrowMark {
  type: 'arrow';
  x: number;
  y: number;
  rotation: number;
}

/** A dotted ellipse around a larger area. x and y are its middle. */
export interface CircleMark {
  type: 'circle';
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Positions and sizes are shares of the picture, from 0 to 1. */
export type StackMark = ArrowMark | CircleMark;

export interface DailyStack {
  /** The folder of the images, named 0000.webp, 0001.webp and so on. */
  prefix: string;
  count: number;
  /** The image with the finding, counted from 0. The scan opens on it, and only it has the marks. */
  start: number;
  width: number;
  height: number;
  marks: StackMark[];
}

const isShare = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1;
const isWhole = (value: unknown, min: number) => Number.isInteger(value) && (value as number) >= min;

function isMark(value: unknown): value is StackMark {
  if (typeof value !== 'object' || value === null) return false;
  const mark = value as Record<string, unknown>;
  if (!isShare(mark.x) || !isShare(mark.y)) return false;
  if (mark.type === 'arrow') return Number.isFinite(mark.rotation);
  return mark.type === 'circle' && isShare(mark.width) && isShare(mark.height);
}

/** The scan, or null when there is none or it can't be shown. The page then shows image_url as usual. */
export function readDailyStack(value: unknown): DailyStack | null {
  if (typeof value !== 'object' || value === null) return null;
  const { prefix, count, start, width, height, marks } = value as Record<string, unknown>;
  if (typeof prefix !== 'string' || !prefix) return null;
  if (!isWhole(count, 2) || !isWhole(start, 0) || !isWhole(width, 1) || !isWhole(height, 1)) return null;
  if ((start as number) >= (count as number)) return null;
  return {
    prefix,
    count: count as number,
    start: start as number,
    width: width as number,
    height: height as number,
    marks: Array.isArray(marks) ? marks.filter(isMark) : [],
  };
}
