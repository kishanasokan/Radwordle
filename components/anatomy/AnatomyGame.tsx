'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { useAnatomyGame, type GameStart } from '@/hooks/useAnatomyGame';
import { getProgress, TIER_NAMES } from '@/lib/anatomy/badges';
import { structureOf, type Library } from '@/lib/anatomy/library';
import { scoreOf, type Session } from '@/lib/anatomy/session';
import { getSettings, saveSettings } from '@/lib/anatomy/storage';
import { SYSTEM_NAMES } from '@/lib/anatomy/systems';
import { HINTS, wrongText } from '@/lib/anatomy/wording';
import AnatomyViewer, { type ViewerHandle } from './AnatomyViewer';
import AnswerList from './AnswerList';
import BadgeList from './BadgeList';
import BestTower from './BestTower';
import LearnBar from './LearnBar';
import Medal from './Medal';
import StreakBar from './StreakBar';
import styles from './anatomy.module.css';

const LIST_TITLES = { learn: 'This session', streak: 'This run', blitz: 'This round' };

interface AnatomyGameProps {
  library: Library;
  start: GameStart;
  /** The game is over, or was stopped after at least one answer. */
  onEnd: (session: Session) => void;
  /** Stopped before the first answer. */
  onQuit: () => void;
}

/** A game on screen: the scoreboard, the scan and the answer (ANATOMY_PLAN.md §4). Give each game its own `key`. */
export default function AnatomyGame({ library, start, onEnd, onQuit }: AnatomyGameProps) {
  const { session, counts, best, newBadge, picture, waits, goOn, submit, giveUp } = useAnatomyGame(library, start, onEnd);
  const { game, mark, isAnswered, hint, closeGuesses, log } = session;
  const [text, setText] = useState('');
  const [showHighlight, setShowHighlight] = useState(() => getSettings().showHighlight ?? true);
  const viewer = useRef<ViewerHandle>(null);
  const input = useRef<HTMLInputElement>(null);
  const { name } = structureOf(library, mark);
  const last = isAnswered ? log.at(-1)! : null;
  const isRight = last !== null && last.result !== 'wrong';
  const state = last ? (isRight ? 'right' : 'wrong') : hint ? 'close' : undefined;

  const focusInput = () => input.current?.focus({ preventScroll: true });
  // Within the tap that started the game, or a phone won't open its keyboard
  useEffect(focusInput, []);

  const toggleHighlight = () => {
    setShowHighlight(!showHighlight);
    saveSettings({ showHighlight: !showHighlight });
  };

  const stop = () => (log.length > 0 ? onEnd(session) : onQuit());

  const enter = () => {
    focusInput();
    if (waits) {
      goOn();
      return;
    }
    if (isAnswered) return;
    submit(text);
    // A close guess stays, to be corrected
    input.current?.select();
  };

  // The box is empty again for each question, also when the text was right
  const [lastLog, setLastLog] = useState(log.length);
  if (lastLog !== log.length) {
    setLastLog(log.length);
    setText('');
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLInputElement;
    const isTyping = target === input.current;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && target.type !== 'range') {
      event.preventDefault();
      viewer.current?.move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key.toLowerCase() === 'h' && !isTyping) {
      toggleHighlight();
    }
  };

  return (
    <div
      className="contents"
      onKeyDown={onKeyDown}
      // A tap beside the box must not close a phone's keyboard. The slider needs its own
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      {game === 'streak' ? <StreakBar session={session} best={best} onStop={stop} /> : <LearnBar session={session} onEnd={stop} />}
      <main className={styles.main}>
        <div className={styles.game}>
          <aside className={styles.side} aria-label={LIST_TITLES[game]}>
            <h2 className={styles.title}>{LIST_TITLES[game]}</h2>
            <AnswerList library={library} log={log} />
          </aside>

          <div className={styles.stage} data-game={game}>
            <div className={styles.view} data-state={state} onPointerUp={focusInput}>
              <AnatomyViewer key={`${mark.id} ${log.length - (isAnswered ? 1 : 0)}`} ref={viewer} picture={picture} showHighlight={showHighlight}>
                <button type="button" aria-pressed={showHighlight} onClick={toggleHighlight} className={styles.onScan}>
                  {showHighlight ? <Eye size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
                  Highlight
                  <span className={styles.wideOnly} aria-hidden="true">
                    <span className="opacity-80">(H)</span>
                  </span>
                </button>
                {isAnswered && (
                  <p className={styles.credit}>
                    {picture.scan.credit}, {picture.scan.licence}
                  </p>
                )}
              </AnatomyViewer>
              {newBadge && (
                <div role="status" className={`${styles.newBadge} ${styles.big} ${styles[`tier${newBadge.tier}`]}`}>
                  <Medal size={30} />
                  {TIER_NAMES[newBadge.tier]} in {SYSTEM_NAMES[newBadge.system]}!
                </div>
              )}
            </div>

            <section className={styles.panel} aria-label="Answer">
              <div className={styles.says} role="status">
                {state ? (
                  <div key={`${log.length} ${closeGuesses}`} data-state={state} className={`${styles.feedback} ${isRight ? styles.pop : styles.nudge}`}>
                    <span>{last ? (isRight ? name : wrongText(name, last)) : HINTS[hint!]}</span>
                    {last && (isRight ? <Check size={26} strokeWidth={3} aria-label="Right" /> : <X size={26} strokeWidth={3} aria-label="Wrong" />)}
                  </div>
                ) : (
                  <h1 className={`${styles.title} ${styles.ask}`}>What’s highlighted?</h1>
                )}
              </div>
              <form
                className={styles.answer}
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
              {/* It keeps its place, so that the scan doesn't move */}
              {game === 'learn' && (
                <button
                  type="button"
                  className={`${styles.link} ${styles.give} ${isAnswered ? 'invisible' : ''}`}
                  onClick={() => {
                    giveUp();
                    focusInput();
                  }}
                >
                  Show the answer
                </button>
              )}
            </section>
          </div>

          {game === 'learn' ? (
            <aside className={styles.side} aria-label="Badges">
              <h2 className={styles.title}>Badges</h2>
              <BadgeList progress={getProgress(library, counts)} glow={isRight ? structureOf(library, mark) : undefined} />
            </aside>
          ) : (
            <aside className={styles.side} aria-label="Beat your best">
              <h2 className={styles.title}>Beat your best</h2>
              <BestTower score={scoreOf(session)} best={best} />
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
