import { useState, type CSSProperties } from 'react';
import type { CaseIntro } from '@/types/featured';

/**
 * A short look at a picture: up to 16 of its images, one after another and back (plan §5.2, §6.12).
 * They are square frames side by side in one file, so its width / height is their number. Decoration
 * only, so screen readers skip it.
 */
export default function PreviewStrip({ url, label, sliceCount }: NonNullable<CaseIntro['strip']>) {
  // Known once the file is here
  const [frames, setFrames] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);
  const isMoving = frames > 1;
  // The images that featured:upload picked for the strip
  const numbers = Array.from({ length: frames }, (_, i) => Math.round((i * (sliceCount - 1)) / (frames - 1)) + 1);

  if (hasFailed) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="preview-strip"
      className="relative h-[clamp(96px,100vh-450px,200px)] bg-black"
      style={{ '--frames': frames } as CSSProperties}
    >
      <div className="h-full aspect-square mx-auto overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed by featured:upload */}
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setFrames(Math.round(naturalWidth / naturalHeight))}
          onError={() => setHasFailed(true)}
          className={`h-full max-w-none ${frames ? '' : 'opacity-0'} ${isMoving ? 'animate-strip' : ''}`}
        />
      </div>
      <div className="absolute inset-x-3.5 top-3 flex justify-between gap-3 font-mono font-semibold text-[11px] leading-4 text-[#d8c8f5]">
        <span className="truncate">{label}</span>
        {isMoving && (
          <span className="shrink-0 h-4 overflow-hidden text-right">
            <span className="block animate-strip-count">
              {numbers.map((number) => (
                <span key={number} className="block">
                  Im {number}/{sliceCount}
                </span>
              ))}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
