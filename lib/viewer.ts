/** The arithmetic of the image viewer: which image, how far to zoom, and what to download next. */

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Keeps an image number inside a stack of `count` images. */
export const clampSlice = (slice: number, count: number) => clamp(Math.round(slice), 0, count - 1);

/**
 * How far a drag travels per image. One swipe down the picture covers most of a long stack, and a
 * short one doesn't race past.
 */
export const dragPerSlice = (height: number, count: number) => clamp(height / count, 3, 8);

const LINE_HEIGHT = 16;
const WHEEL_PER_SLICE = 24;

/**
 * Turns wheel events into images. One click of a mouse wheel is one image, however far the browser
 * says it went. A trackpad sends many small steps, which add up.
 */
export function createWheelCounter() {
  let travelled = 0;
  return ({ deltaY, deltaMode }: Pick<WheelEvent, 'deltaY' | 'deltaMode'>): number => {
    const distance = clamp(deltaMode === 0 ? deltaY : deltaY * LINE_HEIGHT, -WHEEL_PER_SLICE, WHEEL_PER_SLICE);
    if (distance * travelled < 0) travelled = 0;
    travelled += distance;
    const slices = Math.trunc(travelled / WHEEL_PER_SLICE);
    travelled -= slices * WHEEL_PER_SLICE;
    return slices;
  };
}

/** The order to download a stack in: the image on screen, then outward from it. */
export function preloadOrder(count: number, start: number): number[] {
  const order = [start];
  for (let away = 1; order.length < count; away++) {
    if (start + away < count) order.push(start + away);
    if (start - away >= 0) order.push(start - away);
  }
  return order;
}

export interface Point {
  x: number;
  y: number;
}

/** How the picture is zoomed. x and y are how far it has moved from the middle of the frame. */
export interface Zoom extends Point {
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
export const MAX_SCALE = 5;
export const TAP_SCALE = 2.5;

/** Keeps the picture in reach: its edge can't be pulled inside the frame's. */
export function limitZoom({ scale, x, y }: Zoom, frame: Size, picture: Size): Zoom {
  const fit = Math.min(frame.width / picture.width, frame.height / picture.height);
  const limitX = Math.max(0, (picture.width * fit * scale - frame.width) / 2);
  const limitY = Math.max(0, (picture.height * fit * scale - frame.height) / 2);
  return { scale, x: clamp(x, -limitX, limitX), y: clamp(y, -limitY, limitY) };
}

/**
 * Zooms to `scale` and keeps what was under `from` under `to`. For two fingers, those are the
 * points between them before and after the move. Both are measured from the middle of the frame.
 */
export function zoomAround(zoom: Zoom, scale: number, from: Point, to: Point = from): Zoom {
  const next = clamp(scale, 1, MAX_SCALE);
  const change = next / zoom.scale;
  return { scale: next, x: to.x - (from.x - zoom.x) * change, y: to.y - (from.y - zoom.y) * change };
}
