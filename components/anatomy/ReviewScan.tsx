'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useZoomGestures } from '@/hooks/useZoomGestures';
import { ARROW, ARROW_EDGE } from '@/lib/anatomy/arrow';
import { imageUrl } from '@/lib/anatomy/pictures';
import { layOutNames, nearestNamed, placeNear, type Place } from '@/lib/anatomy/review';
import { SliceLoader } from '@/lib/sliceLoader';
import type { AnatomyScan } from '@/types/anatomy';
import { HighlightToggle } from './HighlightButton';
import styles from './anatomy.module.css';

/** Between two names beside the scan, on screen. */
const NAME_GAP = 28;
/** How close to a structure a tap or the mouse must be, on screen. */
const TAP_REACH = 26;
const MOUSE_REACH = 16;
const TAP_MOVE = 6;

interface ReviewScanProps {
  base: string;
  scan: AnatomyScan;
  /** Counted from 0 at the first image Review shows. */
  slice: number;
  /** What can be named on this image. */
  places: Place[];
  /** How many names each image has. */
  counts: number[];
  /** The structure that is shown, by id. */
  active: string | null;
  /** The colored area too, and not only the arrow. */
  showHighlight: boolean;
  /** Null if nothing in this scan has a highlight. */
  onHighlight: (() => void) | null;
  onSlice: (slice: number) => void;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
}

/**
 * The scan in Review mode (ANATOMY_PLAN.md §4): a dot on every structure, and on wide screens its name beside the scan.
 * The one that is picked has an arrow, and its highlight if the player wants it. Give it a new `key` for each scan.
 */
export default function ReviewScan({ base, scan, slice, places, counts, active, showHighlight, onHighlight, onSlice, onPick, onHover }: ReviewScanProps) {
  const count = counts.length;
  const [loader] = useState(() => {
    const made = new SliceLoader(counts.map((_, i) => imageUrl(base, scan, scan.review.from + i)));
    made.moveTo(slice);
    return made;
  });
  const [showNames, setShowNames] = useState(true);
  /** Screen pixels for each pixel of the scan. */
  const [scale, setScale] = useState(1);
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useSyncExternalStore(loader.subscribe, () => loader.version, () => 0);
  useEffect(() => loader.start(), [loader]);
  useEffect(() => loader.moveTo(slice), [loader, slice]);

  const image = loader.closest(slice);
  useLayoutEffect(() => {
    if (image) canvas.current!.getContext('2d', { alpha: false })?.drawImage(image, 0, 0, scan.width, scan.height);
  }, [image, scan]);

  useLayoutEffect(() => {
    const element = box.current!;
    const measure = () => setScale(element.clientWidth / scan.width || 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scan]);

  const { handlers } = useZoomGestures(area, {
    picture: scan,
    zoomable: false,
    count: count > 1 ? count : undefined,
    onMove: count > 1 ? (images) => onSlice(slice + images) : undefined,
  });
  // The dots don't take taps themselves: a finger that lands on one must still be able to scroll, and dots can be
  // closer together than a finger is wide
  const press = useRef<{ x: number; y: number } | null>(null);
  const placeAt = (event: PointerEvent, reach: number) => {
    const { left, top } = box.current!.getBoundingClientRect();
    return placeNear(places, [(event.clientX - left) / scale, (event.clientY - top) / scale], reach / scale);
  };
  const onPointerDown = (event: PointerEvent) => {
    press.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
    handlers.onPointerDown(event);
  };
  const onPointerMove = (event: PointerEvent) => {
    handlers.onPointerMove(event);
    if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > TAP_MOVE) press.current = null;
    if (event.pointerType === 'mouse' && event.buttons === 0) onHover(placeAt(event, MOUSE_REACH)?.item.id ?? null);
  };
  const onPointerUp = (event: PointerEvent) => {
    handlers.onPointerUp(event);
    const place = press.current && placeAt(event, event.pointerType === 'mouse' ? MOUSE_REACH : TAP_REACH);
    press.current = null;
    if (place) onPick(place.item.id);
  };

  const shown = places.find(({ item }) => item.id === active);
  const names = showNames ? layOutNames(places, scan, NAME_GAP / scale) : [];
  const line = ({ place: { spot }, side, y }: (typeof names)[number]) => `M${side === 'left' ? -0.022 * scan.width : 1.022 * scan.width} ${y.toFixed(1)}L${spot[0]} ${spot[1]}`;
  const nearest = places.length === 0 ? nearestNamed(counts, slice) : null;
  const most = Math.max(1, ...counts);
  const percent = (x: number, y: number) => ({ left: `${(x / scan.width) * 100}%`, top: `${(y / scan.height) * 100}%` });

  return (
    <section className={styles.reviewView} aria-label="Scan">
      <div
        ref={area}
        className={styles.reviewStage}
        {...handlers}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => onHover(null)}
        style={{ cursor: count > 1 ? 'ns-resize' : 'default', '--ratio': scan.width / scan.height } as React.CSSProperties}
      >
        <div ref={box} className={styles.reviewBox} style={{ aspectRatio: `${scan.width} / ${scan.height}` }}>
          <canvas ref={canvas} width={scan.width} height={scan.height} role="img" aria-label={`${scan.title}${count > 1 ? `, image ${slice + 1} of ${count}` : ''}`} className="h-full w-full" />
          {/* While an image is on its way another one shows, on which everything would be in the wrong place */}
          {loader.has(slice) && (
            <>
              <svg viewBox={`0 0 ${scan.width} ${scan.height}`} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
                {names.map((name) => {
                  const isOn = name.place === shown;
                  return <path key={name.place.item.id} d={line(name)} className={styles.notOnPhone} stroke={isOn ? '#fbbf24' : '#fff'} strokeOpacity={isOn ? 1 : 0.55} strokeWidth={isOn ? 2 : 1} fill="none" vectorEffect="non-scaling-stroke" />;
                })}
                {showHighlight && shown?.outline && (
                  <path data-testid="highlight" d={shown.outline} fill="#fbbf24" fillOpacity={0.34} stroke="#fbbf24" strokeWidth={2} strokeLinejoin="round" fillRule="evenodd" vectorEffect="non-scaling-stroke" />
                )}
                {shown && (
                  <path
                    data-testid="arrow"
                    d={ARROW}
                    transform={`translate(${shown.spot[0]} ${shown.spot[1]}) rotate(${45 - (Math.atan2(-shown.spot[3], shown.spot[2]) * 180) / Math.PI}) scale(${Math.max(scan.width, scan.height) / ARROW_EDGE})`}
                    fill="#fbbf24"
                    stroke="#000"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              {places.map((place) => (
                <button
                  key={place.item.id}
                  type="button"
                  aria-label={place.item.structure.name}
                  aria-pressed={place === shown}
                  data-hidden={place === shown || undefined}
                  className={styles.dot}
                  style={percent(place.spot[0], place.spot[1])}
                  onClick={() => onPick(place.item.id)}
                  onFocus={() => onHover(place.item.id)}
                  onBlur={() => onHover(null)}
                />
              ))}
              {names.map(({ place, side, y }) => (
                <span
                  key={place.item.id}
                  aria-hidden="true"
                  data-on={place === shown || undefined}
                  className={`${styles.sideName} ${styles.notOnPhone}`}
                  style={{ [side === 'left' ? 'right' : 'left']: '102.6%', top: percent(0, y).top }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerUp={(event) => event.stopPropagation()}
                  onPointerMove={(event) => event.stopPropagation()}
                  onPointerEnter={(event) => event.pointerType === 'mouse' && onHover(place.item.id)}
                  onPointerLeave={() => onHover(null)}
                  onClick={() => onPick(place.item.id)}
                >
                  {place.item.structure.name}
                </span>
              ))}
              {shown && (
                <span
                  className={`${styles.tip} ${showNames ? styles.phoneOnly : ''}`}
                  style={{
                    top: `${Math.min(92, (shown.spot[1] / scan.height) * 100 + 5)}%`,
                    ...(shown.spot[0] > scan.width / 2 ? { right: `${103 - (shown.spot[0] / scan.width) * 100}%` } : { left: `${(shown.spot[0] / scan.width) * 100 + 3}%` }),
                  }}
                >
                  {shown.item.structure.name}
                </span>
              )}
            </>
          )}
        </div>
        <button type="button" className={`${styles.onScan} ${styles.notOnPhone}`} onPointerDown={(event) => event.stopPropagation()} onClick={() => setShowNames(!showNames)}>
          {showNames ? 'Hide names' : 'Show names'}
        </button>
        {onHighlight && <HighlightToggle isOn={showHighlight} onToggle={onHighlight} className={styles.onScanRight} />}
        {nearest !== null && (
          <div className={styles.unnamed} onPointerDown={(event) => event.stopPropagation()}>
            No names on this image
            <button type="button" className={styles.chip} onClick={() => onSlice(nearest)}>
              Go to the nearest
            </button>
          </div>
        )}
        {loader.failed && (
          <div role="alert" className={styles.unnamed} onPointerDown={(event) => event.stopPropagation()}>
            Part of this scan didn’t load
            <button type="button" className={styles.chip} onClick={() => loader.retry()}>
              Try again
            </button>
          </div>
        )}
      </div>

      {count > 1 && (
        <div className={styles.strip}>
          <button type="button" className={styles.plain} aria-label="Previous image" disabled={slice === 0} onClick={() => onSlice(slice - 1)}>
            <ChevronLeft size={22} />
          </button>
          <label className={styles.slider}>
            {/* Taller where more is named */}
            <span className={styles.ticks} aria-hidden="true">
              {counts.map((named, i) => (
                <span key={i} data-on={i === slice || undefined} style={{ height: named ? `${Math.round(18 + (82 * named) / most)}%` : 2 }} />
              ))}
            </span>
            <input
              type="range"
              min={0}
              max={count - 1}
              value={slice}
              onChange={(event) => onSlice(Number(event.target.value))}
              onPointerUp={(event) => event.currentTarget.blur()}
              aria-label="Image in the scan"
              aria-valuetext={`Image ${slice + 1} of ${count}`}
            />
          </label>
          <button type="button" className={styles.plain} aria-label="Next image" disabled={slice === count - 1} onClick={() => onSlice(slice + 1)}>
            <ChevronRight size={22} />
          </button>
          <span className="min-w-[60px] text-right text-[13px] tabular-nums">
            {slice + 1} of {count}
          </span>
        </div>
      )}
    </section>
  );
}
