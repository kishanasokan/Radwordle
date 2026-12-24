import { preloadOrder } from './viewer';

const AT_ONCE = 6;
const TRIES = 3;
const RETRY_MS = 1000;

/**
 * Downloads the images of one stack, six at a time, starting with the one on screen and moving
 * outward. When the player scrolls ahead, the images around the new place come next.
 *
 * Works only while a viewer shows the stack. What is already here stays, so going back to a picture
 * is instant.
 */
export class SliceLoader {
  private images: (HTMLImageElement | undefined)[];
  private asked = new Set<number>();
  private failures = new Map<number, number>();
  private active = 0;
  private viewers = 0;
  private position = 0;
  private listeners = new Set<() => void>();
  /** Goes up with every change, so a component knows when to look again. */
  version = 0;

  constructor(private urls: string[]) {
    this.images = new Array(urls.length);
  }

  get loaded() {
    return this.images.filter(Boolean).length;
  }

  /** True once some images could not be downloaded and nothing else is on its way. */
  get failed() {
    const lost = [...this.failures.values()].filter((times) => times >= TRIES).length;
    return lost > 0 && lost + this.loaded === this.urls.length;
  }

  /** The image if it is here, or else the closest one that is. */
  closest(slice: number): HTMLImageElement | undefined {
    const found = preloadOrder(this.urls.length, slice).find((i) => this.images[i]);
    return found === undefined ? undefined : this.images[found];
  }

  has(slice: number) {
    return this.images[slice] !== undefined;
  }

  /** Starts or resumes the download. Returns a function that pauses it. */
  start = () => {
    this.viewers++;
    this.fill();
    return () => {
      this.viewers--;
    };
  };

  moveTo(slice: number) {
    this.position = slice;
  }

  retry() {
    for (const [i, times] of this.failures) if (times >= TRIES) this.asked.delete(i);
    this.failures.clear();
    this.changed();
    this.fill();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private changed() {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }

  private fill() {
    if (this.viewers === 0) return;
    for (const i of preloadOrder(this.urls.length, this.position)) {
      if (this.active >= AT_ONCE) return;
      if (!this.asked.has(i)) this.download(i);
    }
  }

  private async download(i: number) {
    this.asked.add(i);
    this.active++;
    const image = new Image();
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = this.urls[i];
      });
      // Decoded now, so showing it later doesn't hold up scrolling. Safari sometimes refuses to
      // decode ahead of time when memory is short. The image is still fine to draw.
      await image.decode().catch(() => {});
      this.images[i] = image;
    } catch {
      const times = (this.failures.get(i) ?? 0) + 1;
      this.failures.set(i, times);
      if (times < TRIES) {
        setTimeout(() => {
          this.asked.delete(i);
          this.fill();
        }, RETRY_MS * times);
      }
    }
    this.active--;
    this.changed();
    this.fill();
  }
}

const loaders = new Map<string, SliceLoader>();

/** The one loader for these images, shared by the viewer on the page and the full-screen one. */
export function getSliceLoader(urls: string[]): SliceLoader {
  let loader = loaders.get(urls[0]);
  if (!loader) {
    loader = new SliceLoader(urls);
    loaders.set(urls[0], loader);
  }
  return loader;
}
