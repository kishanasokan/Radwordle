export type Filter = 'all' | 'daily' | 'featured';

const OPTIONS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'daily', label: 'Daily' },
  { value: 'featured', label: 'Featured Case' },
];

/** Chooses between the dailies, the Featured Cases and both. */
export default function ArchiveFilter({ value, onChange }: { value: Filter; onChange: (value: Filter) => void }) {
  return (
    <div role="group" aria-label="Show" className="flex gap-1 rounded-xl border-2 border-line bg-ground">
      {OPTIONS.map((option) => {
        const isOn = option.value === value;
        const colour = !isOn ? 'text-muted hover:text-white' : option.value === 'featured' ? 'bg-purple text-white' : 'bg-quiet text-white';
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isOn}
            onClick={() => onChange(option.value)}
            className={`flex-1 h-11 px-2 rounded-[10px] font-baloo-2 font-bold text-[14px] whitespace-nowrap cursor-pointer touch-manipulation ${colour}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
