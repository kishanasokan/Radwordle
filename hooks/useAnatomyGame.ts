'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { useSound } from '@/hooks/useSound';
import { noteAnswer } from '@/lib/anatomy/feedback';
import { getProgress, type Tier } from '@/lib/anatomy/badges';
import { structureOf, type Library } from '@/lib/anatomy/library';
import { getPicture } from '@/lib/anatomy/pictures';
import { choose, guess, isLost, isTyped, isUsedUp, marksToLoad, nextQuestion, scoreOf, showAnswer, shownIn, startMatchSession, startSession, startSetSession, type Game, type Session } from '@/lib/anatomy/session';
import { countAnswer, getBest, getCounts, getPicks, getSettings, saveBest, saveSettings } from '@/lib/anatomy/storage';
import { systemOf, type Filters } from '@/lib/anatomy/systems';
import type { AnatomyMark, AnatomySet, BodySystem } from '@/types/anatomy';

/** How long an answer stays before the next question. */
const TYPED_MS = 850;
const RIGHT_CHOICE_MS = 550;
const WRONG_CHOICE_MS = 1100;
/** A new badge, and the answer that ended a streak, need longer to read. */
const LONG_MS = 1900;

export interface GameStart {
  game: Game;
  filters: Filters;
  /** A mark to start with, from All structures. */
  first?: AnatomyMark;
  /** Learn with these structures. */
  set?: AnatomySet;
  /** Blitz with a friend. */
  match?: { code: string; marks: AnatomyMark[] };
}

export interface NewBadge {
  system: BodySystem;
  tier: Tier;
}

/**
 * Plays one game (`lib/anatomy/session.ts`) on the page: counts the answers, moves on by itself, plays the
 * sounds and downloads the next two questions.
 *
 * @param onEnd The game is over by its own rules. Learn is ended by the player instead.
 * @param isPaused Keeps the question on screen, for as long as the player needs.
 */
export function useAnatomyGame(library: Library, { game, filters, first, set, match }: GameStart, onEnd: (session: Session) => void, isPaused = false) {
  const { play } = useSound();
  const [session, setSession] = useState(() => {
    const shown = getSettings().shown ?? [];
    if (set) return startSetSession(library, set, filters, shown);
    return match ? startMatchSession(library, match.code, match.marks, filters, shown, getPicks(match.code)) : startSession(library, game, filters, shown, first);
  });
  const [counts, setCounts] = useState(getCounts);
  /** Before this game. The new one is saved along the way, because a page can close at any time. */
  const [best] = useState(() => getBest(game, filters));
  const [newBadge, setNewBadge] = useState<NewBadge | null>(null);
  const { mark, isAnswered, log, closeGuesses } = session;

  /** Everything an answer sets off. Called only from what the player just did. */
  const settle = (next: Session) => {
    setSession(next);
    if (!next.isAnswered) {
      if (next.closeGuesses > closeGuesses) play('close');
      return;
    }
    if (isAnswered) return;
    const isRight = next.log.at(-1)!.result !== 'wrong';
    const newCounts = countAnswer(mark.structure, isRight);
    setCounts(newCounts);
    if (library.version) noteAnswer(mark.id, isRight);
    if (game !== 'learn' && !match) saveBest(game, filters, scoreOf(next));
    const system = systemOf(structureOf(library, mark))!;
    const tier = getProgress(library, newCounts)[system].tier;
    // Compared with the same counts less this answer, in case another tab earned it
    const hasNewBadge = isRight && tier > getProgress(library, { ...newCounts, [mark.structure]: [0, newCounts[mark.structure][1] - 1] })[system].tier;
    if (hasNewBadge) setNewBadge({ system, tier });
    play(isLost(next) ? 'lose' : !isRight ? 'wrong' : hasNewBadge ? 'results' : 'correct');
  };

  const goOn = () => {
    if (!isAnswered) return;
    setNewBadge(null);
    if (isLost(session) || isUsedUp(session)) onEnd(session);
    else setSession(nextQuestion(library, session));
  };

  // The deck is saved with every question, because a page can close at any time
  useEffect(() => {
    saveSettings({ shown: shownIn(session) });
  }, [session]);

  /** In Learn a wrong answer waits for the player. */
  const waits = isAnswered && game === 'learn' && log.at(-1)!.result === 'wrong';
  const advance = useEffectEvent(goOn);
  const isWrong = log.at(-1)?.result === 'wrong';
  const pause = newBadge || isLost(session) ? LONG_MS : isTyped(session) ? TYPED_MS : isWrong ? WRONG_CHOICE_MS : RIGHT_CHOICE_MS;
  useEffect(() => {
    if (!isAnswered || waits || isPaused) return;
    const timer = setTimeout(advance, pause);
    return () => clearTimeout(timer);
  }, [isAnswered, waits, isPaused, pause, log.length]);

  const pictureOf = (other: AnatomyMark) => getPicture(library.base, library.scans.get(other.scan)!, other);
  const picture = pictureOf(mark);
  // The next two, once the image on screen is here, so they never hold it up
  const loadAhead = useEffectEvent(() => marksToLoad(session).map((other) => pictureOf(other).loader.start()));
  const nextIds = marksToLoad(session).map(({ id }) => id).join();
  useEffect(() => {
    const { loader, start } = picture;
    let stops: (() => void)[] | null = null;
    const check = () => {
      if (!stops && (loader.has(start) || loader.failed)) stops = loadAhead();
    };
    check();
    const unsubscribe = loader.subscribe(check);
    return () => {
      unsubscribe();
      stops?.forEach((stop) => stop());
    };
  }, [picture, nextIds]);

  return {
    session,
    counts,
    best,
    newBadge,
    picture,
    /** True when a wrong answer in Learn waits for `goOn`. */
    waits,
    goOn,
    submit: (typed: string) => settle(guess(library, session, typed)),
    pickChoice: (structure: string) => settle(choose(library, session, structure)),
    giveUp: () => settle(showAnswer(session)),
  };
}
