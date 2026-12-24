'use client';

import { useState } from 'react';
import FullScreenView from '@/components/featured/FullScreenView';
import PictureViewer from '@/components/featured/PictureViewer';
import Button from '@/components/ui/Button';
import { startIndex } from '@/lib/featuredImages';
import { TEST_PICTURES } from './testPictures';

const RINGS = [
  { name: 'No guess', ring: undefined },
  { name: 'Not quite', ring: 'incorrect' },
  { name: 'Close', ring: 'partial' },
  { name: 'Correct', ring: 'correct' },
] as const;

/** The image viewer on its own, with invented pictures. There is no game here and nothing is sent. */
export default function ViewerDemo({ imageBase }: { imageBase: string }) {
  const [open, setOpen] = useState(0);
  const [slices, setSlices] = useState<Record<number, number>>({});
  const [ring, setRing] = useState(0);
  const [fullScreen, setFullScreen] = useState(false);

  const series = TEST_PICTURES[open];
  const viewer = {
    series,
    slice: slices[series.picture_no] ?? startIndex(series),
    onSliceChange: (slice: number) => setSlices((before) => ({ ...before, [series.picture_no]: slice })),
    imageBase,
  };
  const pictures = TEST_PICTURES.map(({ id, label }, i) => (
    <Button key={id} size="sm" variant={i === open ? 'purple' : 'quiet'} aria-pressed={i === open} onClick={() => setOpen(i)}>
      {label.split(',')[0]}
    </Button>
  ));

  return (
    <main data-mode="featured" className="min-h-screen bg-ground text-white">
      <div className="actual-size mx-auto max-w-[690px] space-y-4 px-5 py-5">
        <h1 className="font-baloo-2 text-[24px] font-extrabold leading-tight">Image viewer</h1>
        <div className="flex flex-wrap gap-2">{pictures}</div>
        <div className="aspect-[5/4] lg:aspect-square">
          <PictureViewer {...viewer} ring={RINGS[ring].ring} onExpand={() => setFullScreen(true)} />
        </div>
        <p className="pt-2 text-[14px] text-muted">Frame color after a guess</p>
        <div className="flex flex-wrap gap-2">
          {RINGS.map(({ name }, i) => (
            <Button key={name} size="sm" variant={i === ring ? 'purple' : 'quiet'} aria-pressed={i === ring} onClick={() => setRing(i)}>
              {name}
            </Button>
          ))}
        </div>
      </div>
      {fullScreen && (
        <FullScreenView onClose={() => setFullScreen(false)} footer={<div className="flex flex-wrap justify-center gap-2 p-3">{pictures}</div>}>
          <PictureViewer {...viewer} expanded />
        </FullScreenView>
      )}
    </main>
  );
}
