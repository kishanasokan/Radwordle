'use client';

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type Ref } from 'react';
import { useZoomGestures } from '@/hooks/useZoomGestures';
import { ARROW, ARROW_EDGE } from '@/lib/anatomy/arrow';
import type { Picture } from '@/lib/anatomy/pictures';
import { clampSlice } from '@/lib/viewer';
import HighlightLayer from './HighlightLayer';

const TAP_MOVE = 6;

/** Where the arrow should point. The image counts from 0 in the whole scan, and the place is in the scan's pixels. */
export interface NewTip {
  image: number;
  tip: [x: number, y: number];
}

interface ArrowCheckScanProps {
  picture: Picture;
  /** A tap says where the arrow should point. */
  isMoving: boolean;
  newTip: NewTip | null;
  onTip: (tip: NewTip) => void;
  ref?: Ref<{ move: (images: number) => void }>;
}

/** The scan with the arrow that is checked, and in blue where it should point instead. */
export default function ArrowCheckScan({ picture, isMoving, newTip, onTip, ref }: ArrowCheckScanProps) {
  const { scan, mark, count, start, loader } = picture;
  const [slice, setSlice] = useState(start);
  const [showHighlight, setShowHighlight] = useState(true);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useSyncExternalStore(loader.subscribe, () => loader.version, () => 0);
  const highlight = useSyncExternalStore(picture.subscribe, () => picture.highlight, () => null);
  useEffect(() => loader.start(), [loader]);
  useEffect(() => loader.moveTo(slice), [loader, slice]);
  const shown = loader.closest(slice);
  useLayoutEffect(() => {
    if (shown) canvas.current!.getContext('2d', { alpha: false })?.drawImage(shown, 0, 0, scan.width, scan.height);
  }, [shown, scan]);

  const move = (images: number) => setSlice((now) => clampSlice(now + images, count));
  useImperativeHandle(ref, () => ({ move }));
  const { zoom, resetZoom, handlers } = useZoomGestures(area, { picture: scan, zoomable: true, count: count > 1 ? count : undefined, onMove: count > 1 ? move : undefined });

  const press = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (event: PointerEvent) => {
    press.current = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    handlers.onPointerDown(event);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (press.current && (!event.isPrimary || Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > TAP_MOVE)) press.current = null;
    handlers.onPointerMove(event);
  };
  const onPointerUp = (event: PointerEvent) => {
    const isTap = press.current !== null;
    press.current = null;
    if (!isMoving) return handlers.onPointerUp(event);
    // Not a tap for the zoom, for which two would zoom in
    handlers.onPointerCancel({ ...event, type: 'pointercancel' });
    if (!isTap || !loader.has(slice)) return;
    const box = canvas.current!.getBoundingClientRect();
    const fit = Math.min(box.width / scan.width, box.height / scan.height);
    const x = (event.clientX - box.left - (box.width - scan.width * fit) / 2) / fit;
    const y = (event.clientY - box.top - (box.height - scan.height * fit) / 2) / fit;
    if (x < 0 || y < 0 || x > scan.width || y > scan.height) return;
    onTip({ image: mark.from + slice, tip: [Math.round(x * 10) / 10, Math.round(y * 10) / 10] });
  };

  const isHere = loader.has(slice);
  const [fromX, fromY] = highlight?.from ?? [0.707, -0.707];
  const scale = Math.max(scan.width, scan.height) / ARROW_EDGE / zoom.scale;
  return (
    <div className="absolute inset-0 select-none overflow-hidden bg-black">
      <div
        ref={area}
        role="img"
        aria-label={`${scan.title}, image ${slice + 1} of ${count}, with an arrow`}
        {...handlers}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className={`absolute inset-0 touch-none [-webkit-touch-callout:none] ${isMoving ? 'cursor-crosshair' : 'cursor-ns-resize'}`}
      >
        <div className="relative h-full w-full" style={{ transform: zoom.scale > 1 ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : undefined }}>
          <canvas ref={canvas} width={scan.width} height={scan.height} className="h-full w-full object-contain" />
          {highlight && isHere && <HighlightLayer scan={scan} highlight={highlight} image={mark.from + slice} showHighlight={showHighlight} zoom={zoom.scale} />}
          {newTip && newTip.image === mark.from + slice && isHere && (
            <svg viewBox={`0 0 ${scan.width} ${scan.height}`} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
              <path
                data-testid="new arrow"
                d={ARROW}
                transform={`translate(${newTip.tip[0]} ${newTip.tip[1]}) rotate(${45 - (Math.atan2(-fromY, fromX) * 180) / Math.PI}) scale(${scale})`}
                fill="#67e8f9"
                stroke="#000"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          )}
        </div>
      </div>
      <div className="absolute inset-x-3 top-3 flex justify-between gap-2">
        {slice !== start && (
          <button type="button" className="min-h-11 cursor-pointer rounded-xl bg-black/80 px-3 font-semibold ring-1 ring-white/30" onClick={() => setSlice(start)}>
            To the arrow
          </button>
        )}
        {highlight?.outlines && (
          <button type="button" aria-pressed={showHighlight} className="ml-auto min-h-11 cursor-pointer rounded-xl bg-black/80 px-3 font-semibold ring-1 ring-white/30" onClick={() => setShowHighlight(!showHighlight)}>
            {showHighlight ? 'Hide highlight' : 'Show highlight'}
          </button>
        )}
      </div>
      {zoom.scale > 1 && (
        <button type="button" onClick={resetZoom} className="absolute bottom-14 left-1/2 min-h-11 -translate-x-1/2 cursor-pointer rounded-xl bg-black/80 px-3 font-semibold tabular-nums ring-1 ring-white/30">
          {zoom.scale.toFixed(1)}× · Reset
        </button>
      )}
      {(loader.failed || picture.highlightFailed) && (
        <button
          type="button"
          className="absolute left-1/2 top-1/2 min-h-11 -translate-x-1/2 cursor-pointer rounded-xl bg-white px-4 font-semibold text-black"
          onClick={() => {
            if (picture.highlightFailed) picture.loadHighlight();
            if (loader.failed) loader.retry();
          }}
        >
          Part of this didn’t load. Try again
        </button>
      )}
      {count > 1 && (
        <label className="absolute inset-x-3.5 bottom-1.5 flex items-center gap-3 text-[13px] tabular-nums">
          <span className="relative flex flex-1 items-center">
            <span className="pointer-events-none absolute top-1.5 size-2.5 -translate-x-1/2 rounded-full bg-amber" style={{ left: `${((start + 0.5) / count) * 100}%` }} />
            <input type="range" min={0} max={count - 1} value={slice} onChange={(event) => setSlice(Number(event.target.value))} onPointerUp={(event) => event.currentTarget.blur()} aria-label="Image in the scan" className="m-0 h-11 w-full cursor-pointer [accent-color:#fff]" />
          </span>
          {slice + 1}/{count}
        </label>
      )}
    </div>
  );
}
