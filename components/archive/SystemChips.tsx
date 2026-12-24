import { X } from 'lucide-react';
import type { SystemProgress } from '@/lib/archiveSystems';
import { ORGAN_SYSTEMS, type OrganSystem } from '@/lib/organSystems';

export interface SystemFilterProps {
  progress: SystemProgress;
  value: OrganSystem | null;
  onChange: (value: OrganSystem | null) => void;
}

export const SYSTEM_HINT = 'Knowing the organ system is a small hint.';

/**
 * The ten organ systems below the calendars, each with how many of its days are finished. Choosing one
 * shows only its days, and choosing it again shows them all. Until the list is loaded they hold their
 * place, without numbers.
 */
export default function SystemChips({ progress, value, onChange }: SystemFilterProps) {
  return (
    <section className="flex flex-col gap-1.5">
      <p className="text-[13px] leading-[1.3] text-muted">
        <span className="font-semibold text-white">Organ system</span>
        {value && ` · ${SYSTEM_HINT}`}
      </p>
      <div role="group" aria-label="Organ system" className="grid grid-cols-5 gap-1.5">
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
                'flex items-center justify-center gap-1.5 h-11 px-1 rounded-xl border-2 font-semibold text-[13px] leading-[1.2] text-white ' +
                'whitespace-nowrap cursor-pointer touch-manipulation active:translate-y-px motion-reduce:active:translate-y-0 disabled:pointer-events-none ' +
                (isOn ? 'border-amber bg-quiet' : 'border-line bg-panel hover:bg-hover')
              }
            >
              <span className="flex max-xl:flex-col xl:gap-1.5 items-center">
                {system}
                {total > 0 && <span className="font-medium text-[12px] text-muted">{finished}/{total}</span>}
              </span>
              {isOn && <X size={14} strokeWidth={3} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
