import { useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import type { ArchiveProgress } from '@/lib/archive';
import type { DaySystems } from '@/lib/archiveSystems';
import { ORGAN_SYSTEMS, type OrganSystem } from '@/lib/organSystems';

interface SystemChipsProps {
  systems: DaySystems | undefined;
  days: ArchiveProgress['days'];
  value: OrganSystem | null;
  onChange: (value: OrganSystem | null) => void;
}

/**
 * The ten organ systems, each with how many of its days are finished. Choosing one shows only its days,
 * and choosing it again shows them all. Until the list is loaded they hold their place, without numbers.
 */
export default function SystemChips({ systems, days, value, onChange }: SystemChipsProps) {
  const row = useRef<HTMLDivElement>(null);

  const progress = useMemo(() => {
    const counts = new Map(ORGAN_SYSTEMS.map((system) => [system, { finished: 0, total: 0 }]));
    systems?.forEach((names, day) => {
      for (const name of names) {
        const count = counts.get(name)!;
        count.total += 1;
        if (days.has(day)) count.finished += 1;
      }
    });
    return counts;
  }, [systems, days]);

  // On phones the row scrolls sideways. Back from a puzzle, the chosen one must be in view
  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (chip) row.current!.scrollLeft = chip.offsetLeft - (row.current!.clientWidth - chip.offsetWidth) / 2;
  }, []);

  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={row}
        role="group"
        aria-label="Organ system"
        className="relative flex gap-1.5 max-lg:-mx-5 max-lg:px-5 max-lg:overflow-x-auto [scrollbar-width:none] lg:grid lg:grid-cols-5"
      >
        {ORGAN_SYSTEMS.map((system) => {
          const { finished, total } = progress.get(system)!;
          const isOn = system === value;
          return (
            <button
              key={system}
              type="button"
              aria-pressed={isOn}
              aria-label={total > 0 ? `${system}, ${finished} of ${total} finished` : system}
              disabled={total === 0}
              onClick={() => onChange(isOn ? null : system)}
              className={
                'shrink-0 flex items-center justify-center gap-1.5 h-11 px-2.5 lg:px-1 rounded-xl border-2 font-semibold text-[13px] leading-[1.2] ' +
                'whitespace-nowrap cursor-pointer touch-manipulation active:translate-y-px motion-reduce:active:translate-y-0 disabled:pointer-events-none ' +
                (isOn ? 'border-amber bg-quiet text-white' : 'border-line bg-panel text-white hover:bg-hover')
              }
            >
              <span className="flex max-lg:gap-1.5 lg:max-xl:flex-col xl:gap-1.5 items-center">
                {system}
                {total > 0 && <span className="font-medium text-[12px] text-muted">{finished}/{total}</span>}
              </span>
              {isOn && <X size={14} strokeWidth={3} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {value && <p className="max-lg:text-center text-[13px] leading-[1.3] text-muted">Knowing the organ system is a small hint.</p>}
    </div>
  );
}
