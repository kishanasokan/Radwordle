import type { FeaturedSeries } from '@/types/featured';
import SingleImage from './SingleImage';
import StackViewer from './StackViewer';
import type { ViewerProps } from './ViewerFrame';

interface PictureViewerProps extends ViewerProps {
  series: FeaturedSeries;
  /** For a stack: the image on screen, counted from 0. Starts at startIndex(series). */
  slice: number;
  onSliceChange: (slice: number) => void;
}

/** The right viewer for a picture. A new picture starts fresh: not zoomed, not playing, and fading in. */
export default function PictureViewer({ slice, onSliceChange, ...props }: PictureViewerProps) {
  const key = props.series.storage_prefix;
  return props.series.kind === 'stack' ? (
    <StackViewer key={key} slice={slice} onSliceChange={onSliceChange} {...props} />
  ) : (
    <SingleImage key={key} {...props} />
  );
}
