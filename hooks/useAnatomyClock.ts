'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { BLITZ_SECONDS } from '@/lib/anatomy/match';

const STEP_MS = 700;
const WORDS = ['Ready', 'Set', 'Go!'] as const;
const TICK_MS = 50;

interface ClockOptions {
  /** False for games without a clock. */
  isOn: boolean;
  /** Only with a friend: the time both start at. Otherwise it starts after Ready, Set, Go! */
  startsAt?: number;
  seconds?: number;
  /** Battle has a new clock for each structure. Only the first one has a Ready, Set, Go! */
  round?: number;
  onStep: (step: number) => void;
  onEnd?: () => void;
}

/**
 * Ready, Set, Go!, and then the seconds. It follows the real time, so a tab in the background or a slow
 * device doesn't get longer.
 */
export function useAnatomyClock({ isOn, startsAt, seconds = BLITZ_SECONDS, round = 0, onStep, onEnd }: ClockOptions) {
  const [opened] = useState(() => Date.now());
  const begin = startsAt ?? opened + WORDS.length * STEP_MS;
  const [time, setTime] = useState({ round, step: -1, left: seconds });
  const stepped = useEffectEvent(onStep);
  const ended = useEffectEvent(() => onEnd?.());

  useEffect(() => {
    if (!isOn) return;
    let last = '';
    const tick = () => {
      const passed = Date.now() - begin;
      const step = Math.min(WORDS.length, Math.max(0, WORDS.length + Math.floor(passed / STEP_MS)));
      const left = Math.max(0, Math.min(seconds, Math.ceil(seconds - passed / 1000)));
      if (last === `${step} ${left}`) return;
      last = `${step} ${left}`;
      setTime({ round, step, left });
      if (left === 0) ended();
    };
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [isOn, begin, seconds, round]);

  // Until the first tick of a new round, it hasn't begun
  const { step, left } = time.round === round ? time : { step: 0, left: seconds };
  const isRunning = isOn && step >= WORDS.length;
  useEffect(() => {
    if (isOn && round === 0 && step >= 0 && step < WORDS.length) stepped(step);
  }, [isOn, round, step]);

  return { word: isOn && !isRunning && round === 0 ? WORDS[Math.max(0, step)] : null, isRunning, left, seconds };
}
