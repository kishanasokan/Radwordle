import { LockKeyhole } from 'lucide-react';
import type { FeaturedSeries } from '@/types/featured';

interface StudyRowProps {
  series: FeaturedSeries[];
  /** The picture on screen. */
  current: FeaturedSeries;
  isOpen: (stage: number) => boolean;
  /** Whether a stage opened just now. Its dots pop. */
  isJustOpened: (stage: number) => boolean;
  /** Whether a picture has opened that the player hasn't looked at yet. */
  isNew: (picture: FeaturedSeries) => boolean;
  onPick: (picture: FeaturedSeries) => void;
}

const GAP = 10;

/**
 * The case's pictures as boxes on a line, under the desktop picture (FEATURED_PLAN.md §6.4). A locked
 * one says when it opens and never what it is: its name would be a hint.
 *
 * A box can be 70 to 650px wide, so the text goes by the width of its own box. The longest names,
 * such as "CT Coronal C+ portal venous phase", need up to three lines.
 */
export default function StudyRow({ series, current, isOpen, isJustOpened, isNew, onPick }: StudyRowProps) {
  const count = series.length;
  const lastOpen = series.findLastIndex((picture) => isOpen(picture.stage_order));
  // The line goes from the middle of the first box to the middle of the last
  const inset = `calc((100% - ${(count - 1) * GAP}px) / ${count * 2})`;

  return (
    <nav aria-label="Pictures" className="relative">
      <div aria-hidden="true" className="absolute top-[5px] h-0.5 bg-line" style={{ left: inset, right: inset }}>
        <div
          data-testid="row-fill"
          className="h-full origin-left bg-teal transition-transform duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${count > 1 ? lastOpen / (count - 1) : 0})` }}
        />
      </div>
      <ol className="relative flex" style={{ gap: GAP }}>
        {series.map((picture) => {
          const { picture_no, label, stage_order, slice_count } = picture;
          const open = isOpen(stage_order);
          const isCurrent = picture_no === current.picture_no;
          let line = 'border-line bg-line';
          if (open) line = isCurrent ? 'border-amber bg-amber' : 'border-teal bg-teal';
          let box = 'border-dashed border-white/[.16] bg-white/[.03] text-muted';
          if (open) box = isCurrent ? 'border-[#c4a6f5] bg-purple' : 'border-line bg-panel cursor-pointer hover:bg-hover active:translate-y-px';

          return (
            <li key={picture_no} className="flex-1 min-w-0 flex flex-col items-center">
              <span
                aria-hidden="true"
                className={`size-3 rounded-full border-2 ${line} ${open ? '' : 'bg-ground!'} ${open && isJustOpened(stage_order) ? 'animate-dot' : ''}`}
              />
              <span aria-hidden="true" className={`w-0.5 h-2.5 ${line}`} />
              <button
                type="button"
                disabled={!open}
                aria-label={open ? undefined : `Locked, unlocks after guess ${stage_order}`}
                aria-current={isCurrent || undefined}
                title={open ? label : undefined}
                onClick={() => onPick(picture)}
                className={`@container relative w-full h-[58px] rounded-[14px] border-2 ${box}`}
              >
                {open ? (
                  <span className="flex flex-col items-center justify-center gap-0.5 px-1 @min-[140px]:px-2.5">
                    <span className="font-baloo-2 font-bold text-[12px] leading-[1.05] line-clamp-3 break-words @min-[130px]:text-[13px] @min-[180px]:line-clamp-2 @min-[180px]:text-[16px]">
                      {label}
                    </span>
                    <span className={`text-[11px] leading-none @min-[180px]:text-[13px] ${isCurrent ? '' : 'text-muted'}`}>
                      {slice_count} image{slice_count === 1 ? '' : 's'}
                    </span>
                  </span>
                ) : (
                  <span className="flex flex-col items-center justify-center gap-x-[7px] gap-y-0.5 px-1 text-[12px] font-semibold leading-[1.1] @min-[130px]:flex-row @min-[130px]:text-[14px]">
                    <LockKeyhole size={16} aria-hidden="true" className="flex-shrink-0" />
                    After guess {stage_order}
                  </span>
                )}
                {isNew(picture) && (
                  <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-ground bg-warning">
                    <span className="sr-only">New</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
