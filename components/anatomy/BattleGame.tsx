'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { useAnatomyClock } from '@/hooks/useAnatomyClock';
import { useSound } from '@/hooks/useSound';
import { noteAnswer } from '@/lib/anatomy/feedback';
import type { MatchTurn } from '@/lib/anatomy/friend';
import { structureOf, type Library } from '@/lib/anatomy/library';
import { LONGER_SECONDS, type MatchState } from '@/lib/anatomy/match';
import { getPicture } from '@/lib/anatomy/pictures';
import { showMark } from '@/lib/anatomy/questions';
import type { Answered } from '@/lib/anatomy/session';
import { countAnswer, getSettings, saveSettings } from '@/lib/anatomy/storage';
import { HINTS, inSentence } from '@/lib/anatomy/wording';
import type { AnatomyMark } from '@/types/anatomy';
import AnatomyViewer, { type ViewerHandle } from './AnatomyViewer';
import VersusBar from './VersusBar';
import VersusSide from './VersusSide';
import styles from './anatomy.module.css';

/** The question on screen and the next two. */
const LOADED = 3;
/** Someone who is typing says so this long before the time is up. */
const TYPING_MS = 700;
const TRIES = 4;
const RETRY_MS = 300;

interface BattleGameProps {
  library: Library;
  state: MatchState;
  startsAt: number;
  marks: AnatomyMark[];
  isOffline: boolean;
  /** Whether the server answered. */
  ask: (turn: MatchTurn) => Promise<boolean>;
  onEnd: (log: Answered[]) => void;
  onLeave: () => void;
}

/**
 * Battle: the first to name each structure gets the point (ANATOMY_PLAN.md §8). The server says who that is.
 * This page measures how long the player took from the picture to Enter, and shows "Checking" until then.
 */
export default function BattleGame({ library, state, startsAt, marks, isOffline, ask, onEnd, onLeave }: BattleGameProps) {
  const { code, me, winners, is_longer, is_over, friend_left } = state;
  const { play } = useSound();
  /** The structure that is on or comes next, counted from 0. */
  const round = winners.length;
  const clock = useAnatomyClock({
    isOn: true,
    startsAt,
    seconds: state.seconds + (is_longer ? LONGER_SECONDS : 0),
    round,
    onStep: (step) => play(step === 2 ? 'hint' : 'tap'),
  });
  // Between two structures the last one stays, with who got it
  const isResult = round > 0 && (is_over || !clock.isRunning);
  const isPlaying = clock.isRunning && !is_over;
  const shown = isResult ? round - 1 : round;
  const mark = marks[shown];
  const { name } = structureOf(library, mark);
  const picture = getPicture(library.base, library.scans.get(mark.scan)!, mark);

  const [text, setText] = useState('');
  const [hint, setHint] = useState<{ round: number; says: string; count: number } | null>(null);
  /** The structure whose right answer the server has or is getting. */
  const [claimed, setClaimed] = useState<number | null>(null);
  const [log, setLog] = useState<Answered[]>([]);
  const [showHighlight, setShowHighlight] = useState(() => getSettings().showHighlight ?? true);
  /** When the picture of a structure was there to see. */
  const seen = useRef<{ round: number; at: number } | null>(null);
  const viewer = useRef<ViewerHandle>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusInput = () => input.current?.focus({ preventScroll: true });
  useEffect(focusInput, []);

  // The box is empty again for each structure
  const [textShown, setTextShown] = useState(shown);
  if (textShown !== shown) {
    setTextShown(shown);
    setText('');
  }

  const noteSeen = useEffectEvent(() => {
    if (seen.current?.round === round || !picture.loader.has(picture.start) || !picture.highlight) return;
    // It was often loaded long before
    seen.current = { round, at: Math.max(startsAt, Date.now() - 50) };
  });
  useEffect(() => {
    if (!isPlaying) return;
    noteSeen();
    const stops = [picture.loader.subscribe(noteSeen), picture.subscribe(noteSeen)];
    return () => stops.forEach((stop) => stop());
  }, [isPlaying, picture]);

  useEffect(() => {
    const stops = marks.slice(round, round + LOADED).map((next) => getPicture(library.base, library.scans.get(next.scan)!, next).loader.start());
    return () => stops.forEach((stop) => stop());
  }, [library, marks, round]);

  /** A structure is over: counts it for the badges, and plays its sound. */
  const settle = useEffectEvent(() => {
    const winner = winners[shown];
    const isMine = winner === me;
    // Naming it a moment after the friend is still knowing it
    const isNamed = isMine || claimed === shown;
    play(isMine ? 'correct' : 'wrong');
    saveSettings({ shown: showMark(getSettings().shown ?? [], mark.id) });
    setLog([...log, isNamed ? { mark, result: 'right' } : { mark, result: 'wrong', note: winner === 0 ? 'Time’s up' : 'Your friend got it' }]);
    // Someone who was cut short by a faster friend, or saw no picture, didn't get it wrong
    if (!isNamed && (winner !== 0 || seen.current?.round !== shown)) return;
    countAnswer(mark.structure, isNamed);
    if (library.version) noteAnswer(mark.id, isNamed);
  });
  const [opened] = useState(round);
  useEffect(() => {
    if (round > opened) settle();
  }, [round, opened]);

  // The last answer stays for a moment too
  const isDone = is_over && clock.isRunning;
  const finish = useEffectEvent(() => onEnd(log));
  useEffect(() => {
    if (isDone) finish();
  }, [isDone]);

  const sayTyping = useEffectEvent(() => {
    if (text.trim() && claimed !== round) void ask({ action: 'typing', code, round: round + 1 });
  });
  useEffect(() => {
    if (!isPlaying || is_longer) return;
    const timer = setTimeout(sayTyping, startsAt + state.seconds * 1000 - TYPING_MS - Date.now());
    return () => clearTimeout(timer);
  }, [isPlaying, is_longer, startsAt, state.seconds]);

  const enter = async () => {
    focusInput();
    if (!isPlaying || clock.left === 0 || claimed === round) return;
    const ms = Date.now() - (seen.current?.round === round ? seen.current.at : startsAt);
    const { result, why, matched } = library.judge(mark.structure, text);
    if (result === 'empty') return;
    if (result !== 'right') {
      play('close');
      setHint({ round, says: result === 'close' ? HINTS[why!] : `Not ${inSentence(matched ?? text.trim())}. Keep trying!`, count: (hint?.count ?? 0) + 1 });
      input.current?.select();
      return;
    }
    setClaimed(round);
    for (let i = 0; i < TRIES; i++) {
      if (await ask({ action: 'claim', code, round: round + 1, mark: mark.id, ms: Math.round(ms), typed: text })) return;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
    setClaimed(null);
  };

  const toggleHighlight = () => {
    setShowHighlight(!showHighlight);
    saveSettings({ showHighlight: !showHighlight });
  };

  const winner = isResult ? winners[shown] : null;
  const isChecking = !isResult && claimed === round;
  const isHint = !isResult && !isChecking && hint?.round === round;
  const says = isResult
    ? winner === me ? `You got it first! ${name}` : `${winner === 0 ? 'Time’s up' : 'Your friend got it'}: ${inSentence(name)}`
    : isChecking ? 'Checking…' : isHint ? hint.says : null;
  const look = isResult ? (winner === me ? 'right' : 'lost') : isChecking ? 'checking' : 'close';

  const goal = Math.floor(marks.length / 2) + 1;
  const wonBy = (player: number) => winners.flatMap((one, i) => (one === player ? [structureOf(library, marks[i]).name] : []));
  const [mine, theirs] = [wonBy(me), wonBy(3 - me)];
  const toWin = (points: number) => (points >= goal ? 'Winner!' : `${goal - points} more to win`);

  return (
    <div
      className="contents"
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target as HTMLInputElement;
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && target.type !== 'range') {
          event.preventDefault();
          viewer.current?.move(event.key === 'ArrowDown' ? 1 : -1);
        } else if (event.key.toLowerCase() === 'h' && target !== input.current) {
          toggleHighlight();
        }
      }}
      // A tap beside the box must not close a phone's keyboard. The slider needs its own
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      <VersusBar mine={mine.length} theirs={theirs.length} hasLeft={friend_left} isLow={isPlaying && clock.left <= 3} onLeave={onLeave}>
        {isResult || !clock.isRunning ? '–' : clock.left}
        <small>
          {shown + 1} of {marks.length}
        </small>
      </VersusBar>
      {clock.word && (
        // A phone only opens its keyboard after a tap
        <div className={styles.countdown} role="status" onClick={focusInput}>
          <span key={clock.word} className={styles.big}>
            {clock.word}
          </span>
          <span className={styles.tapHint}>Tap to open your keyboard</span>
        </div>
      )}
      <main className={styles.main}>
        <div className={styles.game}>
          <VersusSide who="me" blocks={mine} rows={goal} note={toWin(mine.length)} />
          <div className={styles.stage} data-game="battle">
            <div className={styles.view} data-state={isResult ? look : isHint ? 'close' : undefined} onPointerUp={focusInput}>
              <AnatomyViewer key={shown} ref={viewer} picture={picture} showHighlight={showHighlight}>
                <button type="button" aria-pressed={showHighlight} onClick={toggleHighlight} className={styles.onScan}>
                  {showHighlight ? <Eye size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
                  Highlight
                </button>
                {isResult && (
                  <p className={styles.credit}>
                    {picture.scan.credit}, {picture.scan.licence}
                  </p>
                )}
              </AnatomyViewer>
              {isOffline && (
                <p role="alert" className={styles.offline}>
                  No connection. Trying again…
                </p>
              )}
            </div>
            <section className={styles.panel} aria-label="Answer">
              <div className={styles.says} role="status">
                {says ? (
                  <div key={`${round} ${hint?.count}`} data-state={look} className={`${styles.feedback} ${isHint ? styles.nudge : styles.pop}`}>
                    <span>{says}</span>
                    {winner === me && <Check size={26} strokeWidth={3} aria-hidden="true" />}
                  </div>
                ) : (
                  <h1 className={`${styles.title} ${styles.ask}`}>{clock.left === 0 ? 'Time’s up!' : is_longer && clock.left <= LONGER_SECONDS ? 'Finish typing!' : 'What’s highlighted?'}</h1>
                )}
              </div>
              <form
                className={styles.answer}
                onSubmit={(event) => {
                  event.preventDefault();
                  void enter();
                }}
              >
                <input
                  ref={input}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  aria-label="Your answer"
                  placeholder="Type your answer"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                />
                <button type="submit" className={styles.button}>
                  Enter
                </button>
              </form>
            </section>
          </div>
          <VersusSide who="friend" blocks={theirs} rows={goal} note={toWin(theirs.length)} />
        </div>
      </main>
    </div>
  );
}
