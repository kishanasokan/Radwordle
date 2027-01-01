'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ZoomIn } from 'lucide-react';
import { useZoomGestures } from '@/hooks/useZoomGestures';
import type { checkAnswer } from '@/lib/gameLogic';
import type { Size } from '@/lib/viewer';
import ViewerButton from './ViewerButton';

type GuessResult = ReturnType<typeof checkAnswer>;

const RING: Record<GuessResult, string> = {
  correct: 'border-ring-success',
  partial: 'border-ring-warning',
  incorrect: 'border-ring-error',
};

const HINT_KEY = 'radiordle_viewer_hint';
const HINT_MS = 5000;

function hintSeen() {
  try {
    return localStorage.getItem(HINT_KEY) !== null;
  } catch {
    return true; // nowhere to remember it, so it would come back every time
  }
}

/** What StackViewer and SingleImage have in common. */
export interface ViewerProps {
  /** The result of the last guess, which colours the frame. */
  ring?: GuessResult;
  /** Fills the screen and can be zoomed. The page draws the close button. */
  expanded?: boolean;
  /** Adds the button that opens the full-screen view. */
  onExpand?: () => void;
  /** Where the images are, when not at the site's own address. */
  imageBase?: string;
}

interface ViewerFrameProps extends Omit<ViewerProps, 'imageBase'> {
  /** Its name in the corner. Without one the corner stays empty. */
  label?: string;
  /** What a screen reader says for the picture. */
  description: string;
  picture: Size;
  /** The picture itself, filling the frame. */
  children: ReactNode;
  /** Drawn over the picture. */
  controls?: ReactNode;
  /** For a stack: its number of images, and what to do when the player scrolls. */
  count?: number;
  onMove?: (slices: number) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
}

/**
 * The black frame around a picture, with its name, the button for the full-screen view, and zooming
 * in that view. It fills the space it is given. Its sizes are final on-screen sizes, whatever the
 * page zoom, which also keeps pointer positions exact.
 */
export default function ViewerFrame({
  label,
  description,
  picture,
  children,
  controls,
  count,
  onMove,
  onKeyDown,
  ring,
  expanded = false,
  onExpand,
}: ViewerFrameProps) {
  const area = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState(() => expanded && !hintSeen());
  const { zoom, glide, resetZoom, handlers } = useZoomGestures(area, {
    picture,
    zoomable: expanded,
    count,
    onMove,
    // On a stack a tap is too easily a scroll that didn't happen, so only its button opens it
    onTap: onMove ? undefined : onExpand,
    onUse: () => setHint(false),
  });
  const zoomed = zoom.scale > 1;

  useEffect(() => {
    if (!hint) return;
    try {
      localStorage.setItem(HINT_KEY, 'seen');
    } catch {
      // Not remembered, which is harmless
    }
    const timer = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  let cursor = onMove ? 'cursor-ns-resize' : '';
  if (zoomed) cursor = 'cursor-grab active:cursor-grabbing';
  else if (!onMove && onExpand) cursor = 'cursor-zoom-in';

  return (
    <div
      className={
        'actual-size relative h-full w-full overflow-hidden bg-black text-white select-none ' +
        (expanded ? '' : `rounded-[18px] border-[3px] transition-colors duration-300 ${ring ? RING[ring] : 'border-line'}`)
      }
    >
      <div
        ref={area}
        role="img"
        aria-label={description}
        tabIndex={onKeyDown ? 0 : undefined}
        onKeyDown={onKeyDown}
        {...handlers}
        className={`absolute inset-0 touch-none focus-visible:outline-offset-[-3px] [-webkit-touch-callout:none] ${cursor}`}
      >
        <div
          className={`h-full w-full ${glide ? 'transition-transform duration-[250ms] motion-reduce:transition-none' : ''}`}
          style={{ transform: zoomed || glide ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : undefined }}
        >
          <div className="h-full w-full animate-picture">{children}</div>
        </div>
      </div>

      {label && (
        <span className="absolute left-2 top-2 max-w-[65%] truncate rounded-md bg-black/60 px-1.5 py-1 font-mono text-[12px] font-semibold leading-none pointer-events-none">
          {label}
        </span>
      )}
      {controls}
      {onExpand && (
        <ViewerButton label="Open full screen" onClick={onExpand} className="right-0.5 bottom-0.5">
          <ZoomIn size={19} />
        </ViewerButton>
      )}
      {zoomed && (
        <button
          type="button"
          onClick={resetZoom}
          className="absolute left-1/2 bottom-14 min-h-11 -translate-x-1/2 cursor-pointer whitespace-nowrap rounded-xl border-2 border-line bg-panel px-4 text-[14px] font-semibold tabular-nums"
        >
          {zoom.scale.toFixed(1)}× · Reset
        </button>
      )}
      {hint && (
        <p className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl bg-black/75 px-3.5 py-2 text-[14px] font-semibold pointer-events-none">
          <span className="pointer-coarse:hidden">{onMove ? 'Scroll for more images · ' : 'Scroll or '}double-click to zoom</span>
          <span className="hidden pointer-coarse:inline">{onMove ? 'Drag to scroll · pinch or double-tap to zoom' : 'Pinch or double-tap to zoom'}</span>
        </p>
      )}
    </div>
  );
}
