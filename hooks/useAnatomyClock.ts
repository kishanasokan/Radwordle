'use client';

import { useEffect, useEffectEvent, useState } from 'react';

const SECONDS = 60;
const STEP_MS = 700;
const WORDS = ['Ready', 'Set', 'Go!'] as const;

/**
 * Blitz's clock: Ready, Set, Go!, and then 60 seconds. It follows the real time, so a tab in the background
 * or a slow device doesn't get longer.
 *
 * @param isOn False for games without a clock
 */
export function useAnatomyClock(isOn: boolean, onStep: (step: number) => void, onEnd: () => void) {
  const [step, setStep] = useState(0);
  const [left, setLeft] = useState(SECONDS);
  const stepped = useEffectEvent(onStep);
  const ended = useEffectEvent(onEnd);
  const isRunning = isOn && step >= WORDS.length;

  useEffect(() => {
    if (!isOn || isRunning) return;
    stepped(step);
    const timer = setTimeout(() => setStep(step + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [isOn, isRunning, step]);

  useEffect(() => {
    if (!isRunning) return;
    const end = Date.now() + SECONDS * 1000;
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds > 0) return;
      clearInterval(timer);
      ended();
    }, 200);
    return () => clearInterval(timer);
  }, [isRunning]);

  return { word: isOn && !isRunning ? WORDS[step] : null, left, seconds: SECONDS };
}
