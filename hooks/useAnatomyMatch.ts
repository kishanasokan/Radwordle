'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { askMatch, learn, type Known, type MatchTurn } from '@/lib/anatomy/friend';
import { getSettings } from '@/lib/anatomy/storage';
import { LONGER_SECONDS, type MatchProblem, type Picked } from '@/lib/anatomy/match';

/** How often the page asks. Friends wait for each other before and after, so that can be slower. */
const LOBBY_MS = 2000;
const BATTLE_MS = 1000;
const BLITZ_MS = 2000;
const OVER_MS = 5000;
/** After this long without a friend or a new match, it asks less often or stops. */
const LONG_MS = 5 * 60_000;
const SLOW_MS = 10_000;
/** The server ends a structure this long after its time, for answers that are still on their way. */
const ON_ITS_WAY_MS = 700;
/** This many failures in a row are more than a hiccup. */
const FAILURES = 3;

/**
 * Joins a friend match and follows it. The page asks the server again and again, which also works on networks
 * that block live updates (ANATOMY_PLAN.md §8). Who gets a point never depends on how often it asks.
 *
 * @param getPicks Blitz: the player's answers so far, and whether there will be more
 */
export function useAnatomyMatch(code: string, getPicks: () => { picks: Picked[]; isDone: boolean }) {
  const [known, setKnown] = useState<Known | null>(null);
  const [problem, setProblem] = useState<MatchProblem | null>(null);
  const [failures, setFailures] = useState(0);
  const latest = useRef<Known | null>(null);

  /** Whether the server answered. */
  const ask = useCallback(async (turn: MatchTurn) => {
    const sentAt = Date.now();
    const answer = await askMatch({ ...turn, library: latest.current?.state.library });
    setFailures((count) => (answer ? 0 : count + 1));
    if (answer?.status === 'ok') {
      latest.current = learn(latest.current, answer, sentAt, Date.now());
      setKnown(latest.current);
    } else if (answer) {
      setProblem(answer.status);
    }
    return answer !== null;
  }, []);

  const nextTurn = useEffectEvent((): MatchTurn => {
    const state = latest.current?.state;
    if (!state) return { action: 'join', code, name: getSettings().name ?? '' };
    if (state.game === 'battle' || state.starts_in === null || state.is_over || state.is_done[state.me - 1]) return { action: 'look', code };
    const { picks, isDone } = getPicks();
    return { action: isDone ? 'done' : 'score', code, picks };
  });

  useEffect(() => {
    if (problem) return;
    let timer: ReturnType<typeof setTimeout>;
    let isGone = false;
    const opened = Date.now();
    let overAt = 0;

    /** Null when there is nothing more to wait for. */
    const pause = (): number | null => {
      if (!latest.current) return LOBBY_MS;
      const { state, startsAt } = latest.current;
      const now = Date.now();
      if (state.is_over) {
        overAt ||= now;
        return state.next || now - overAt > LONG_MS ? null : OVER_MS;
      }
      if (startsAt === null) return now - opened > LONG_MS ? SLOW_MS : LOBBY_MS;
      if (state.game === 'blitz') return BLITZ_MS;
      // Also right when the time of a structure is up
      const isUp = startsAt + (state.seconds + (state.is_longer ? LONGER_SECONDS : 0)) * 1000 + ON_ITS_WAY_MS + 30 - now;
      return isUp > 0 ? Math.min(BATTLE_MS, isUp) : BATTLE_MS / 4;
    };
    let isAsking = false;
    const go = async () => {
      if (isAsking) return;
      clearTimeout(timer);
      isAsking = true;
      const state = latest.current?.state;
      const isPlaying = state && state.starts_in !== null && !state.is_over;
      // Someone who is sending the link in another app doesn't have to ask
      if (isPlaying || !document.hidden) await ask(nextTurn());
      isAsking = false;
      const next = pause();
      if (!isGone && next !== null) timer = setTimeout(go, next);
    };
    const onVisible = () => {
      if (!document.hidden) void go();
    };
    void go();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      isGone = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ask, problem]);

  return { known, problem, isOffline: failures >= FAILURES, ask };
}
