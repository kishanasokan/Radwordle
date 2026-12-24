'use client';

import { useEffect, useEffectEvent, useRef, useState, type PointerEvent, type RefObject } from 'react';
import {
  createWheelCounter,
  dragPerSlice,
  limitZoom,
  NO_ZOOM,
  TAP_SCALE,
  zoomAround,
  type Point,
  type Size,
  type Zoom,
} from '@/lib/viewer';

const TAP_MS = 350;
const TAP_MOVE = 6;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_MOVE = 30;

interface Options {
  /** The picture's own size, so it can't be dragged out of sight. */
  picture: Size;
  /** Zooming works only in the full-screen view. */
  zoomable: boolean;
  /** Number of images in a stack. Leave out for a single image. */
  count?: number;
  /** Move this many images forward, or back when negative. */
  onMove?: (slices: number) => void;
  /** One tap, when the picture can't be zoomed. */
  onTap?: () => void;
  /** The player has scrolled or zoomed. */
  onUse?: () => void;
}

/**
 * Wheel, mouse and touch on a picture.
 *
 * One finger scrolls a stack, also while zoomed in. Two fingers zoom and move the picture. A mouse
 * has its wheel for scrolling, so while zoomed in dragging with it moves the picture instead.
 */
export function useZoomGestures(area: RefObject<HTMLElement | null>, { picture, zoomable, count, onMove, onTap, onUse }: Options) {
  const [zoom, setZoom] = useState(NO_ZOOM);
  const [glide, setGlide] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; middle: Point; zoom: Zoom } | null>(null);
  /** The drag or tap in progress. Null once a second finger has joined, until all are lifted. */
  const press = useRef<{ from: Point; last: Point; at: number; moved: boolean } | null>(null);
  const lastTap = useRef({ at: 0, x: 0, y: 0 });
  const [countWheel] = useState(createWheelCounter);

  const frame = () => area.current!.getBoundingClientRect();
  /** Measured from the middle of the frame. */
  const place = ({ x, y }: Point): Point => {
    const box = frame();
    return { x: x - box.left - box.width / 2, y: y - box.top - box.height / 2 };
  };
  const show = (next: Zoom, animate = false) => {
    setGlide(animate);
    setZoom(limitZoom(next, frame(), picture));
    onUse?.();
  };

  const onWheel = useEffectEvent((event: WheelEvent) => {
    // A trackpad pinch arrives as a wheel with ctrlKey
    const pinching = event.ctrlKey || event.metaKey;
    if (zoomable && (pinching || !onMove)) {
      event.preventDefault();
      const change = Math.exp(-event.deltaY * (pinching && Math.abs(event.deltaY) < 50 ? 0.01 : 0.002));
      show(zoomAround(zoom, zoom.scale * change, place({ x: event.clientX, y: event.clientY })));
    } else if (onMove && !pinching) {
      event.preventDefault();
      const slices = countWheel(event);
      if (slices !== 0) {
        onMove(slices);
        onUse?.();
      }
    }
  });

  useEffect(() => {
    const element = area.current!;
    const listener = (event: WheelEvent) => onWheel(event);
    // Not through React, whose wheel listeners can't stop the page from scrolling
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, [area]);

  const startPinch = () => {
    const [a, b] = pointers.current.values();
    pinch.current = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      middle: place({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
      zoom,
    };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    area.current!.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size === 1) {
      press.current = { from: point, last: point, at: event.timeStamp, moved: false };
    } else {
      press.current = null;
      if (zoomable && pointers.current.size === 2) startPinch();
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);

    if (pinch.current) {
      const [a, b] = pointers.current.values();
      const { distance, middle, zoom: start } = pinch.current;
      const scale = (start.scale * Math.hypot(a.x - b.x, a.y - b.y)) / distance;
      show(zoomAround(start, scale, middle, place({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })));
      return;
    }

    const drag = press.current;
    if (!drag) return;
    if (Math.hypot(point.x - drag.from.x, point.y - drag.from.y) > TAP_MOVE) drag.moved = true;
    if (zoom.scale > 1 && (event.pointerType === 'mouse' || !onMove)) {
      show({ ...zoom, x: zoom.x + point.x - drag.last.x, y: zoom.y + point.y - drag.last.y });
      drag.last = point;
    } else if (onMove && count) {
      const perSlice = dragPerSlice(frame().height, count);
      const slices = Math.trunc((point.y - drag.last.y) / perSlice);
      if (slices !== 0) {
        drag.last = { x: point.x, y: drag.last.y + slices * perSlice };
        onMove(slices);
        onUse?.();
      }
    }
  };

  const onPointerEnd = (event: PointerEvent) => {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pointers.current.size < 2) pinch.current = null;
    const tap = press.current;
    press.current = null;
    if (event.type !== 'pointerup' || !tap || tap.moved || event.timeStamp - tap.at > TAP_MS) return;

    if (!zoomable) {
      onTap?.();
      return;
    }
    const { at, x, y } = lastTap.current;
    const isSecond = event.timeStamp - at < DOUBLE_TAP_MS && Math.hypot(event.clientX - x, event.clientY - y) < DOUBLE_TAP_MOVE;
    lastTap.current = { at: isSecond ? 0 : event.timeStamp, x: event.clientX, y: event.clientY };
    if (isSecond) show(zoom.scale > 1 ? NO_ZOOM : zoomAround(zoom, TAP_SCALE, place({ x: event.clientX, y: event.clientY })), true);
  };

  return {
    zoom,
    glide,
    resetZoom: () => show(NO_ZOOM, true),
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
  };
}
