import type { Answered, Hint } from './session';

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
