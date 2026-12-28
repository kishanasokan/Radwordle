import type { Hint } from './judge';
import { friendName, pointsOf, pointsText, type MatchState } from './match';
import { isUsedUp, scoreOf, type Answered, type Session } from './session';

/** The yellow messages (ANATOMY_PLAN.md §3): too broad, too narrow, nearby, or the right idea in the wrong words. */
export const HINTS: Record<Hint, string> = {
  area: 'Too broad. Right area, but name the exact structure.',
  whole: 'Too broad. The answer is one part of that.',
  branch: 'Too broad. The answer is a branch of that.',
  group: 'Too broad. Right group, but name the exact one.',
  kind: 'Too broad. Right type, but which one is it?',
  unfinished: 'Be more specific. Part of the name is missing.',
  part: 'Too narrow. Name the larger structure it belongs to.',
  inside: 'Too narrow. Right spot, but name the whole structure.',
  general: 'Too narrow. Use the more general name.',
  cousin: 'Close. Right group, wrong one.',
  sibling: 'Close. Same structure, different part.',
  place: 'Nearby, but not that one.',
  position: 'Almost. Check the position word.',
  size: 'Almost. Check the size word.',
  number: 'Almost. Check the number.',
  like: 'Close, but not quite.',
  partial: 'Partly right. Some of the words are off.',
  spelling: 'Almost. Check the spelling.',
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
    title: !isOver ? 'Time’s up!' : mine > theirs ? 'You won!' : mine < theirs ? `${friendName(match) === 'Friend' ? 'Your friend' : friendName(match)} won` : 'It’s a tie',
    score: mine,
    says: isOver ? '' : 'Waiting for your friend’s last answers',
    shareName: `${MATCH_NAMES[match.game]} with a friend`,
    shareScore: `${pointsText(mine)} to ${pointsText(theirs)}`,
  };
}

export const MATCH_NAMES = { battle: 'Battle', blitz: 'Blitz' };

/** The time of a Blitz: "1 minute", "1.5 minutes". */
export const minutesText = (seconds: number) => `${seconds / 60} minute${seconds === 60 ? '' : 's'}`;
