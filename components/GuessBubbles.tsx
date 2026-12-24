'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { ImageIcon } from 'lucide-react';
import Bubble, { type BubbleState } from './ui/Bubble';
import { checkAnswer, MAX_GUESSES } from '@/lib/gameLogic';
import type { GameState } from '@/lib/localStorage';
import type { Hint } from '@/lib/supabase';

/**
 * GuessBubbles: the five guesses of a daily game, one bubble each (FEATURED_PLAN.md §11.4).
 *
 * The first bubble is the guess made from the image alone, so it has a picture instead of a number.
 * The other four hold hints 1 to 4. Each takes the colour of the guess made after reading it.
 *
 * From 1024px all five show from the start and share the height of the column, so filling one doesn't
 * move the page. Narrower screens leave out the ones that aren't reached yet.
 */
interface GuessBubblesProps {
  /** Null until the saved game has been read. */
  game: GameState | null;
  hints: Hint[];
  answer: string;
  /** How many guesses the game had when the page opened. Those bubbles don't animate. */
  restoredGuesses: number;
  className?: string;
}

export default function GuessBubbles({ game, hints, answer, restoredGuesses, className = '' }: GuessBubblesProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const guesses = game?.guesses ?? [];
  const isOver = game?.isComplete ?? false;
  /** The bubble to look at: the one being guessed from, or the last guess once the game is over. */
  const latest = isOver ? guesses.length - 1 : guesses.length;
  const isPlayed = guesses.length > restoredGuesses;

  // Long hints can make the list scroll. Keep the latest bubble in view.
  useEffect(() => {
    const list = listRef.current;
    const bubble = list?.children[latest] as HTMLElement | undefined;
    if (!list || !bubble) return;
    if (isPlayed) {
      bubble.scrollIntoView({ block: 'nearest' });
    } else {
      // A restored game must not scroll the page, only the list
      list.scrollTop = Math.max(0, bubble.offsetTop + bubble.offsetHeight - list.clientHeight);
    }
  }, [latest, guesses.length, isPlayed]);

  return (
    <ol
      ref={listRef}
      aria-label="Your guesses and hints"
      className={
        'relative flex flex-col gap-2.5 lg:grid lg:low:gap-2 lg:auto-rows-[minmax(min-content,1fr)] lg:overflow-y-auto ' +
        `lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden ${className}`
      }
    >
      {Array.from({ length: MAX_GUESSES }, (_, i) => {
        const guess = guesses[i];
        const hint = hints[i - 1];
        let state: BubbleState = 'empty';
        // Games saved before results were kept have guesses without one
        if (guess !== undefined) state = game?.guessResults[i] ?? checkAnswer(guess, answer);
        else if (isOver) state = hint ? 'open' : 'empty';
        else if (i === latest) state = 'current';

        let text: ReactNode = hint && (hint.hint_text || hint.image_caption || `Hint ${i}`);
        if (i === 0) text = guess === undefined ? 'Make your first guess from the image' : 'First guess, from the image';

        return (
          <Bubble
            key={i}
            state={state}
            marker={i === 0 ? <ImageIcon size={20} /> : i}
            label={i === 0 ? 'First guess' : `Hint ${i}`}
            guess={guess}
            animate={isPlayed && i >= restoredGuesses}
            className={`max-lg:scroll-mb-32 lg:py-1 ${state === 'empty' ? 'max-lg:hidden' : ''}`}
          >
            {text}
          </Bubble>
        );
      })}
    </ol>
  );
}
