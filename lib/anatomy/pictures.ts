import type { AnatomyHighlight, AnatomyMark, AnatomyScan } from '@/types/anatomy';
import { SliceLoader } from '../sliceLoader';
import { dataUrl } from './dataUrl';
import { isSameStack } from './sets';

/** Where a scan's files are, in the image storage or on this computer. */
export const imageUrl = (base: string, { folder }: AnatomyScan, image: number) => `${base}/${folder}/${String(image).padStart(4, '0')}.webp`;
export const highlightUrl = (base: string, { folder }: AnatomyScan, { file }: AnatomyMark) => dataUrl(base, `${folder}/${file}.json`);

/** What one question shows: its images, counted from 0 at the first one a player can see, and its highlight. */
export interface Picture {
  scan: AnatomyScan;
  mark: AnatomyMark;
  count: number;
  /** The image it opens on. */
  start: number;
  loader: SliceLoader;
  /** Null until it is here. */
  highlight: AnatomyHighlight | null;
  /** Hears about the highlight, or that it couldn't be loaded. */
  subscribe: (listener: () => void) => () => void;
  highlightFailed: boolean;
  /** Downloads the highlight again after it failed. */
  loadHighlight: () => void;
}

/** Whether the edge of the outline shows from the start, because the arrow alone could seem to mean only a part. */
export const hasEdge = ({ mark, highlight }: Picture): boolean => mark.whole === true && highlight?.outlines?.[mark.image] !== undefined;

/** The question on screen, the next two, and a few before, so that a mistake can be looked at again at once. */
const KEPT = 8;
const pictures = new Map<string, Picture>();

function createPicture(base: string, scan: AnatomyScan, mark: AnatomyMark): Picture {
  const listeners = new Set<() => void>();
  const count = mark.to - mark.from + 1;
  const start = mark.image - mark.from;
  // In a set the next question is often on the same images
  let loader = [...pictures.values()].find((other) => other.scan === scan && isSameStack(other.mark, mark))?.loader;
  if (!loader) {
    loader = new SliceLoader(Array.from({ length: count }, (_, i) => imageUrl(base, scan, mark.from + i)));
    loader.moveTo(start);
  }
  const picture: Picture = {
    scan,
    mark,
    count,
    start,
    loader,
    highlight: null,
    highlightFailed: false,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadHighlight: async () => {
      picture.highlightFailed = false;
      try {
        const response = await fetch(highlightUrl(base, scan, mark));
        if (!response.ok) throw new Error(String(response.status));
        const { outlines, ...arrow }: AnatomyHighlight = await response.json();
        picture.highlight = mark.plain || !outlines ? arrow : { ...arrow, outlines };
      } catch {
        picture.highlightFailed = true;
      }
      listeners.forEach((listener) => listener());
    },
  };
  picture.loadHighlight();
  return picture;
}

/** The picture of a question. The same one each time, so what was downloaded ahead is there when it opens. */
export function getPicture(base: string, scan: AnatomyScan, mark: AnatomyMark): Picture {
  // A set shows more images around the same mark
  const key = `${mark.id} ${mark.from} ${mark.to}`;
  const picture = pictures.get(key) ?? createPicture(base, scan, mark);
  // The most recently used ones stay
  pictures.delete(key);
  pictures.set(key, picture);
  for (const old of [...pictures.keys()].slice(0, -KEPT)) pictures.delete(old);
  return picture;
}
