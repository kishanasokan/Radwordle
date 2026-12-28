'use client';

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react';
import { Check, X } from 'lucide-react';
import { useAnatomyClock } from '@/hooks/useAnatomyClock';
import { useAnatomyGame, type GameStart } from '@/hooks/useAnatomyGame';
import { useAnatomyPet } from '@/hooks/useAnatomyPet';
import { useSound } from '@/hooks/useSound';
import { getProgress, TIER_NAMES } from '@/lib/anatomy/badges';
import { structureOf, type Library } from '@/lib/anatomy/library';
import { feetText, headHeight, tallerThan } from '@/lib/anatomy/pet';
import { comboOf, isLost, isRight as isRightAnswer, scoreOf, versusScoreOf, type Session } from '@/lib/anatomy/session';
import { stopsOf } from '@/lib/anatomy/sets';
import { press, shake } from '@/lib/anatomy/feel';
import { getSettings, saveSettings } from '@/lib/anatomy/storage';
import { SYSTEM_NAMES } from '@/lib/anatomy/systems';
import { HINTS, wrongText } from '@/lib/anatomy/wording';
import AnatomyViewer, { type ViewerHandle } from './AnatomyViewer';
import AnswerList from './AnswerList';
import BadgeList from './BadgeList';
import BlitzBar from './BlitzBar';
import Choices from './Choices';
import HighlightButton from './HighlightButton';
import LearnBar from './LearnBar';
import LearnMore from './LearnMore';
import Medal from './Medal';
import Question from './Question';
import { bookOf, booksFor, unnamedBooks } from './pet/books';
import HeightChart from './pet/HeightChart';
import Skeleton from './pet/Skeleton';
import ReportFlag from './ReportFlag';
import Scraps from './Scraps';
import SeeInReview from './SeeInReview';
import StreakBar from './StreakBar';
import VersusBar from './VersusBar';
import VersusSide from './VersusSide';
import type { AnatomyMark } from '@/types/anatomy';
import styles from './anatomy.module.css';

const LIST_TITLES = { learn: 'This session', streak: 'This run', blitz: 'This round' };
/** The last seconds, which the clock and the edge of the page count along with. */
const LAST_SECONDS = 5;
/** Enter goes on at once, but not when it was pressed twice by accident. */
const TWICE_MS = 300;

interface AnatomyGameProps {
  library: Library;
  start: GameStart;
  /** The game is over, or was stopped after at least one answer. */
  onEnd: (session: Session) => void;
  /** Stopped before the first answer, or a match that was left. */
  onQuit: () => void;
  /** Opens a missed structure in Review mode. */
  onReview?: (mark: AnatomyMark) => void;
  /** Review mode lies over the game. */
  isBehind?: boolean;
  /** Blitz with a friend. */
  versus?: {
    startsAt: number;
    seconds: number;
    /** How many the friend has right. */
    theirs: number;
    theirPoints: number;
    /** What the friend is called. */
    friend: string;
    hasLeft: boolean;
    onAnswer: (session: Session) => void;
  };
}

/** A game on screen: the scoreboard, the scan and the answer (ANATOMY_PLAN.md §4). Give each game its own `key`. */
export default function AnatomyGame({ library, start, onEnd, onQuit, onReview, isBehind = false, versus }: AnatomyGameProps) {
  const [isReporting, setIsReporting] = useState(false);
  const { session, counts, best, newBadge, picture, waits, goOn, submit, pickChoice, giveUp } = useAnatomyGame(library, start, onEnd, isReporting);
  const { game, mark, isAnswered, hint, closeGuesses, log } = session;
  const [text, setText] = useState('');
  const [typed, setTyped] = useState('');
  const [showHighlight, setShowHighlight] = useState(() => getSettings().showHighlight ?? false);
  const { play } = useSound();
  const isBlitz = game === 'blitz';
  const clock = useAnatomyClock({ isOn: isBlitz, startsAt: versus?.startsAt, seconds: versus?.seconds, onStep: (step) => play(step === 2 ? 'hint' : 'tap'), onEnd: () => onEnd(session) });
  const [picked, setPicked] = useState<string | null>(null);
  const viewer = useRef<ViewerHandle>(null);
  const box = useRef<HTMLFormElement>(null);
  const enteredAt = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const { name } = structureOf(library, mark);
  const last = isAnswered ? log.at(-1)! : null;
  const isRight = last !== null && last.result !== 'wrong';
  const combo = comboOf(session);
  const score = scoreOf(session);
  const books = log.filter(isRightAnswer).map((answered) => bookOf(structureOf(library, answered.mark)));
  const myPoints = versus ? versusScoreOf(session) : score;
  const hasFallen = isLost(session);
  const pet = useAnatomyPet({ answers: log.length, points: myPoints, isRight, best, rival: versus?.theirPoints, isHurried: isBlitz && clock.isRunning && clock.left <= 8, isLost: hasFallen, canIdle: game === 'streak' });
  const friendPet = useAnatomyPet({ answers: 0, points: versus?.theirPoints ?? 0, isRight: false, rival: myPoints, isMute: true });
  const isLastSeconds = clock.isRunning && clock.left > 0 && clock.left <= LAST_SECONDS;
  const isNewBest = game !== 'learn' && !versus && isRight && best > 0 && score === best + 1;
  const title = session.set?.name ?? LIST_TITLES[game];
  const state = last ? (isRight ? 'right' : 'wrong') : hint ? 'close' : undefined;

  const focusInput = () => input.current?.focus({ preventScroll: true });
  // Within the tap that started the game or came back to it, or a phone won't open its keyboard
  useEffect(() => {
    if (!isBehind) focusInput();
  }, [isBehind]);

  const answered = useEffectEvent(() => versus?.onAnswer(session));
  useEffect(() => {
    if (isAnswered) answered();
  }, [isAnswered, log.length]);

  const toggleHighlight = () => {
    setShowHighlight(!showHighlight);
    saveSettings({ showHighlight: !showHighlight });
  };

  const stop = () => (log.length > 0 && !versus ? onEnd(session) : onQuit());

  const enter = () => {
    focusInput();
    if (waits) {
      setIsReporting(false);
      goOn();
      return;
    }
    if (isAnswered) {
      // It goes on by itself too, for someone who wants to read it
      if (!isReporting && Date.now() - enteredAt.current > TWICE_MS) goOn();
      return;
    }
    if (!text.trim()) {
      shake(box.current);
      return;
    }
    enteredAt.current = Date.now();
    submit(text);
    setTyped(text.trim());
    // A close guess stays, to be corrected
    input.current?.select();
  };

  const pick = (structure: string) => {
    if (isAnswered || clock.word) return;
    setPicked(structure);
    pickChoice(structure);
  };

  // The box is empty again for each question, also when the text was right
  const [lastLog, setLastLog] = useState(log.length);
  if (lastLog !== log.length) {
    setLastLog(log.length);
    setText('');
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement> | globalThis.KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLInputElement;
    const isTyping = target === input.current;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && target.type !== 'range') {
      event.preventDefault();
      viewer.current?.move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key.toLowerCase() === 'h' && !isTyping) {
      toggleHighlight();
    } else if (isBlitz && ['1', '2', '3', '4'].includes(event.key)) {
      pick(session.choices[Number(event.key) - 1]);
    }
  };
  // Blitz has no box with the focus, so its keys work wherever the focus is
  const pressed = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (isBlitz && event.target === document.body) onKeyDown(event);
  });
  useEffect(() => {
    document.addEventListener('keydown', pressed);
    return () => document.removeEventListener('keydown', pressed);
  }, []);

  return (
    <div
      className="contents"
      onKeyDown={onKeyDown}
      // A tap beside the box must not close a phone's keyboard. The slider needs its own
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      {game === 'learn' && <LearnBar session={session} onEnd={stop} />}
      {game === 'streak' && <StreakBar session={session} best={best} onStop={stop} />}
      {versus && (
        <VersusBar mine={versusScoreOf(session)} theirs={versus.theirPoints} friend={versus.friend} hasLeft={versus.hasLeft} isLow={clock.left <= 10} beat={isLastSeconds ? clock.left : undefined} onLeave={onQuit}>
          {Math.floor(clock.left / 60)}:{String(clock.left % 60).padStart(2, '0')}
        </VersusBar>
      )}
      {isBlitz && !versus && <BlitzBar score={scoreOf(session)} left={clock.left} seconds={clock.seconds} onStop={stop} />}
      {clock.word && (
        <div className={styles.countdown} role="status">
          <span key={clock.word} className={styles.big}>
            {clock.word}
          </span>
        </div>
      )}
      {isLastSeconds && <div key={clock.left} className={styles.alarm} aria-hidden="true" />}
      <main className={styles.main}>
        <div className={styles.game}>
          {versus ? (
            <VersusSide who="me" pet={pet} books={booksFor(books, myPoints)} otherPoints={versus.theirPoints} friend={versus.friend} note={`${score} right, ${log.length - score} wrong`} />
          ) : (
            <aside className={styles.side} aria-label={title}>
              <h2 className={styles.title}>{title}</h2>
              <AnswerList library={library} log={log} />
            </aside>
          )}

          <div className={styles.stage} data-game={game}>
            <div className={styles.view} data-state={state} onPointerUp={focusInput}>
              <AnatomyViewer key={session.set ? `${mark.scan} ${mark.from} ${mark.to}` : `${mark.id} ${log.length - (isAnswered ? 1 : 0)}`} ref={viewer} picture={picture} showHighlight={showHighlight} stops={stopsOf(session)}>
                <HighlightButton picture={picture} isOn={showHighlight} onToggle={toggleHighlight} />
                {/* Blitz has no time for it */}
                {!isBlitz && (
                  <ReportFlag mark={mark} library={library} answer={state && !isRight ? typed : ''} isOpen={isReporting} onOpen={setIsReporting} />
                )}
                {isAnswered && (
                  <p className={styles.credit}>
                    {picture.scan.credit}, {picture.scan.licence}
                  </p>
                )}
              </AnatomyViewer>
              {(newBadge || isNewBest) && <Scraps />}
              {newBadge && (
                <div role="status" className={`${styles.newBadge} ${styles.slam} ${styles[`tier${newBadge.tier}`]}`}>
                  <Medal size={30} />
                  {TIER_NAMES[newBadge.tier]} in {SYSTEM_NAMES[newBadge.system]}!
                </div>
              )}
            </div>

            <section className={styles.panel} aria-label="Answer">
              <div className={styles.saysRow}>
                {game !== 'learn' && state !== 'close' && (
                  <span className={styles.buddy}>
                    <Skeleton mood={pet.mood} act={pet.act} beat={pet.beat} />
                  </span>
                )}
              <div className={styles.says} role="status">
                {state && !isBlitz ? (
                  <div key={`${log.length} ${closeGuesses}`} data-state={state} className={`${styles.feedback} ${isRight ? styles.pop : styles.nudge}`}>
                    <span>{last ? (isRight ? name : wrongText(name, last)) : HINTS[hint!]}</span>
                    {last && (isRight ? <Check size={26} strokeWidth={3} aria-label="Right" /> : <X size={26} strokeWidth={3} aria-label="Wrong" />)}
                  </div>
                ) : (
                  <h1 className={`${styles.title} ${styles.ask}`}>
                    {isBlitz && combo >= 3 ? `${combo} in a row!` : <Question picture={picture} />}
                    {session.set && (
                      <>
                        {' '}
                        <small>{session.isAgain ? 'Once more' : `${session.set.total - session.upcoming.length} of ${session.set.total}`}</small>
                      </>
                    )}
                  </h1>
                )}
              </div>
                {versus && (
                  <span className={styles.buddy}>
                    <Skeleton tone="blue" mood={friendPet.mood} act={friendPet.act} beat={friendPet.beat} />
                  </span>
                )}
              </div>
              {isBlitz ? (
                <Choices library={library} choices={session.choices} answer={mark.structure} picked={isAnswered ? picked : null} onPick={pick} />
              ) : (
                <form
                  ref={box}
                  className={styles.answer}
                  onKeyDown={(event) => event.key === 'Enter' && press(event.currentTarget)}
                  onSubmit={(event) => {
                    event.preventDefault();
                    enter();
                  }}
                >
                  <input
                    ref={input}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    aria-label="Your answer"
                    placeholder={waits ? 'Press Enter to go on' : 'Type your answer'}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                  />
                  <button type="submit" className={styles.button}>
                    {waits ? 'Next' : 'Enter'}
                  </button>
                </form>
              )}
              {/* It keeps its place, so that the scan doesn't move */}
              {game === 'learn' && (
                <div className={styles.below} data-waits={waits || undefined}>
                  {waits && isReporting ? null : waits ? (
                    <>
                      {onReview && <SeeInReview name={name} onClick={() => onReview(mark)} />}
                      <LearnMore structure={structureOf(library, mark)} />
                    </>
                  ) : (
                    <button
                      type="button"
                      className={`${styles.link} ${isAnswered ? 'invisible' : ''}`}
                      onClick={() => {
                        giveUp();
                        focusInput();
                      }}
                    >
                      Show the answer
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>

          {game === 'learn' ? (
            <aside className={styles.side} aria-label="Badges">
              <h2 className={styles.title}>Badges</h2>
              <BadgeList progress={getProgress(library, counts)} glow={isRight ? structureOf(library, mark) : undefined} />
            </aside>
          ) : versus ? (
            <VersusSide who="friend" pet={friendPet} books={unnamedBooks(versus.theirPoints)} otherPoints={myPoints} friend={versus.friend} note={`${versus.theirs} right, ${versus.theirs - versus.theirPoints} wrong`} />
          ) : (
            <aside className={styles.side} aria-label="Beat your best">
              <h2 className={styles.title}>Beat your best</h2>
              <p className={styles.height}>
                <b>{feetText(headHeight(score))}</b>
                {tallerThan(score)}
              </p>
              <HeightChart pet={pet} books={books} best={best} isLost={hasFallen} />
              <p className={styles.sideNote}>{score > best ? 'New best!' : best > 0 ? `${best + 1 - score} more to beat ${best}` : 'Set your first best'}</p>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
