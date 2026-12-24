import { useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { ORGAN_SYSTEMS, type OrganSystem } from '@/lib/organSystems';
import { SYSTEM_HINT, type SystemFilterProps } from './SystemChips';

/** The organ systems under 1024px: a field that opens a list of them over the page. */
export default function SystemList({ progress, value, onChange }: SystemFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const close = () => {
    setIsOpen(false);
    field.current?.focus({ preventScroll: true });
  };

  const renderOption = (system: OrganSystem | null) => {
    const { finished, total } = system ? progress.get(system)! : { finished: 0, total: 0 };
    const isOn = system === value;
    return (
      <button
        key={system}
        type="button"
        aria-pressed={isOn}
        aria-label={total > 0 ? `${system}, ${finished} of ${total} finished` : undefined}
        disabled={system !== null && total === 0}
        onClick={() => {
          onChange(system);
          close();
        }}
        className={
          'flex items-center gap-2 w-full h-11 px-3 rounded-lg text-left font-semibold text-[15px] cursor-pointer touch-manipulation ' +
          `disabled:pointer-events-none ${isOn ? 'bg-quiet' : 'hover:bg-hover active:bg-hover'}`
        }
      >
        {system ?? 'All systems'}
        {isOn && <Check size={16} strokeWidth={3} className="text-amber" aria-hidden="true" />}
        {total > 0 && <span className="ml-auto font-medium text-[13px] text-muted">{finished}/{total}</span>}
      </button>
    );
  };

  return (
    <div
      // Open, it covers the title and the filter, which stay in place while the page scrolls
      className={`relative flex flex-col gap-1.5 ${isOpen ? 'z-[62]' : ''}`}
      onKeyDown={(e) => {
        if (isOpen && e.key === 'Escape') close();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setIsOpen(false);
      }}
    >
      {isOpen && <div aria-hidden="true" onClick={close} className="fixed inset-0 bg-black/50" />}
      <button
        ref={field}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={
          'relative flex items-center gap-2 h-11 px-3 rounded-xl border-2 bg-panel text-[14px] cursor-pointer touch-manipulation ' +
          (value ? 'border-amber' : 'border-line')
        }
      >
        <span className="text-muted">Organ system</span>{' '}
        <span className="ml-auto font-semibold">{value ?? 'All'}</span>
        <ChevronDown size={18} aria-hidden="true" className={isOpen ? 'rotate-180' : ''} />
      </button>
      {isOpen && (
        <div
          id={listId}
          role="group"
          aria-label="Organ system"
          className="absolute top-[calc(44px+0.375rem)] inset-x-0 p-1 rounded-xl border-2 border-line bg-panel"
        >
          {[null, ...ORGAN_SYSTEMS].map(renderOption)}
        </div>
      )}
      {value && <p className="text-center text-[13px] leading-[1.3] text-muted">{SYSTEM_HINT}</p>}
    </div>
  );
}
