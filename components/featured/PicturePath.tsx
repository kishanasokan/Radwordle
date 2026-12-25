import { LockKeyhole } from 'lucide-react';
import { shortStudyName } from '@/lib/studyNames';
import type { FeaturedSeries } from '@/types/featured';

interface PicturePathProps {
  series: FeaturedSeries[];
  /** The picture on screen. */
  current: FeaturedSeries;
  isOpen: (stage: number) => boolean;
  /** Whether a stage opened just now. Its dots pop. */
  isJustOpened: (stage: number) => boolean;
  onPick: (picture: FeaturedSeries) => void;
}

/**
 * The case's pictures as steps on a line, under 1024px (FEATURED_PLAN.md §6.3). A locked one says when it
 * opens and never what it is: its name would be a hint. Phones have room for "MR" and "After 2" only. The
 * picture itself has the full name on it.
 */
export default function PicturePath({ series, current, isOpen, isJustOpened, onPick }: PicturePathProps) {
  const lastOpen = series.findLastIndex((picture) => isOpen(picture.stage_order));
  // The line goes from the middle of the first step to the middle of the last
  const inset = `${50 / series.length}%`;

  return (
    <nav aria-label="Pictures" className="relative flex-shrink-0">
      <div aria-hidden="true" className="absolute top-[7px] h-0.5 bg-line" style={{ left: inset, right: inset }}>
        <div
          data-testid="path-fill"
          className="h-full origin-left bg-teal transition-transform duration-[450ms] motion-reduce:transition-none"
          style={{ transform: `scaleX(${series.length > 1 ? lastOpen / (series.length - 1) : 0})` }}
        />
      </div>
      <ol className="relative flex">
        {series.map((picture) => {
          const open = isOpen(picture.stage_order);
          const isCurrent = picture.picture_no === current.picture_no;
          const name = open ? picture.label : `Locked, unlocks after guess ${picture.stage_order}`;
          return (
            <li key={picture.picture_no} className="flex-1 min-w-0">
              <button
                type="button"
                disabled={!open}
                aria-label={name}
                aria-current={isCurrent || undefined}
                title={name}
                onClick={() => onPick(picture)}
                className="flex flex-col items-center gap-1 w-full h-11 rounded-lg enabled:cursor-pointer touch-manipulation focus-visible:-outline-offset-2"
              >
                <span className="flex items-center justify-center h-4">
                  {open ? (
                    <span
                      className={
                        `rounded-full transition-colors ${isJustOpened(picture.stage_order) ? 'animate-dot' : ''} ` +
                        (isCurrent ? 'size-3 bg-amber ring-3 ring-amber/35' : 'size-2.5 bg-teal')
                      }
                    />
                  ) : (
                    <span className="px-1.5 bg-ground text-dim">
                      <LockKeyhole size={16} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span className={`px-0.5 text-[11px] font-semibold leading-3 text-center ${isCurrent ? 'text-white' : 'text-muted'}`}>
                  <span className="sm:hidden whitespace-nowrap">{open ? shortStudyName(picture) : `After ${picture.stage_order}`}</span>
                  <span className="max-sm:hidden line-clamp-2 break-words">{open ? picture.label : `After guess ${picture.stage_order}`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
