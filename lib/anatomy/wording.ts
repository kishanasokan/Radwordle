import { pointsOf, type MatchState } from './match';
import { isUsedUp, scoreOf, type Answered, type Hint, type Session } from './session';

/** The words a player reads after an answer (ANATOMY_PLAN.md §3). */
export const HINTS: Record<Hint, string> = {
  broad: 'So close! Be more specific.',
  part: 'Close! Think bigger.',
  near: 'Close, but not quite.',
  spelling: 'Almost! Check the spelling.',
  partial: 'Partly right. Keep going.',
};

/** Named after a person, so the capital stays. */
const PEOPLE = /^(Achilles|Broca|Chopart|Dorello|Eustach|Fallopi|Gerdy|Gerota|Guyon|Haller|Kager|Lisfranc|Lister|Meckel|Morison|Sylvi|Vidi)/;

/** A name within a sentence: "caudate lobe", but "Achilles tendon" and "C5 vertebra" as they are. */
export const inSentence = (name: string) => (PEOPLE.test(name) ? name : name.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase()));

/** @param name the structure on screen */
export const wrongText = (name: string, { said }: Answered) => `${said ? `Not ${inSentence(said)}. ` : ''}It’s the ${inSentence(name)}.`;

/** On the last line of a shared result. */
export const SHARE_ADDRESS = 'radiordle.org/anatomy';

/** The end of a game, in words. */
export interface End {
  title: string;
  score: number;
  /** After the score. */
  says: string;
  /** Empty for Learn. */
  shareName: string;
  shareScore: string;
}

export function endOfGame(session: Session, best: number): End {
  const score = scoreOf(session);
  const says = { learn: `right, ${session.log.length - score} wrong`, streak: 'in a row', blitz: 'correct in 1 minute' }[session.game];
  return {
    title: session.set && isUsedUp(session) ? `${session.set.name} done!` : { learn: 'Nice session!', streak: 'Streak over', blitz: 'Time’s up!' }[session.game],
    score,
    says: session.game === 'learn' ? says : `${says}. Best ${best}`,
    shareName: { learn: '', streak: 'Streak', blitz: 'Blitz' }[session.game],
    shareScore: `${score} ${says}`,
  };
}

export function endOfMatch(match: MatchState): End {
  const points = pointsOf(match);
  const [mine, theirs] = match.me === 1 ? points : [points[1], points[0]];
  const isOver = match.is_over;
  return {
    title: !isOver ? 'Time’s up!' : mine > theirs ? 'You won!' : mine < theirs ? 'Your friend won' : 'It’s a tie',
    score: mine,
    says: isOver ? `Your friend got ${theirs}` : 'Waiting for your friend’s last answers',
    shareName: `${MATCH_NAMES[match.game]} with a friend`,
    shareScore: `${mine} to ${theirs}`,
  };
}

export const MATCH_NAMES = { battle: 'Battle', blitz: 'Blitz' };
