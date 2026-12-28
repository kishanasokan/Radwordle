'use client';

import { useState } from 'react';
import { preload } from 'react-dom';
import { IMAGE_BASE, sliceUrl } from '@/lib/featuredImages';
import type { DailyStack } from '@/lib/dailyStack';
import FullScreenView from './featured/FullScreenView';
import StackViewer from './featured/StackViewer';
import type { ViewerProps } from './featured/ViewerFrame';
import StackMarks from './StackMarks';

interface DailyStackViewerProps {
  stack: DailyStack;
  /** The result of the first guess, which colours the frame. */
  ring?: ViewerProps['ring'];
  /** Whether the player has guessed, so the arrow may show. */
  showMarks: boolean;
  isFullScreen: boolean;
  onFullScreenChange: (isOpen: boolean) => void;
  /** Where the images are, when not at the site's own address. */
  imageBase?: string;
}

/**
 * The daily's picture when it is a scan to scroll through. It opens on the image with the finding,
 * and its Reset button returns there. The page and the full screen show the same image.
 */
export default function DailyStackViewer({ stack, ring, showMarks, isFullScreen, onFullScreenChange, imageBase = IMAGE_BASE }: DailyStackViewerProps) {
  // The opening image starts to download before the page's code has arrived
  preload(sliceUrl(stack.prefix, stack.start, imageBase), { as: 'image', fetchPriority: 'high' });
  const [slice, setSlice] = useState(stack.start);
  const viewer = {
    series: { label: '', storage_prefix: stack.prefix, slice_count: stack.count, width: stack.width, height: stack.height },
    slice,
    onSliceChange: setSlice,
    resetSlice: stack.start,
    imageBase,
    overlay: showMarks && slice === stack.start && <StackMarks stack={stack} />,
  };

  return (
    <div className="h-full w-full [--viewer-accent:var(--amber)]">
      <StackViewer {...viewer} ring={ring} onExpand={() => onFullScreenChange(true)} />
      {isFullScreen && (
        <FullScreenView onClose={() => onFullScreenChange(false)}>
          <StackViewer {...viewer} expanded />
        </FullScreenView>
      )}
    </div>
  );
}
