import type { AnatomyHighlight, AnatomyScan } from '@/types/anatomy';

interface HighlightLayerProps {
  scan: AnatomyScan;
  highlight: AnatomyHighlight;
  /** The image on screen, counted from 0 in the whole scan. */
  image: number;
  /** The image an arrow belongs to. An arrow would point at nothing on the others. */
  markedImage: number;
}

/** An arrow whose tip is at 0 0 and that comes from the top right. */
const ARROW = 'M2-2L8-26 14-20 46-52 52-46 20-14 26-8Z';
/** The arrow is drawn for a picture this large, and grows with it. */
const ARROW_EDGE = 500;

/**
 * The highlight of a question, drawn over the scan. It fills the same box as the picture and fits into it the
 * same way (`object-contain`), so it stays in place at every size. It goes inside the element that zooms.
 */
export default function HighlightLayer({ scan, highlight, image, markedImage }: HighlightLayerProps) {
  let shape = null;
  if ('outlines' in highlight) {
    const path = highlight.outlines[image];
    shape = path && <path d={path} fill="#fbbf24" fillOpacity={0.42} stroke="#fbbf24" strokeWidth={2} strokeLinejoin="round" fillRule="evenodd" vectorEffect="non-scaling-stroke" />;
  } else if (image === markedImage) {
    const { x, y, fromX, fromY } = highlight.arrow;
    const turn = 45 - (Math.atan2(-fromY, fromX) * 180) / Math.PI;
    const scale = Math.max(scan.width, scan.height) / ARROW_EDGE;
    shape = <path d={ARROW} transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`} fill="#fbbf24" stroke="#000" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />;
  }
  if (!shape) return null;
  return (
    <svg data-testid="highlight" viewBox={`0 0 ${scan.width} ${scan.height}`} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
      {shape}
    </svg>
  );
}
