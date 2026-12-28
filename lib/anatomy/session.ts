import type { AnatomyMark, AnatomySet } from '@/types/anatomy';
import type { Hint } from './judge';
import type { Picked } from './match';
import { findMarks, judgeAnswer, type Library } from './library';
import { drawMark, makeChoices, seededRandom, showMark } from './questions';
import { isSameStack, marksInSet, planSet } from './sets';
import type { Filters } from './systems';

/**
 * One game of Learn, Streak or Blitz (ANATOMY_PLAN.md §3). Every function returns a new session and changes
 * nothing else: saving, sounds and timers are the page's work.
 */
export type Game = 'learn' | 'streak' | 'blitz';

export interface Answered {
  mark: AnatomyMark;
  /** `close` is yellow first and then right. It counts as right. */
  result: 'right' | 'close' | 'wrong';
  /** What a wrong guess was read as, or what was typed. Empty when the answer was asked for. */
  said?: string;
  /** Battle: why there was no point, in place of what was said. */
  note?: string;
  /** Blitz: the structure picked. */
  picked?: string;
}

export interface Session {
  game: Game;
  filters: Filters;
  pool: AnatomyMark[];
  mark: AnatomyMark;
  /** Only in Blitz: structure ids. */
  choices: string[];
  /** The two questions after this one, so that their pictures can load. */
  upcoming: AnatomyMark[];
  log: Answered[];
  isAnswered: boolean;
  /** Yellow guesses on this question, and what the last one says. */
  closeGuesses: number;
  hint: Hint | null;
  /** Learn: wrong ones that come back, once this many questions are answered. */
  again: { mark: AnatomyMark; at: number }[];
  /** This question came back after a wrong answer. It doesn't come back a second time. */
  isAgain: boolean;
  /** Blitz with a friend: the match's code. Both players get its marks in the same order, with the same choices. */
  match: string | null;
  /** Learn with a set: its name, and how many structures there are. */
  set: { name: string; total: number } | null;
  /** Everything drawn, with the upcoming ones at the end (`drawMark`). */
  drawn: string[];
}

const UPCOMING = 2;
const TYPED: Game[] = ['learn', 'streak'];
/** A wrong answer in Learn comes back after about this many questions. */
const AGAIN_AFTER = 10;

export const isTyped = ({ game }: Session) => TYPED.includes(game);
export const isRight = ({ result }: Answered) => result !== 'wrong';
export const scoreOf = ({ log }: Session) => log.filter(isRight).length;
/** With a friend, each wrong answer takes a point away. */
export const versusScoreOf = (session: Session) => scoreOf(session) - (session.log.length - scoreOf(session));

/** Right answers since the last wrong one. */
export const comboOf = ({ log }: Session) => log.length - 1 - log.findLastIndex((answered) => !isRight(answered));

/** Whether a question answered wrong ended the game. Learn and Blitz end in other ways. */
export const isLost = ({ game, log }: Session) => game === 'streak' && log.at(-1)?.result === 'wrong';

/** Whether a friend's Blitz or a set has no more structures. */
export const isUsedUp = ({ match, set, isAnswered, upcoming, again }: Session) => (match || set) !== null && isAnswered && upcoming.length === 0 && again.length === 0;

/** The marks that the player has seen, for the next game to go on from. */
export const shownIn = ({ drawn, upcoming }: Session) => drawn.filter((id) => !upcoming.some((mark) => mark.id === id));

function draw(session: Session, count: number, random?: () => number): Session {
  if (session.match || session.set) return session; // it has all of them from the start
  const upcoming = [...session.upcoming];
  let { drawn } = session;
  while (upcoming.length < count) {
    const next = drawMark(session.pool, drawn, random);
    // With very few marks the same one could wait twice. Then the question after it is drawn later
    if (upcoming.some((mark) => mark.id === next.mark.id)) break;
    drawn = next.shown;
    upcoming.push(next.mark);
  }
  return { ...session, upcoming, drawn };
}

function ask(library: Library, session: Session, mark: AnatomyMark, isAgain: boolean, random?: () => number): Session {
  return {
    ...session,
    mark,
    isAgain,
    choices: session.game === 'blitz' ? makeChoices(library, mark, session.pool, session.match ? seededRandom(`${session.match} ${mark.id}`) : random) : [],
    isAnswered: false,
    closeGuesses: 0,
    hint: null,
  };
}

/**
 * @param shown the marks of this round, from earlier games on this device
 * @param first a mark to start with, from All structures
 */
export function startSession(library: Library, game: Game, filters: Filters, shown: string[], first?: AnatomyMark, random?: () => number): Session {
  const pool = findMarks(library, filters);
  const empty = { game, filters, pool, choices: [], upcoming: [], log: [], isAnswered: false, closeGuesses: 0, hint: null, again: [], isAgain: false, match: null, set: null };
  const opening = first ? { mark: first, shown: showMark(shown, first.id) } : drawMark(pool, shown, random);
  const session = ask(library, { ...empty, mark: opening.mark, drawn: opening.shown }, opening.mark, false, random);
  return draw(session, UPCOMING, random);
}

/** Learn with a set, which ends after its last structure. */
export function startSetSession(library: Library, set: AnatomySet, filters: Filters, shown: string[]): Session {
  const marks = planSet(library, marksInSet(library, set, filters), shown);
  const drawn = marks.reduce((all, { id }) => showMark(all, id), shown);
  const [mark, ...upcoming] = marks;
  const empty = { game: 'learn' as const, filters, pool: marks, mark, choices: [], upcoming, log: [], isAnswered: false, closeGuesses: 0, hint: null, again: [], isAgain: false, match: null };
  return { ...empty, drawn, set: { name: set.name, total: marks.length } };
}

/** Blitz with a friend. `picks` are the answers from before the page was loaded again. */
export function startMatchSession(library: Library, code: string, marks: AnatomyMark[], filters: Filters, shown: string[], picks: Picked[]): Session {
  const drawn = marks.reduce((all, { id }) => showMark(all, id), shown);
  const [mark, ...upcoming] = marks;
  const empty = { game: 'blitz' as const, filters, pool: marks, mark, choices: [], upcoming, log: [], isAnswered: false, closeGuesses: 0, hint: null, again: [], isAgain: false, set: null };
  let session = ask(library, { ...empty, match: code, drawn }, mark, false);
  for (const [id, structure] of picks) {
    if (id !== session.mark.id || !library.structures.has(structure)) break;
    session = choose(library, session, structure);
    if (isUsedUp(session)) break;
    session = nextQuestion(library, session);
  }
  return session;
}

function answer(session: Session, answered: Answered): Session {
  const comesBack = session.game === 'learn' && answered.result === 'wrong' && !session.isAgain;
  return {
    ...session,
    isAnswered: true,
    hint: null,
    again: comesBack ? [...session.again, { mark: session.mark, at: session.log.length + 1 + AGAIN_AFTER }] : session.again,
    log: [...session.log, answered],
  };
}

/** A typed answer. An empty one changes nothing. */
export function guess(library: Library, session: Session, typed: string): Session {
  if (session.isAnswered) return session;
  const { mark, closeGuesses } = session;
  const { result, hint, matched } = judgeAnswer(library, mark, typed);
  if (result === 'empty') return session;
  if (result === 'close') return { ...session, hint: hint!, closeGuesses: closeGuesses + 1 };
  if (result === 'right') return answer(session, { mark, result: closeGuesses > 0 ? 'close' : 'right' });
  return answer(session, { mark, result: 'wrong', said: matched ?? typed.trim() });
}

/** Blitz: one of the choices, a structure id. */
export function choose(library: Library, session: Session, structure: string): Session {
  if (session.isAnswered) return session;
  const { mark } = session;
  if (structure === mark.structure) return answer(session, { mark, result: 'right', picked: structure });
  return answer(session, { mark, result: 'wrong', picked: structure, said: library.structures.get(structure)!.name });
}

/** Learn: shows the answer, which counts as wrong. */
export const showAnswer = (session: Session): Session =>
  session.isAnswered ? session : answer(session, { mark: session.mark, result: 'wrong', said: '' });

/** With a set, wrong ones come back once the scan has no more new ones, so the scan doesn't change in between. */
const isScanDone = ({ again, upcoming }: Pick<Session, 'again' | 'upcoming'>) => again.length > 0 && !(upcoming[0] && isSameStack(upcoming[0], again[0].mark));

export function nextQuestion(library: Library, session: Session, random?: () => number): Session {
  const due = session.set ? (isScanDone(session) ? session.again[0] : undefined) : session.again.find(({ at }) => at <= session.log.length);
  if (due) {
    const again = session.again.filter((other) => other !== due);
    return ask(library, { ...session, again }, due.mark, true, random);
  }
  const filled = draw(session, 1, random);
  const [mark, ...upcoming] = filled.upcoming;
  return draw(ask(library, { ...filled, upcoming }, mark, false, random), UPCOMING, random);
}

/** The next two questions, for their pictures to load. A wrong answer to the one on screen can't change them. */
export function marksToLoad({ set, again, upcoming, log, isAnswered }: Session): AnatomyMark[] {
  const waiting = [...upcoming];
  const back = [...again];
  const answered = log.length + (isAnswered ? 0 : 1);
  return [0, 1].flatMap((step) => {
    const due = set ? (isScanDone({ again: back, upcoming: waiting }) ? 0 : -1) : back.findIndex(({ at }) => at <= answered + step);
    const next = due >= 0 ? back.splice(due, 1)[0].mark : waiting.shift();
    return next ? [next] : [];
  });
}
