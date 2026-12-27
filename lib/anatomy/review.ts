import { dataUrl } from './dataUrl';
import type { AnatomyMark, AnatomyReview, AnatomyScan, AnatomyStructure, BodyArea, Level, ReviewSpot, ReviewStructure, ScanType } from '@/types/anatomy';
import type { Library } from './library';

/** Review mode: a scan with all its structures named, and nothing to answer (ANATOMY_PLAN.md §4). */

export const AREA_NAMES: Record<BodyArea, string> = {
  head: 'Head',
  face: 'Face and jaw',
  neck: 'Neck',
  spine: 'Spine',
  chest: 'Chest',
  abdomen: 'Abdomen',
  pelvis: 'Pelvis and hip',
  shoulder: 'Shoulder',
  elbow: 'Elbow',
  hand: 'Wrist and hand',
  knee: 'Knee',
  leg: 'Lower leg',
  foot: 'Ankle and foot',
};
export const AREAS = Object.keys(AREA_NAMES) as BodyArea[];

/** What Review opens with. From a missed question it is that scan, at that structure. */
export interface ReviewStart {
  scan: string;
  structure?: string;
  image?: number;
  level: Level;
}

export const reviewUrl = (base: string, { folder, review }: AnatomyScan) => dataUrl(base, `${folder}/${review.file}.json`);

/** The scan to open first from the menu. */
export const firstScan = ({ review }: Library): string | null => (review.find(({ area }) => area === 'head') ?? review[0])?.scan ?? null;

export const findScan = (library: Library, type: ScanType, area?: BodyArea): string | null =>
  library.review.find((entry) => library.scans.get(entry.scan)!.type === type && (!area || entry.area === area))?.scan ?? null;

/** A missed question in Review, with the level it needs to show there. */
export const reviewOf = (library: Library, { scan, structure, image }: AnatomyMark, level: Level): ReviewStart => ({
  scan,
  structure,
  image,
  level: Math.max(level, library.structures.get(structure)!.level ?? 0) as Level,
});

/** A structure of the scan on screen. */
export interface ReviewItem extends ReviewStructure {
  structure: AnatomyStructure;
}

/** The structures of a scan by name. One whose mark was taken out of the game isn't shown here either. */
export function itemsOf(library: Library, scan: AnatomyScan, review: AnatomyReview): ReviewItem[] {
  const marks = new Map(library.named.filter((mark) => mark.scan === scan.id).map((mark) => [mark.id, mark]));
  return review.structures
    .filter((item) => item.marks.every((id) => marks.has(id)))
    .map((item) => ({ ...item, ...(item.marks.some((id) => marks.get(id)!.plain) && { outlines: undefined }), structure: library.structures.get(item.id)! }))
    .sort((a, b) => a.structure.name.localeCompare(b.structure.name));
}

export interface Place {
  item: ReviewItem;
  spot: ReviewSpot;
  outline?: string;
}

/**
 * Where a structure is on an image: marked there, or on an image close by. Null when it isn't. One that is
 * outlined through the scan ends where its outlines do.
 */
export function placeOn(item: ReviewItem, image: number, reach: number): Place | null {
  const most = Object.keys(item.outlines ?? {}).length > 1 ? 0 : reach;
  for (let far = 0; far <= most; far++) {
    for (const at of far === 0 ? [image] : [image - far, image + far]) {
      if (item.spots[at]) return { item, spot: item.spots[at], outline: item.outlines?.[image] };
    }
  }
  return null;
}

export const placesOn = (items: ReviewItem[], image: number, reach: number): Place[] => items.flatMap((item) => placeOn(item, image, reach) ?? []);

/** How many structures each image names, from the first image Review shows to the last. */
export const countPlaces = (items: ReviewItem[], { from, to }: { from: number; to: number }, reach: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => placesOn(items, from + i, reach).length);

/** The closest image that names something, counted like `counts`. Null if none does. */
export function nearestNamed(counts: number[], slice: number): number | null {
  for (let far = 0; far < counts.length; far++) {
    if (counts[slice + far]) return slice + far;
    if (counts[slice - far]) return slice - far;
  }
  return null;
}

/** The place closest to a point of the picture, if it is within reach of a finger or the mouse. */
export function placeNear(places: Place[], [x, y]: [number, number], within: number): Place | null {
  let best: { place: Place; far: number } | null = null;
  for (const place of places) {
    const far = Math.hypot(place.spot[0] - x, place.spot[1] - y);
    if (far <= within && (!best || far < best.far)) best = { place, far };
  }
  return best?.place ?? null;
}

export interface SideName {
  place: Place;
  side: 'left' | 'right';
  /** The middle of the name, in the pixels of the picture. */
  y: number;
}

/**
 * Names beside the scan, each as level with its structure as the others allow. Both sides get about as many, and the
 * names further left go left, so that few lines cross.
 *
 * @param gap how far apart two names are, in the pixels of the picture
 */
export function layOutNames(places: Place[], { width, height }: { width: number; height: number }, gap: number): SideName[] {
  const sorted = [...places].sort((a, b) => a.spot[0] - b.spot[0]);
  const half = Math.ceil(places.length / 2);
  const onLeft = places.filter(({ spot }) => spot[0] < width / 2).length;
  const cut = Math.max(places.length - half - 2, Math.min(half + 2, onLeft));
  return [sorted.slice(0, cut), sorted.slice(cut)].flatMap((group, i) => {
    group.sort((a, b) => a.spot[1] - b.spot[1]);
    // Closer together if there are too many for the height
    const step = group.length > 1 ? Math.min(gap, (height - gap * 0.8) / (group.length - 1)) : gap;
    const [top, bottom] = [gap * 0.4, height - gap * 0.4];
    const ys = group.map(({ spot }) => spot[1]);
    ys.forEach((y, k) => (ys[k] = Math.max(y, k === 0 ? top : ys[k - 1] + step)));
    for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.min(ys[k], k === ys.length - 1 ? bottom : ys[k + 1] - step);
    return group.map((place, k) => ({ place, side: i === 0 ? ('left' as const) : ('right' as const), y: ys[k] }));
  });
}
