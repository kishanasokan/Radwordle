'use client';

import { useEffect, useState } from 'react';
import type { FeaturedSeries } from '@/types/featured';
import Button from '@/components/ui/Button';
import { sliceUrl } from '@/lib/featuredImages';
import ViewerFrame, { type ViewerProps } from './ViewerFrame';

/** One picture that doesn't scroll: a radiograph, a pathology slide or a photo of a specimen. */
export default function SingleImage({ series, imageBase, ...frame }: ViewerProps & { series: FeaturedSeries }) {
  const url = sliceUrl(series.storage_prefix, 0, imageBase);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    if (state !== 'loading') return;
    let gone = false;
    const image = new Image();
    image.onload = async () => {
      await image.decode().catch(() => {}); // see SliceLoader
      if (!gone) setState('ready');
    };
    image.onerror = () => {
      if (!gone) setState('failed');
    };
    image.src = url;
    return () => {
      gone = true;
    };
  }, [url, state]);

  return (
    <ViewerFrame
      {...frame}
      label={series.label}
      description={series.label}
      picture={series}
      controls={
        state === 'failed' && (
          <div role="alert" className="absolute inset-x-0 top-12 mx-auto flex w-fit items-center gap-3 rounded-xl border-2 border-line bg-panel px-4 py-2 text-[14px]">
            This image didn’t load
            <Button size="sm" onClick={() => setState('loading')}>
              Try again
            </Button>
          </div>
        )
      }
    >
      {state === 'ready' && (
        // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed by featured:upload
        <img src={url} alt="" draggable={false} className="h-full w-full object-contain" />
      )}
    </ViewerFrame>
  );
}
