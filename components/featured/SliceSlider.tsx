'use client';

import type { KeyboardEvent, PointerEvent } from 'react';
import { clamp, clampSlice } from '@/lib/viewer';

interface SliceSliderProps {
  slice: number;
  count: number;
  /** Down the right side on phones and tablets, along the bottom on desktop. */
  vertical: boolean;
  onChange: (slice: number) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

/** The bar for jumping through a stack. The browser's own slider can't stand upright on every phone. */
export default function SliceSlider({ slice, count, vertical, onChange, onKeyDown }: SliceSliderProps) {
  const at = `${(slice / (count - 1)) * 100}%`;

  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = vertical ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width;
    onChange(clampSlice(clamp(share, 0, 1) * (count - 1), count));
  };

  return (
    <div
      role="slider"
      aria-label="Slice"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={slice + 1}
      aria-valuetext={`Image ${slice + 1} of ${count}`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        follow(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
      }}
      className={
        'absolute cursor-pointer touch-none rounded-xl focus-visible:outline-offset-[-3px] ' +
        (vertical ? 'right-0 top-16 bottom-14 w-11' : 'bottom-0.5 left-14 right-16 h-11')
      }
    >
      <div className={`absolute rounded-full bg-white/30 ${vertical ? 'inset-y-0 left-5 w-1' : 'inset-x-0 top-5 h-1'}`}>
        <div className="rounded-full bg-[var(--viewer-accent,#c4a6f5)] lg:bg-[var(--viewer-accent,#e9e4f5)]" style={vertical ? { height: at } : { width: at, height: '100%' }} />
        <div
          className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black/60 bg-white"
          style={vertical ? { left: '50%', top: at } : { top: '50%', left: at }}
        />
      </div>
    </div>
  );
}
