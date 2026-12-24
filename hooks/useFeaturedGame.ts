'use client';

import { useState } from 'react';
import { checkAnswer } from '@/lib/gameLogic';
import type { Condition } from '@/lib/supabase';
import type { FeaturedCase, FeaturedLabPanel, FeaturedSeries } from '@/types/featured';

export const FEATURED_GUESSES = 6;

export interface FeaturedGuess {
  /** As written in the guess list. */
  name: string;
  result: ReturnType<typeof checkAnswer>;
}

/** What opens together. Everything but the number can be missing, also all at once. */
export interface FeaturedStage {
  /** 0 is open from the start, 1 to 5 open after that many wrong guesses. */
  order: number;
  clue: string | null;
  hint: string | null;
  pictures: FeaturedSeries[];
  /** A caption can come later than its picture, so take captions from here and not from the picture. */
  captions: { label: string; text: string }[];
  labPanels: FeaturedLabPanel[];
  /** The guess made while this was the newest stage. Its result colours the stage's card. */
  guess: FeaturedGuess | null;
}

const isSameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * One game of the weekly Featured Case (plan §3.2 to §3.4). It shares only the answer check with the
 * daily game, and saves nothing.
 *
 * The game belongs to one case: give the component that calls this the case number as its `key`.
 */
export function useFeaturedGame(featuredCase: FeaturedCase, conditions: Condition[]) {
  const { answer, clue, series, hints, lab_panels } = featuredCase;
  const firstPicture = (stage: number) => series.find((picture) => picture.stage_order === stage);

  const [guesses, setGuesses] = useState<FeaturedGuess[]>([]);
  const [pictureNo, setPictureNo] = useState(() => firstPicture(0)?.picture_no);
  /** The pictures the player has had on screen, by picture number. */
  const [seen, setSeen] = useState([pictureNo]);

  const won = guesses.at(-1)?.result === 'correct';
  const over = won || guesses.length === FEATURED_GUESSES;
  /** The newest stage the player's guesses have opened. The last guess of a game opens nothing. */
  const stage = over ? guesses.length - 1 : guesses.length;

  /** Once the game is over the whole case is open. */
  const isOpen = (order: number) => over || order <= stage;
  /** Opened by a guess, and not looked at yet. */
  const isNew = ({ stage_order, picture_no }: FeaturedSeries) => stage_order > 0 && isOpen(stage_order) && !seen.includes(picture_no);
  const isGuessed = (name: string) => guesses.some((guess) => isSameName(guess.name, name));

  // Only open stages are handed out, so a page can't show a locked one by mistake
  const stages = Array.from({ length: FEATURED_GUESSES }, (_, order): FeaturedStage => ({
    order,
    clue: order === 0 ? clue : null,
    hint: hints.find((hint) => hint.stage_order === order)?.text ?? null,
    pictures: series.filter((picture) => picture.stage_order === order),
    captions: series.flatMap(({ label, caption, caption_stage_order }) =>
      caption && caption_stage_order === order ? [{ label, text: caption }] : []
    ),
    labPanels: lab_panels.filter((panel) => panel.stage_order === order),
    guess: guesses[order] ?? null,
  })).filter(({ order }) => isOpen(order));

  const open = ({ picture_no }: FeaturedSeries) => {
    setPictureNo(picture_no);
    if (!seen.includes(picture_no)) setSeen([...seen, picture_no]);
  };

  /**
   * Judges a guess and opens the next stage if it is wrong. A name that isn't on the list, or was
   * guessed before, costs nothing. Returns null when there was nothing to judge.
   */
  const submitGuess = (text: string): FeaturedGuess['result'] | 'unlisted' | 'repeat' | null => {
    if (over || !text.trim()) return null;
    const name = conditions.find((condition) => isSameName(condition.name, text))?.name;
    if (!name) return 'unlisted';
    if (isGuessed(name)) return 'repeat';

    const result = checkAnswer(name, answer);
    setGuesses([...guesses, { name, result }]);
    // A stage without a picture leaves the player's picture on screen
    const newPicture = result === 'correct' ? undefined : firstPicture(stage + 1);
    if (newPicture) open(newPicture);
    return result;
  };

  /** Switches to another picture. A locked one stays locked. */
  const showPicture = (next: FeaturedSeries) => {
    if (isOpen(next.stage_order)) open(next);
  };

  return {
    guesses,
    won,
    over,
    stage,
    stages,
    /** The picture on screen. */
    picture: series.find((picture) => picture.picture_no === pictureNo),
    isOpen,
    isNew,
    isGuessed,
    submitGuess,
    showPicture,
  };
}
