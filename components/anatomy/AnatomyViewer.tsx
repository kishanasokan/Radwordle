'use client';

import type { AnatomyStop } from '@/types/anatomy';
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { useZoomGestures } from '@/hooks/useZoomGestures';
import { clampSlice } from '@/lib/viewer';
import { hasEdge, type Picture } from '@/lib/anatomy/pictures';
import HighlightLayer from './HighlightLayer';

/** Scrolling on to the next structure: this long for each image, but never longer than the maximum. */
const TRAVEL_MS = 45;
const MAX_TRAVEL_MS = 1100;

export interface ViewerHandle {
  /** Moves this many images forward, or back when negative. */
  move: (images: number) => void;
}

const STOP_COLORS = { right: 'size-2 bg-[#5dbb98]', wrong: 'size-2 bg-[#ff6b7c]', now: 'z-10 size-3 bg-amber', next: 'size-2 bg-white/50' };

interface AnatomyViewerProps {
  picture: Picture;
  /** The arrow is always there. */
  showHighlight: boolean;
  /** In a set: where its structures are, marked above the slider. */
  stops?: AnatomyStop[];
  /** Buttons over the picture. */
  children?: ReactNode;
  ref?: Ref<ViewerHandle>;
}

/**
 * The scan of a question with its arrow and highlight (ANATOMY_PLAN.md §6). Scrolling, dragging and zooming are the
 * Featured Case's (`useZoomGestures`). Both are inside the part that zooms, so they move with the scan.
 * Give it a new `key` for each question, or in a set for each stack: then it scrolls on to the next structure by
 * itself. It fills the space it is given.
 */
export default function AnatomyViewer({ picture, showHighlight, stops = [], children, ref }: AnatomyViewerProps) {
  const { scan, mark, count, start, loader } = picture;
  const isStack = count > 1;
  const [slice, setSlice] = useState(start);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useSyncExternalStore(loader.subscribe, () => loader.version, () => 0);
  const highlight = useSyncExternalStore(picture.subscribe, () => picture.highlight, () => null);
  const highlightFailed = useSyncExternalStore(picture.subscribe, () => picture.highlightFailed, () => false);

  useEffect(() => loader.start(), [loader]);
  useEffect(() => loader.moveTo(slice), [loader, slice]);

  const image = loader.closest(slice);
  useLayoutEffect(() => {
    if (image) canvas.current!.getContext('2d', { alpha: false })?.drawImage(image, 0, 0, scan.width, scan.height);
  }, [image, scan]);

  /** The scroll to the next structure. A player who scrolls stops it. */
  const travel = useRef(0);
  const goTo = (change: (at: number) => number) => {
    cancelAnimationFrame(travel.current);
    setSlice((at) => clampSlice(change(at), count));
  };
  const move = (images: number) => goTo((at) => at + images);
  useImperativeHandle(ref, () => ({ move }));
  const { zoom, glide, resetZoom, handlers } = useZoomGestures(area, {
    picture: scan,
    zoomable: true,
    count: isStack ? count : undefined,
    onMove: isStack ? move : undefined,
  });
  const scrollOn = useEffectEvent(() => {
    if (zoom.scale > 1) resetZoom();
    if (slice === start) return;
    const distance = start - slice;
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.min(MAX_TRAVEL_MS, 150 + Math.abs(distance) * TRAVEL_MS);
    let began: number | null = null;
    const step = (now: number) => {
      began ??= now;
      const part = ms === 0 ? 1 : Math.min(1, (now - began) / ms);
      // Slower at both ends
      setSlice(Math.round(start - distance * (1 - part * part * (3 - 2 * part))));
      if (part < 1) travel.current = requestAnimationFrame(step);
    };
    travel.current = requestAnimationFrame(step);
  });
  useEffect(() => {
    scrollOn();
    return () => cancelAnimationFrame(travel.current);
  }, [picture]);
  const isZoomed = zoom.scale > 1;
  const isFailed = highlightFailed || loader.failed;
  // While an image is on its way the closest one shows, and the highlight would be in the wrong place on it
  const isHere = loader.has(slice);
  const span = { left: `${((mark.first - mark.from) / count) * 100}%`, width: `${((mark.last - mark.first + 1) / count) * 100}%` };

  return (
    <div className="absolute inset-0 select-none overflow-hidden bg-black text-white">
      <div
        ref={area}
        role="img"
        aria-label={`${scan.title}${isStack ? `, image ${slice + 1} of ${count}` : ''}, with an arrow at one structure`}
        {...handlers}
        className={`absolute inset-0 touch-none [-webkit-touch-callout:none] ${isZoomed ? 'cursor-grab active:cursor-grabbing' : isStack ? 'cursor-ns-resize' : ''}`}
      >
        <div
          className={`relative h-full w-full ${glide ? 'transition-transform duration-[250ms] motion-reduce:transition-none' : ''}`}
          style={{ transform: isZoomed || glide ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : undefined }}
        >
          <canvas ref={canvas} width={scan.width} height={scan.height} className="h-full w-full object-contain" />
          {highlight && isHere && <HighlightLayer scan={scan} highlight={highlight} image={mark.from + slice} showHighlight={showHighlight} showEdge={hasEdge(picture)} zoom={zoom.scale} />}
        </div>
      </div>

      {isStack && (
        <label className="absolute inset-x-3.5 bottom-1.5 flex items-center gap-3 text-[13px] tabular-nums">
          <span className="relative flex flex-1 items-center">
            <span data-testid="span" className="pointer-events-none absolute bottom-1 h-1 rounded-sm bg-amber" style={span} />
            {stops.map(({ id, image: at, state }) => (
              <span
                key={id}
                data-testid={`stop ${state}`}
                className={`pointer-events-none absolute top-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${STOP_COLORS[state]}`}
                style={{ left: `${((at - mark.from + 0.5) / count) * 100}%` }}
              />
            ))}
            <input
              type="range"
              min={0}
              max={count - 1}
              value={slice}
              onChange={(event) => goTo(() => Number(event.target.value))}
              aria-label="Image in the stack"
              aria-valuetext={`Image ${slice + 1} of ${count}`}
              // A key press on it belongs to the slider, and the answer box keeps the focus after a tap
              onPointerUp={(event) => event.currentTarget.blur()}
              className="relative m-0 h-11 w-full cursor-pointer bg-transparent opacity-90 [accent-color:#fff]"
            />
          </span>
          <span className="min-w-11 text-right">
            {slice + 1}/{count}
          </span>
        </label>
      )}
      {children}
      {isZoomed && (
        <button
          type="button"
          onClick={resetZoom}
          className="absolute bottom-14 left-1/2 min-h-11 -translate-x-1/2 cursor-pointer whitespace-nowrap rounded-xl border-2 border-[#6b5b5e] bg-black/85 px-4 text-[14px] font-semibold tabular-nums"
        >
          {zoom.scale.toFixed(1)}× · Reset
        </button>
      )}
      {isFailed && (
        <div role="alert" className="absolute inset-x-0 top-1/2 mx-auto flex w-fit -translate-y-1/2 items-center gap-3 rounded-xl bg-white px-4 py-2 text-[15px] text-[#2b1216]">
          Part of this scan didn’t load
          <button
            type="button"
            onClick={() => {
              if (highlightFailed) picture.loadHighlight();
              if (loader.failed) loader.retry();
            }}
            className="min-h-11 cursor-pointer rounded-xl bg-[#cf2439] px-4 font-baloo-2 font-bold text-white"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
