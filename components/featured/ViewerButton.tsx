import type { ReactNode } from 'react';

/** A button on top of a picture: 44 × 44 to press, smaller to look at, so it hides less of the scan. */
export default function ViewerButton({
  label,
  onClick,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`group absolute flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl touch-manipulation ${className}`}
    >
      <span className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-panel/85 group-hover:bg-hover group-active:translate-y-px">
        {children}
      </span>
    </button>
  );
}
