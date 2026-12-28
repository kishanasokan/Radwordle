import { ARROW, ARROW_EDGE } from '@/lib/anatomy/arrow';
import type { AnatomyHighlight, AnatomyScan } from '@/types/anatomy';

interface HighlightLayerProps {
  scan: AnatomyScan;
  highlight: AnatomyHighlight;
  /** The image on screen, counted from 0 in the whole scan. */
  image: number;
  /** The colored area too, and not only the arrow. */
  showHighlight: boolean;
  /** The edge of the area, which covers nothing, also without the highlight. */
  showEdge?: boolean;
  /** How far the player zoomed in. The arrow keeps its size on screen. */
  zoom?: number;
}

/**
 * The arrow of a question and its highlight, drawn over the scan. They fill the same box as the picture and fit
 * into it the same way (`object-contain`), so they stay in place at every size. It goes inside the element that zooms.
 */
export default function HighlightLayer({ scan, highlight, image, showHighlight, showEdge = false, zoom = 1 }: HighlightLayerProps) {
  const outline = (showHighlight || showEdge) && highlight.outlines?.[image];
  const tip = highlight.arrows[image];
  if (!outline && !tip) return null;
  const [fromX, fromY] = highlight.from;
  const turn = 45 - (Math.atan2(-fromY, fromX) * 180) / Math.PI;
  const scale = Math.max(scan.width, scan.height) / ARROW_EDGE / zoom;
  return (
    <svg viewBox={`0 0 ${scan.width} ${scan.height}`} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
      {outline && (
        <path data-testid={showHighlight ? 'highlight' : 'edge'} d={outline} fill={showHighlight ? '#fbbf24' : 'none'} fillOpacity={0.36} stroke="#fbbf24" strokeOpacity={0.9} strokeWidth={1.5} strokeLinejoin="round" fillRule="evenodd" vectorEffect="non-scaling-stroke" />
      )}
      {tip && (
        <path data-testid="arrow" d={ARROW} transform={`translate(${tip[0]} ${tip[1]}) rotate(${turn}) scale(${scale})`} fill="#fbbf24" stroke="#000" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}
