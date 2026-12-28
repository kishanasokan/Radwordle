'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { FeaturedSeries } from '@/types/featured';
import Button from '@/components/ui/Button';
import { sliceUrl } from '@/lib/featuredImages';
import { getSliceLoader } from '@/lib/sliceLoader';
import { clampSlice } from '@/lib/viewer';
import SliceSlider from './SliceSlider';
import ViewerButton from './ViewerButton';
import ViewerFrame, { type ViewerProps } from './ViewerFrame';

const PLAY_PER_SECOND = 12;
const COUNTER_MS = 1000;
const PAGE = 10;
const KEYS: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  PageDown: PAGE,
  End: Infinity,
  ArrowUp: -1,
  ArrowLeft: -1,
  PageUp: -PAGE,
  Home: -Infinity,
};

const DESKTOP = '(min-width: 1024px)';
function subscribeToWidth(listener: () => void) {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

interface StackViewerProps extends ViewerProps {
  series: Pick<FeaturedSeries, 'label' | 'storage_prefix' | 'slice_count' | 'width' | 'height'>;
  /** The image on screen, counted from 0. The page keeps it, so it can remember one per picture. */
  slice: number;
  onSliceChange: (slice: number) => void;
  /** Adds a button that returns to this image, counted from 0. It shows while another one is on screen. */
  resetSlice?: number;
  /** What that button says. */
  resetLabel?: string;
  /** Drawn on the picture, and zoomed with it. */
  overlay?: ReactNode;
}

/** A stack of images that scrolls like the viewer at a reading station. */
export default function StackViewer({ series, slice, onSliceChange, resetSlice, resetLabel, overlay, imageBase, onExpand, ...frame }: StackViewerProps) {
  const { label, storage_prefix: prefix, slice_count: count, width, height } = series;
  const loader = useMemo(
    () => getSliceLoader(Array.from({ length: count }, (_, i) => sliceUrl(prefix, i, imageBase))),
    [prefix, count, imageBase]
  );
  useSyncExternalStore(loader.subscribe, () => loader.version, () => 0);
  const vertical = useSyncExternalStore(subscribeToWidth, () => !window.matchMedia(DESKTOP).matches, () => true);
  const [playing, setPlaying] = useState(false);
  const [counting, setCounting] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  // ── Downloading and drawing ────────────────────────────────────────────────

  useEffect(() => loader.moveTo(slice), [loader, slice]);
  useEffect(() => loader.start(), [loader]);

  const image = loader.closest(slice);
  useLayoutEffect(() => {
    if (image) canvas.current!.getContext('2d', { alpha: false })?.drawImage(image, 0, 0, width, height);
  }, [image, width, height]);

  // ── Moving ─────────────────────────────────────────────────────────────────

  /** Where the player has got to. The page hears about it once per screen refresh. */
  const target = useRef(slice);
  const refresh = useRef(0);
  const counterTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!refresh.current) target.current = slice;
  }, [slice]);

  const goTo = (next: number) => {
    setCounting(true);
    clearTimeout(counterTimer.current);
    counterTimer.current = setTimeout(() => setCounting(false), COUNTER_MS);
    target.current = next;
    refresh.current ||= requestAnimationFrame(() => {
      refresh.current = 0;
      onSliceChange(target.current);
    });
  };
  const jump = (next: number) => {
    setPlaying(false);
    goTo(next);
  };
  const move = (slices: number) => jump(clampSlice(target.current + slices, count));

  useEffect(
    () => () => {
      cancelAnimationFrame(refresh.current);
      refresh.current = 0;
      clearTimeout(counterTimer.current);
    },
    []
  );

  const playNext = useEffectEvent(() => {
    const next = (target.current + 1) % count;
    // Waits for an image that is still on its way
    if (loader.has(next) || loader.failed) goTo(next);
  });
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => playNext(), 1000 / PLAY_PER_SECOND);
    return () => clearInterval(timer);
  }, [playing]);

  const onKeyDown = (event: KeyboardEvent) => {
    const slices = KEYS[event.key];
    if (slices === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    move(slices);
  };

  // ── The picture ────────────────────────────────────────────────────────────

  const controls = (
    <>
      <span
        aria-hidden="true"
        className={
          'absolute top-2 rounded-md bg-black/60 px-1.5 py-1 font-mono text-[12px] font-semibold leading-none tabular-nums pointer-events-none transition-opacity duration-200 ' +
          (frame.expanded ? 'right-16 ' : 'right-2 ') +
          (counting ? 'opacity-100' : 'opacity-0')
        }
      >
        Im {slice + 1}/{count}
      </span>
      {image && (
        <>
          <SliceSlider slice={slice} count={count} vertical={vertical} onChange={jump} onKeyDown={onKeyDown} />
          <ViewerButton label={playing ? 'Pause' : 'Play through the images'} onClick={() => setPlaying(!playing)} className="left-0.5 bottom-0.5">
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </ViewerButton>
        </>
      )}
      {resetSlice !== undefined && slice !== resetSlice && (
        <button
          type="button"
          onClick={() => jump(resetSlice)}
          title="Back to where the scan opened"
          className="absolute left-2 top-2 flex min-h-11 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border-2 border-line bg-panel/90 px-3 text-[13px] font-semibold hover:bg-hover"
        >
          <RotateCcw size={15} aria-hidden="true" />
          {resetLabel}
        </button>
      )}
      {loader.failed && (
        <div role="alert" className="absolute inset-x-0 top-12 mx-auto flex w-fit items-center gap-3 rounded-xl border-2 border-line bg-panel px-4 py-2 text-[14px]">
          Some images didn’t load
          <Button size="sm" onClick={() => loader.retry()}>
            Try again
          </Button>
        </div>
      )}
      {loader.loaded < count && !loader.failed && (
        <div role="progressbar" aria-label="Loading images" aria-valuemin={0} aria-valuemax={count} aria-valuenow={loader.loaded} className="absolute inset-x-0 bottom-0 h-[3px] pointer-events-none">
          <div className="h-full origin-left bg-[var(--viewer-accent,#c4a6f5)]" style={{ transform: `scaleX(${loader.loaded / count})` }} />
        </div>
      )}
    </>
  );

  return (
    <ViewerFrame
      {...frame}
      label={label}
      description={`${label || 'Scan'}, image ${slice + 1} of ${count}. Use arrow keys to change slice.`}
      picture={series}
      count={count}
      onMove={move}
      onKeyDown={onKeyDown}
      onExpand={
        onExpand &&
        (() => {
          setPlaying(false);
          onExpand();
        })
      }
      controls={controls}
    >
      <canvas ref={canvas} width={width} height={height} className="h-full w-full object-contain" />
      {overlay}
    </ViewerFrame>
  );
}
