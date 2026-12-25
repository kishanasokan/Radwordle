'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { submitFeaturedResult } from '@/lib/featured';
import { startIndex } from '@/lib/featuredImages';
import {
  getFeaturedGame,
  getFeaturedRestores,
  isPlayedLive,
  saveFeaturedGame,
  subscribeToFeaturedRestores,
  type FeaturedGame,
} from '@/lib/featuredStorage';
import { checkAnswer, getDayNumber } from '@/lib/gameLogic';
import { getOrCreatePlayerHash } from '@/lib/playerIdentity';
import type { Condition } from '@/lib/supabase';
import { forgetOpenGame, noteCase } from '@/lib/sync/client';
import { holdGame } from '@/lib/sync/deviceGames';
import { clampSlice } from '@/lib/viewer';
import type { FeaturedCase, FeaturedGuess, FeaturedLabPanel, FeaturedResultInput, FeaturedSeries } from '@/types/featured';

export const FEATURED_GUESSES = 6;
/** Scrolling through a stack changes the image many times a second, and saves it this often. */
const SAVE_VIEW_MS = 500;
const RETRY_MS = 3000;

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

/** What changes during a game. */
type Progress = Pick<FeaturedGame, 'guesses' | 'lastPictureNo' | 'slices'>;

const isWon = (guesses: FeaturedGuess[]) => guesses.at(-1)?.result === 'correct';
const isOver = (guesses: FeaturedGuess[]) => isWon(guesses) || guesses.length === FEATURED_GUESSES;

/** Adds a finished game to everyone's results. The page never waits for it. */
async function sendResult(result: Omit<FeaturedResultInput, 'player_hash'>) {
  const player_hash = await getOrCreatePlayerHash().catch(() => null);
  const send = () => submitFeaturedResult({ ...result, player_hash });
  if ((await send()).saved) return;
  await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  await send();
}

interface FeaturedGameOptions {
  /** Development only: the day to play as, as an Eastern day number. */
  today?: number;
  /** For a case that isn't out yet: nothing is read from the device, saved or sent. */
  preview?: boolean;
}

/**
 * One game of the weekly Featured Case (plan §3.2 to §3.5). It shares only the answer check and the
 * player ID with the daily game. The game is saved on the device at every guess, so a refresh picks it
 * up where it was, and a finished one is sent once.
 *
 * The game belongs to one case: give the component that calls this the case number as its `key`.
 */
export function useFeaturedGame(featuredCase: FeaturedCase, conditions: Condition[], { today, preview = false }: FeaturedGameOptions = {}) {
  const { id, case_number, release_day, answer, clue, series, hints, lab_panels } = featuredCase;
  const firstPicture = (stage: number) => series.find((picture) => picture.stage_order === stage);

  // The server can't know what is on the device. So the page starts out as the server drew it, and
  // picks up the saved game right after. It looks again if this case is put back, or arrives from
  // another device
  const restores = useSyncExternalStore(subscribeToFeaturedRestores, () => getFeaturedRestores(case_number), () => null);
  const saved = useMemo(() => (restores !== null && !preview ? getFeaturedGame(case_number) : null), [restores, preview, case_number]);
  /** The game since the player first did something on this visit. */
  const [played, setPlayed] = useState<Progress | null>(null);
  /** Only a game that arrived while the page was open is further than the one on screen. */
  const isBehind = ({ guesses }: Progress) =>
    saved !== null && !isOver(guesses) && (saved.finished || saved.guesses.length > guesses.length);
  const progress: Progress =
    (played && !isBehind(played) ? played : saved) ?? { guesses: [], lastPictureNo: firstPicture(0)?.picture_no, slices: {} };
  const { guesses, slices } = progress;

  const won = isWon(guesses);
  const over = isOver(guesses);
  /** The newest stage the player's guesses have opened. The last guess of a game opens nothing. */
  const stage = over ? guesses.length - 1 : guesses.length;

  /** Once the game is over the whole case is open. */
  const isOpen = (order: number) => over || order <= stage;
  /** Opened by a guess, and not looked at yet. */
  const isNew = ({ stage_order, picture_no }: FeaturedSeries) => stage_order > 0 && isOpen(stage_order) && !(picture_no in slices);
  const isGuessed = (name: string) => guesses.some((guess) => isSameName(guess.name, name));

  // A saved picture or image can be gone, or locked, if the case has been uploaded again since
  const picture = series.find(({ picture_no, stage_order }) => picture_no === progress.lastPictureNo && isOpen(stage_order)) ?? firstPicture(0);
  const slice = picture ? clampSlice(slices[picture.picture_no] ?? startIndex(picture), picture.slice_count) : 0;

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

  // ── Changing and saving ────────────────────────────────────────────────────

  // Two things can happen before the page is drawn again, such as a scroll and a guess, and the second
  // must build on the first
  const latest = useRef<Progress>(null);
  const getLatest = () => (latest.current && !isBehind(latest.current) ? latest.current : progress);
  const change = (next: Partial<Progress>) => {
    latest.current = { ...getLatest(), ...next };
    setPlayed(latest.current);
  };

  /** The game starts when the page is opened for its first guess, not at an earlier look at the case. */
  const opened = useRef({ startedAt: 0, startedDay: 0 });
  useEffect(() => {
    opened.current = { startedAt: Date.now(), startedDay: today ?? getDayNumber() };
  }, [today]);

  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Saves the game as it is now. Returns it, unless it already had a result or nothing may be saved. */
  const save = (): FeaturedGame | null => {
    clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    const progress = getLatest();
    const { startedAt, startedDay } = saved?.guesses.length ? saved : opened.current;
    const game = {
      ...progress,
      releaseDay: release_day,
      startedAt,
      startedDay,
      finished: isOver(progress.guesses),
      won: isWon(progress.guesses),
    };
    return !preview && saveFeaturedGame(case_number, game) ? game : null;
  };
  const saveSoon = () => {
    saveTimer.current ??= setTimeout(save, SAVE_VIEW_MS);
  };

  // What is still waiting to be saved when the player leaves
  const saveWaiting = useEffectEvent(() => {
    if (saveTimer.current) save();
  });
  useEffect(() => {
    const onLeave = () => saveWaiting();
    window.addEventListener('pagehide', onLeave);
    return () => {
      window.removeEventListener('pagehide', onLeave);
      onLeave();
    };
  }, []);

  // ── The player's other devices (§9.6) ──────────────────────────────────────

  useEffect(() => {
    if (saved) noteCase(case_number, saved, { hasNewGuess: false });
  }, [saved, case_number]);
  /** Set once the player has guessed here. Until then the game can still arrive from another device. */
  const letGo = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      letGo.current?.();
      letGo.current = null;
      forgetOpenGame('featured', case_number);
    },
    [case_number]
  );

  // ── What the player does ───────────────────────────────────────────────────

  const open = (next: FeaturedSeries) => {
    // Its place in `slices` also says that the player has seen it
    change({ lastPictureNo: next.picture_no, slices: { [next.picture_no]: startIndex(next), ...getLatest().slices } });
  };

  /**
   * Judges a guess and opens the next stage if it is wrong. A name that isn't on the list, or was
   * guessed before, costs nothing. Returns null when there was nothing to judge.
   */
  const submitGuess = (text: string): FeaturedGuess['result'] | 'unlisted' | 'repeat' | null => {
    const { guesses } = getLatest();
    if (isOver(guesses) || !text.trim()) return null;
    const name = conditions.find((condition) => isSameName(condition.name, text))?.name;
    if (!name) return 'unlisted';
    if (guesses.some((guess) => isSameName(guess.name, name))) return 'repeat';

    const result = checkAnswer(name, answer);
    change({ guesses: [...guesses, { name, result }] });
    // A stage without a picture leaves the player's picture on screen
    const newPicture = result === 'correct' ? undefined : firstPicture(guesses.length + 1);
    if (newPicture) open(newPicture);

    const game = save();
    if (game) {
      letGo.current ??= holdGame('featured', case_number);
      noteCase(case_number, game, { hasNewGuess: true });
    }
    if (game?.finished) {
      void sendResult({
        case_id: id,
        case_number,
        won: game.won,
        guess_count: game.guesses.length,
        stages_unlocked: game.guesses.length - 1,
        guesses: game.guesses.map((guess) => guess.name),
        played_live: isPlayedLive(game),
        time_to_complete_seconds: game.won ? Math.max(0, (Date.now() - game.startedAt) / 1000) : undefined,
      });
    }
    return result;
  };

  /** Switches to another picture. A locked one stays locked. */
  const showPicture = (next: FeaturedSeries) => {
    if (!isOpen(next.stage_order)) return;
    open(next);
    saveSoon();
  };

  /** Moves through the picture on screen. */
  const showSlice = (next: number) => {
    if (!picture) return;
    change({ slices: { ...getLatest().slices, [picture.picture_no]: next } });
    saveSoon();
  };

  return {
    guesses,
    /** How many of the guesses were made on an earlier visit. What they opened doesn't animate again. */
    resumedGuesses: saved?.guesses.length ?? 0,
    won,
    over,
    stage,
    stages,
    /** The picture on screen, and which of its images, counted from 0. */
    picture,
    slice,
    isOpen,
    isNew,
    isGuessed,
    submitGuess,
    showPicture,
    showSlice,
  };
}
