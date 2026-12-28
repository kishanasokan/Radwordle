'use client';

import { useEffect, useState } from 'react';
import { leadLine, lineFor, reactTo, type Mood, type Reaction } from '@/lib/anatomy/pet';

/** How long he stays glad or sad. */
const MOOD_MS = 1400;
/** Nobody has answered for this long. */
const IDLE_MS = 14_000;

interface PetInput {
  /** How many answers there were. Each new one sets something off. */
  answers: number;
  /** Right answers, or the points in a match, which can fall below 0. */
  points: number;
  isRight: boolean;
  best?: number;
  /** The friend's points, in a match. */
  rival?: number;
  /** The friend's skeleton never talks. */
  isMute?: boolean;
  /** Little time is left. */
  isHurried?: boolean;
  /** The run is over. */
  isLost?: boolean;
  /** Says something when nothing happens for a while. */
  canIdle?: boolean;
}

export interface Pet {
  mood: Mood;
  act?: Reaction['act'];
  says?: string;
  /** Changes with everything he does. */
  beat: number;
  poke: () => void;
}

/** What the skeleton does and says, worked out from the numbers on screen (`lib/anatomy/pet.ts`). */
export function useAnatomyPet({ answers, points, isRight, best = 0, rival, isMute = false, isHurried = false, isLost = false, canIdle = false }: PetInput): Pet {
  // A different first line each game
  const [offset] = useState(() => Math.floor(Math.random() * 6));
  const [seen, setSeen] = useState<{ answers: number; points: number; rival?: number; beat: number; spokeAt: number; isIdle: boolean; now: { mood: Mood; act?: Reaction['act']; says?: string } }>(() => ({
    answers,
    points,
    rival,
    beat: 0,
    spokeAt: 0,
    isIdle: false,
    now: { mood: 'calm', act: 'wave', says: isMute ? undefined : lineFor('start', offset) },
  }));
  const [settled, setSettled] = useState(0);

  if (seen.answers !== answers || seen.points !== points || seen.rival !== rival) {
    let now: typeof seen.now;
    let spokeAt = seen.spokeAt;
    if (rival === undefined) {
      now = isLost ? { mood: 'sad' } : reactTo({ isRight, count: points, best, number: answers + offset });
    } else {
      const change = points - seen.points;
      const theirs = rival - (seen.rival ?? 0);
      const number = Math.max(points, 0) + Math.max(rival, 0);
      const says = isMute ? undefined : leadLine({ before: seen.points - (seen.rival ?? 0), now: points - rival, number, spokeAt });
      if (says) spokeAt = number;
      now = change > 0 ? { mood: 'glad', act: 'climb', says } : change < 0 ? { mood: 'sad', act: 'slip', says } : { mood: theirs > 0 ? 'sad' : 'calm', says };
    }
    setSeen({ answers, points, rival, beat: seen.beat + 1, spokeAt, isIdle: false, now });
  }

  const { beat, isIdle } = seen;
  useEffect(() => {
    const timers = [setTimeout(() => setSettled(beat), MOOD_MS)];
    if (canIdle && !isIdle && !isLost) {
      timers.push(setTimeout(() => setSeen((last) => ({ ...last, beat: last.beat + 1, isIdle: true, now: { mood: 'sleepy', act: 'think', says: lineFor('idle', last.beat) } })), IDLE_MS));
    }
    return () => timers.forEach(clearTimeout);
  }, [beat, canIdle, isIdle, isLost]);

  return {
    ...seen.now,
    mood: isLost ? 'sad' : settled !== beat ? seen.now.mood : isHurried ? 'hurry' : 'calm',
    beat,
    poke: () => setSeen((last) => ({ ...last, beat: last.beat + 1, now: { mood: 'glad', act: 'poke', says: isMute ? undefined : lineFor('poke', last.beat) } })),
  };
}
