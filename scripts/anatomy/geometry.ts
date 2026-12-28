import { ARROW_EDGE, ARROW_LENGTH } from '@/lib/anatomy/arrow';
import type { Ring } from './files';

/** Smooth outlines, and arrows that cover nothing of the structure (ANATOMY_PLAN.md §6). Everything is in the pixels of the finished images. */

type Point = [x: number, y: number];

const round = (value: number) => Math.round(value * 10) / 10;
const between = (a: Point, b: Point, part: number): Point => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
const lengthOf = (ring: Ring) => ring.reduce((sum, point, i) => sum + Math.hypot(...sub(ring[(i + 1) % ring.length], point)), 0);
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];

export const toPath = (rings: Ring[]) => rings.map((ring) => `M${ring.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`).join('');

// ── Smooth outlines ──────────────────────────────────────────────────────────

/** Holes and pieces smaller than this part of the largest one are left out. */
const SPECK = 0.015;

const areaOf = (ring: Ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;

/** Points at even distances along a ring. */
function resample(ring: Ring, count: number): Point[] {
  const step = lengthOf(ring) / count;
  const points: Point[] = [];
  let walked = 0;
  ring.forEach((point, i) => {
    const next = ring[(i + 1) % ring.length];
    const length = Math.hypot(...sub(next, point));
    while (points.length < count && points.length * step < walked + length) points.push(between(point, next, (points.length * step - walked) / length));
    walked += length;
  });
  return points;
}

/** Leaves out points that change the line by less than half a pixel. A whole stack of outlines is much smaller then. */
export function simplify(ring: Ring, by = 0.5): Ring {
  const thin = (points: Point[]): Point[] => {
    const [first, last] = [points[0], points.at(-1)!];
    const [dx, dy] = sub(last, first);
    const length = Math.hypot(dx, dy);
    let far = { at: 0, distance: 0 };
    points.forEach((point, at) => {
      const [x, y] = sub(point, first);
      const distance = length === 0 ? Math.hypot(x, y) : Math.abs(dx * y - dy * x) / length;
      if (distance > far.distance) far = { at, distance };
    });
    return far.distance <= by ? [first, last] : [...thin(points.slice(0, far.at + 1)).slice(0, -1), ...thin(points.slice(far.at))];
  };
  const thinned = thin([...ring, ring[0]]).slice(0, -1);
  return thinned.length < 3 ? ring : thinned;
}

/** Moves every point toward the middle of its neighbours, or away from it when `by` is negative. */
const relax = (points: Point[], by: number): Point[] =>
  points.map((point, i) => between(point, between(points.at(i - 1)!, points[(i + 1) % points.length], 0.5), by));

/**
 * A closed curve without the steps that come from marking pixel by pixel. Taubin's method: each step inward is
 * followed by one outward, so the shape doesn't shrink.
 *
 * @param rounds more is smoother
 */
export function toSmoothPath(rings: Ring[], rounds: number, scale: number): string {
  const sizes = rings.map(areaOf);
  const visible = rings.filter((_, i) => sizes[i] >= Math.max(...sizes) * SPECK);
  return visible.map((ring) => {
    const count = Math.max(16, 2 * Math.round(lengthOf(ring) / (4 * scale)));
    let points = resample(ring, count);
    for (let i = 0; i < rounds; i++) points = relax(relax(points, 0.5), -0.53);
    // Every second point bends the curve, which passes through the middles between them
    const bends = points.filter((_, i) => i % 2 === 0);
    const middles = bends.map((point, i) => between(point, bends[(i + 1) % bends.length], 0.5));
    const text = ([x, y]: Point) => `${round(x)} ${round(y)}`;
    return `M${text(middles.at(-1)!)}${bends.map((point, i) => `Q${text(point)} ${text(middles[i])}`).join('')}Z`;
  }).join('');
}

// ── Arrows ───────────────────────────────────────────────────────────────────

/** Between the arrow's tip and the structure, in the arrow's own units. */
const GAP = 4;
const DIRECTIONS = 16;
/** Places along the arrow from its tip, with half its width there. */
const BODY = [[6, 3], [14, 7], [23, 12], [32, 4], [42, 4], [52, 4], [62, 4], [ARROW_LENGTH, 4]];

/** Even-odd, like the outline is filled. */
function isInside(rings: Ring[], [x, y]: Point): boolean {
  let inside = false;
  for (const ring of rings) {
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    });
  }
  return inside;
}

/** A point well within a ring: its center, or for a bent shape the place furthest from the edge. */
function middleOf(ring: Ring): Point {
  const points = resample(ring, 48);
  const center: Point = [points.reduce((sum, [x]) => sum + x, 0) / 48, points.reduce((sum, [, y]) => sum + y, 0) / 48];
  if (isInside([ring], center)) return center;
  const [xs, ys] = [ring.map(([x]) => x), ring.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  let best = { point: ring[0], room: 0 };
  for (let i = 1; i < 24; i++) {
    for (let j = 1; j < 24; j++) {
      const point: Point = [left + ((Math.max(...xs) - left) * i) / 24, top + ((Math.max(...ys) - top) * j) / 24];
      const room = Math.min(...points.map((edge) => Math.hypot(...sub(edge, point))));
      if (room > best.room && isInside([ring], point)) best = { point, room };
    }
  }
  return best.point;
}

/** A point on the structure itself, in its largest part. */
export const placeDot = (rings: Ring[]): Point => {
  const [x, y] = middleOf(rings.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a)));
  return [round(x), round(y)];
};

/** How far the ring reaches from a point within it, along a direction. */
function reach(ring: Ring, [x, y]: Point, [dx, dy]: Point): number {
  let furthest = 0;
  ring.forEach((a, i) => {
    const [ex, ey] = sub(ring[(i + 1) % ring.length], a);
    const cross = dx * ey - dy * ex;
    if (Math.abs(cross) < 1e-9) return;
    const [ox, oy] = [a[0] - x, a[1] - y];
    const along = (ox * ey - oy * ex) / cross;
    const onEdge = (ox * dy - oy * dx) / cross;
    if (onEdge >= 0 && onEdge <= 1) furthest = Math.max(furthest, along);
  });
  return furthest;
}

export interface Arrows {
  /** The arrow's tip on each image. */
  arrows: Record<number, Point>;
  /** The side it comes from, the same on every image so that it doesn't jump around while scrolling. */
  from: Point;
}

/**
 * Places an arrow on every outlined image: from outside, just before the edge, and within the picture. It comes from
 * the side with the most room, unless someone already chose one.
 */
export function placeArrows(outlines: Record<number, Ring[]>, { width, height }: { width: number; height: number }, chosen?: Point): Arrows {
  const scale = Math.max(width, height) / ARROW_EDGE;
  const images = Object.entries(outlines).map(([image, rings]) => {
    const largest = rings.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
    return { image: Number(image), rings, largest, middle: middleOf(largest) };
  });
  let best: (Arrows & { cost: number }) | null = null;
  for (let i = 0; i < (chosen ? 1 : DIRECTIONS); i++) {
    // From the top right if everything else is equal, as arrows on scans often do
    const turn = i <= DIRECTIONS / 2 ? i : i - DIRECTIONS;
    const angle = -Math.PI / 4 + (turn * 2 * Math.PI) / DIRECTIONS;
    const length = chosen && Math.hypot(...chosen);
    const from: Point = chosen && length ? [chosen[0] / length, chosen[1] / length] : [Math.cos(angle), Math.sin(angle)];
    let cost = Math.abs(turn) * 0.02 * images.length;
    const arrows: Arrows['arrows'] = {};
    for (const { image, rings, largest, middle } of images) {
      const far = reach(largest, middle, from) + GAP * scale;
      const tip: Point = [middle[0] + from[0] * far, middle[1] + from[1] * far];
      arrows[image] = [round(tip[0]), round(tip[1])];
      for (const [along, half] of BODY) {
        for (const side of [-half, half]) {
          const [x, y]: Point = [tip[0] + (from[0] * along - from[1] * side) * scale, tip[1] + (from[1] * along + from[0] * side) * scale];
          if (x < 0 || y < 0 || x > width || y > height) cost += along < 30 ? 1 : 0.25;
          else if (isInside(rings, [x, y])) cost += 0.5;
        }
      }
    }
    if (!best || cost < best.cost) best = { arrows, from: [Math.round(from[0] * 1000) / 1000, Math.round(from[1] * 1000) / 1000], cost };
  }
  const { arrows, from } = best!;
  // A structure that fills the picture leaves no room outside, so the tip stays where it can be seen
  const edge = 30 * scale;
  for (const image of Object.keys(arrows).map(Number)) {
    const [x, y] = arrows[image];
    const isOut = x + from[0] * edge < 0 || y + from[1] * edge < 0 || x + from[0] * edge > width || y + from[1] * edge > height;
    if (isOut) arrows[image] = [round(Math.min(width - edge, Math.max(edge, x))), round(Math.min(height - edge, Math.max(edge, y)))];
  }
  return { arrows, from };
}

/** Turns an arrow that someone placed only as far as it needs to be in the picture as a whole. Its tip stays. */
export function turnInside([x, y]: Point, from: Point, { width, height }: { width: number; height: number }): Point {
  const length = (ARROW_LENGTH * Math.max(width, height)) / ARROW_EDGE;
  const angle = Math.atan2(from[1], from[0]);
  for (let step = 0; step <= DIRECTIONS / 2; step++) {
    for (const side of [1, -1]) {
      const turned = angle + (side * step * 2 * Math.PI) / DIRECTIONS;
      const [tailX, tailY] = [x + Math.cos(turned) * length, y + Math.sin(turned) * length];
      if (tailX < 0 || tailY < 0 || tailX > width || tailY > height) continue;
      return step === 0 ? from : [Math.round(Math.cos(turned) * 1000) / 1000, Math.round(Math.sin(turned) * 1000) / 1000];
    }
  }
  return from;
}
