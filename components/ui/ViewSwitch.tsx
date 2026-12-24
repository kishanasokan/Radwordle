/** ViewSwitch: a row of joined buttons to choose what is shown, such as Daily or Featured Case. */
interface ViewSwitchProps<View extends string> {
  /** What screen readers call the group. */
  label: string;
  /** `purple` is for the Featured Case. */
  options: readonly { value: View; label: string; purple?: boolean }[];
  value: View;
  onChange: (value: View) => void;
}

export default function ViewSwitch<View extends string>({ label, options, value, onChange }: ViewSwitchProps<View>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl border-2 border-line bg-ground">
      {options.map((option) => {
        const isOn = option.value === value;
        const colour = !isOn ? 'text-muted hover:text-white' : option.purple ? 'bg-purple text-white' : 'bg-quiet text-white';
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
