import type { ReactNode } from 'react';

/** Toast: a short message that floats over the page for a moment. The parent places it and removes it. */
const TONES = {
  correct: 'bg-success text-white',
  partial: 'bg-warning text-ink',
  incorrect: 'bg-error text-white',
  neutral: 'border-2 border-line bg-panel text-white',
};

export default function Toast({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center gap-2 px-[18px] py-2.5 rounded-xl shadow-float animate-pop font-baloo-2 font-bold text-[16px] sm:text-[18px] leading-[1.2] ${TONES[tone]}`}
    >
      {children}
    </div>
  );
}
