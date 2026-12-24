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
 * move the page. Narrower screens leave out the ones that aren't reached yet. Phones have no blank
 * bubbles at all (§11.5): only the hints reached so far, scrolling above the guess bar. To leave room
 * for them, the guesses and the first bubble are for screen readers only. The picture's border shows
 * how the first guess went.
 */
interface GuessBubblesProps {
  /** Null until the saved game has been read. */
  game: GameState | null;
  hints: Hint[];
  answer: string;
  /** How many guesses the game had when the page opened. Those bubbles don't animate. */
  restoredGuesses: number;
}

export default function GuessBubbles({ game, hints, answer, restoredGuesses }: GuessBubblesProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const guesses = game?.guesses ?? [];
  const isOver = game?.isComplete ?? false;
  /** The bubble to look at: the one being guessed from, or the last guess once the game is over. */
  const latest = isOver ? guesses.length - 1 : guesses.length;
  const isPlayed = guesses.length > restoredGuesses;

  // Keep the latest bubble in view, also when a phone's keyboard opens. Between 640px and 1023px the
  // page scrolls instead of the list, and that bubble is the last thing above the guess bar.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // The latest can be left out on phones, before the first guess or when a puzzle has run out of hints
    const bubble = (Array.from(list.children) as HTMLElement[])
      .slice(0, latest + 1)
      .findLast((b) => b.offsetHeight > 0);
    if (!bubble) return;

    /** The bubble's end, or its start when it is taller than the list. */
    const target = () =>
      Math.max(0, Math.min(bubble.offsetTop, bubble.offsetTop + bubble.offsetHeight - list.clientHeight));
    const isPhone = window.innerWidth < 640;
    if (isPhone && isPlayed && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      list.scrollTo({ top: target(), behavior: 'smooth' });
    } else {
      list.scrollTop = target();
    }
    if (!isPhone) {
      if (isPlayed && !isOver) window.scrollTo(0, document.documentElement.scrollHeight);
      return;
    }

    let height = list.clientHeight;
    const observer = new ResizeObserver(() => {
      if (list.clientHeight !== height) list.scrollTop = target();
      height = list.clientHeight;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [latest, guesses.length, isPlayed, isOver]);

  return (
    <ol
      ref={listRef}
      aria-label="Your guesses and hints"
      className={
        'relative flex flex-col gap-2.5 lg:grid lg:low:gap-2 lg:auto-rows-[minmax(min-content,1fr)] lg:overflow-y-auto ' +
        '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden ' +
        // On phones it takes the room between the title and the guess bar, never less than two or three
        // lines of a hint. It reaches the edges of the screen, so a nudge isn't cut off.
        'max-sm:flex-[1_1_96px] max-sm:min-h-12 max-sm:-mx-5 max-sm:px-5 max-sm:overflow-y-auto max-sm:overflow-x-hidden ' +
        'max-sm:overscroll-contain'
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

        const isBlank = state === 'current' && (i === 0 || !text);

        return (
          <Bubble
            key={i}
            state={state}
            marker={i === 0 ? <ImageIcon size={20} /> : i}
            label={i === 0 ? 'First guess' : `Hint ${i}`}
            guess={guess}
            hideGuessOnPhones
            animate={isPlayed && i >= restoredGuesses}
            className={`max-sm:shrink-0 lg:py-1 ${state === 'empty' ? 'max-lg:hidden' : ''} ${isBlank ? 'max-sm:hidden' : i === 0 ? 'max-sm:sr-only max-sm:min-h-0' : ''}`}
          >
            {text}
          </Bubble>
        );
      })}
    </ol>
  );
}
