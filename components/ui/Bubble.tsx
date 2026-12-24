import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { checkAnswer } from '@/lib/gameLogic';

type GuessResult = ReturnType<typeof checkAnswer>;

/**
 * Bubble: one step of a game, holding its hint and then the guess made after it (FEATURED_PLAN.md
 * §11.4). It is a list item, so put it in an `<ol>` or `<ul>`.
 *
 * - `empty`: not reached yet. Dashed, with only its marker.
 * - `current`: the player is guessing from it now. Amber border.
 * - `open`: shown, but never guessed from, such as an unused hint after the game.
 * - a guess result: the result's colour, the guess, and an icon, so colour is never the only sign.
 */
export type BubbleState = 'empty' | 'open' | 'current' | GuessResult;

interface BubbleProps {
  state: BubbleState;
  /** The number or icon in the circle. */
  marker: ReactNode;
  /** What screen readers call it, such as "Hint 2". */
  label: string;
  /** The hint or clue. Not shown while `empty`. */
  children?: ReactNode;
  /** The name guessed. Shown only with a guess result. */
  guess?: string;
  /** Leaves the guess to screen readers on phones, so the hint gets the room. */
  hideGuessOnPhones?: boolean;
  /** Plays the animation for this state: nudge, pop or fade in. Leave it off for a restored game. */
  animate?: boolean;
  className?: string;
}

const BOX: Record<BubbleState, string> = {
  empty: 'border-dashed border-empty-line text-white',
  open: 'border-line bg-panel-2 text-white',
  current: 'border-amber bg-panel-2 text-white',
  correct: 'border-success bg-success text-white',
  partial: 'border-warning bg-warning text-ink',
  incorrect: 'border-error bg-error text-white',
};

const MARKER: Record<BubbleState, string> = {
  empty: 'border-empty-marker text-dim',
  open: 'border-line text-dim',
  current: 'border-transparent bg-amber text-ink',
  correct: 'border-transparent bg-white/20',
  partial: 'border-transparent bg-black/15',
  incorrect: 'border-transparent bg-white/20',
};

const ANIMATION: Record<BubbleState, string> = {
  empty: '',
  open: 'animate-fill',
  current: 'animate-fill',
  correct: 'animate-pop',
  partial: 'animate-nudge',
  incorrect: 'animate-nudge',
};

const Wave = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
    <path d="M4 13c2.5-4 5.5-4 8-1s5.5 3 8-1" />
  </svg>
);

/** How a guess result looks and what it is called, wherever it is shown. */
export const RESULT: Record<GuessResult, { icon: ReactNode; text: string }> = {
  correct: { icon: <Check size={20} strokeWidth={3} aria-hidden="true" />, text: 'Correct' },
  partial: { icon: <Wave />, text: 'Close' },
  incorrect: { icon: <X size={20} strokeWidth={3} aria-hidden="true" />, text: 'Incorrect' },
};

export default function Bubble({ state, marker, label, children, guess, hideGuessOnPhones = false, animate = false, className = '' }: BubbleProps) {
  const result = state === 'correct' || state === 'partial' || state === 'incorrect' ? RESULT[state] : null;

  return (
    <li
      className={
        'flex items-center gap-3 min-h-12 px-3.5 py-[9px] rounded-2xl border-2 sm:gap-3.5 sm:min-h-[52px] sm:px-4 sm:py-2 ' +
        `${BOX[state]} ${animate ? ANIMATION[state] : ''} ${className}`
      }
    >
      <span
        aria-hidden="true"
        className={`flex items-center justify-center flex-shrink-0 w-[26px] h-[26px] rounded-full border-2 font-baloo-2 font-bold text-[14px] leading-none max-sm:[&>svg]:size-4 sm:w-[34px] sm:h-[34px] sm:text-[16px] ${MARKER[state]}`}
      >
        {marker}
      </span>
      <span className="sr-only">{state === 'empty' ? `${label}, not reached yet` : `${label}:`}</span>
      {state !== 'empty' && (
        <div className="flex-1 min-w-0 flex flex-col gap-[3px] break-words">
          <div className="text-[15px] sm:text-[16px] sm:low:text-[15px] leading-[1.38]">{children}</div>
          {result && guess && (
            <p className={`font-baloo-2 font-bold text-[14px] sm:text-[15px] leading-[1.3] ${hideGuessOnPhones ? 'max-sm:sr-only' : ''}`}>
              You guessed {guess}
            </p>
          )}
        </div>
      )}
      {result && (
        <span className="flex-shrink-0">
          {result.icon}
          <span className="sr-only">{result.text}</span>
        </span>
      )}
    </li>
  );
}
