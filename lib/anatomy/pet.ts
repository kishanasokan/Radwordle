/**
 * The skeleton beside the games. He is short and wants to be tall: each right answer slides something under him,
 * a height chart shows what he is now taller than, and a miss brings it all down. Numbers and words only,
 * nothing is saved. He never helps with an answer.
 */

/** His real height in cm. One cm is one unit of the chart, so everything beside him is its true size. */
export const OWN_HEIGHT = 137;

export type OddId =
  | 'coffee' | 'instantNoodles' | 'oldPizza' | 'cat' | 'energyDrinks' | 'borrowedFemur' | 'flashcards' | 'rubberDuck'
  | 'pager' | 'cousin' | 'laptop' | 'pill' | 'brainInAJar' | 'birthdayCake' | 'firstAidKit' | 'couch'
  | 'vendingMachine' | 'bathtub' | 'mriScanner' | 'piano' | 'ambulance' | 'elephant' | 'schoolBus' | 'submarine'
  | 'satellite' | 'ufo' | 'moon';

interface OddThing {
  id: OddId;
  height: number;
  /** Said once it is under him. */
  says?: string;
}

/** Between the books, in this order: from his desk, through the hospital, to anything at all. */
export const ODD_THINGS: OddThing[] = [
  { id: 'coffee', height: 54, says: 'Coffee. My blood type.' },
  { id: 'instantNoodles', height: 56, says: 'Dinner. Also breakfast.' },
  { id: 'oldPizza', height: 24, says: 'That pizza has seen things.' },
  { id: 'cat', height: 50, says: 'Whose cat is this?' },
  { id: 'energyDrinks', height: 58, says: 'I can hear colors.' },
  { id: 'borrowedFemur', height: 34, says: 'That femur isn’t mine. Shh.' },
  { id: 'flashcards', height: 48, says: 'I made all these. Read none.' },
  { id: 'rubberDuck', height: 62, says: 'Our study group is growing.' },
  { id: 'pager', height: 46, says: 'Nobody answer that.' },
  { id: 'cousin', height: 72, says: 'Hi, Uncle Greg.' },
  { id: 'laptop', height: 20, says: 'Two percent. Same, honestly.' },
  { id: 'pill', height: 50, says: 'Take one, with a swimming pool.' },
  { id: 'brainInAJar', height: 90, says: 'That one passed the exam.' },
  { id: 'birthdayCake', height: 66, says: 'It was somebody’s birthday.' },
  { id: 'firstAidKit', height: 72, says: 'For when I fall. If. IF.' },
  { id: 'couch', height: 84, says: 'They’ll never notice.' },
  { id: 'vendingMachine', height: 132, says: 'Who CARRIED that up here?' },
  { id: 'bathtub', height: 74, says: 'It still has water in it.' },
  { id: 'mriScanner', height: 128, says: 'Is it on? My keys are gone.' },
  { id: 'piano', height: 104, says: 'I can only play the xylophone.' },
  { id: 'ambulance', height: 96, says: 'I have my own ride now.' },
  { id: 'elephant', height: 118, says: 'Nobody talks about it.' },
  { id: 'schoolBus', height: 94, says: 'Field trip!' },
  { id: 'submarine', height: 92, says: 'Wrong direction, buddy.' },
  { id: 'satellite', height: 64, says: 'They’ll want that back.' },
  { id: 'ufo', height: 62, says: 'He says he knows the spleen.' },
  { id: 'moon', height: 150, says: 'Okay, who’s holding up the tides?' },
];

/** The thing at a place in the pile, counted from 0, or null for a book. After two books, every second one is odd. */
export function oddThingAt(place: number): OddThing | null {
  return place >= 2 && place % 2 === 0 ? ODD_THINGS[(place / 2 - 1) % ODD_THINGS.length] : null;
}

/** Books differ a little in thickness. */
export const heightAt = (place: number) => oddThingAt(place)?.height ?? 34 + ((place * 7) % 5) * 2;

const tops = [0];
/** How high a pile of so many things is. */
export function pileHeight(count: number): number {
  while (tops.length <= count) tops.push(tops[tops.length - 1] + heightAt(tops.length - 1));
  return tops[count];
}

/** Where the top of his head is, on a pile of so many things. */
export const headHeight = (count: number) => OWN_HEIGHT + pileHeight(count);

export type LandmarkId =
  | 'fridge' | 'basketballHoop' | 'tRex' | 'giraffe' | 'house' | 'brachiosaurus' | 'blueWhale' | 'statueOfLiberty'
  | 'leaningTowerOfPisa' | 'bigBen' | 'tallestTree' | 'eiffelTower';

export interface Landmark {
  id: LandmarkId;
  name: string;
  cm: number;
  /** What he says the moment he is taller. */
  says: string;
}

export const LANDMARKS: Landmark[] = [
  { id: 'fridge', name: 'a fridge', cm: 178, says: 'So much dust up here.' },
  { id: 'basketballHoop', name: 'a basketball hoop', cm: 305, says: 'I could dunk. If I had cartilage.' },
  { id: 'tRex', name: 'a T. rex', cm: 430, says: 'Your arms are shorter than mine!' },
  { id: 'giraffe', name: 'a giraffe', cm: 550, says: 'So that’s what its face looks like.' },
  { id: 'house', name: 'a house', cm: 800, says: 'Someone left a frisbee up here.' },
  { id: 'brachiosaurus', name: 'a Brachiosaurus', cm: 1300, says: 'And you’re extinct. Ha.' },
  { id: 'blueWhale', name: 'a blue whale, standing up', cm: 2500, says: 'Why are you standing up?' },
  { id: 'statueOfLiberty', name: 'the Statue of Liberty', cm: 4600, says: 'Nice torch. Got any books?' },
  { id: 'leaningTowerOfPisa', name: 'the Leaning Tower of Pisa', cm: 5600, says: 'At least MY tower is straight.' },
  { id: 'bigBen', name: 'Big Ben', cm: 9600, says: 'Is that the time? Keep going.' },
  { id: 'tallestTree', name: 'the tallest tree on Earth', cm: 11600, says: 'A bird just called me tall.' },
  { id: 'eiffelTower', name: 'the Eiffel Tower', cm: 33000, says: 'I don’t know how to get down.' },
];

/** The highest thing he is taller than. */
export const passedAt = (count: number) => LANDMARKS.findLast(({ cm }) => headHeight(count) > cm);

/** "Taller than a giraffe". */
export function tallerThan(count: number): string {
  const passed = passedAt(count);
  return passed ? `Taller than ${passed.name}` : count > 0 ? 'Nearly a fridge' : 'His real height';
}

const CM_PER_INCH = 2.54;
/** "9 ft 10 in", and from 100 ft on only the feet. */
export function feetText(cm: number): string {
  const inches = Math.round(cm / CM_PER_INCH);
  const rest = inches % 12;
  return `${Math.floor(inches / 12).toLocaleString('en-US')} ft${inches < 1200 && rest > 0 ? ` ${rest} in` : ''}`;
}

const LINES = {
  start: ['I’m short. Help me out.', 'Today I grow.', 'Everyone else got legs.'],
  right: ['Taller!', 'Is this what tall feels like?', 'I felt that in my spine.', 'Somebody studied.', 'Do I look tall yet?', 'Knowledge is height.'],
  streak: ['Nobody sneeze.', 'Don’t look down. I looked down.', 'My knees are knocking. Literally.'],
  wrong: ['I felt myself shrink.', 'Not our finest hour.', 'That one hurt. Everywhere.'],
  nearBest: ['One more! Get the pencil!', 'I’m on my tiptoes here.'],
  newBest: ['NEW BEST! Mark the wall!', 'Tallest I’ve ever been!'],
  fall: ['And I’m short again.', 'It was nice up there.', 'Has anyone seen my legs?'],
  idle: ['I’m not getting any taller.', '206 bones and all of them short.', 'Take your time. I’ll be down here.'],
  poke: ['Hey! That’s my funny bone.', 'No measuring without asking.', 'Clack.'],
  ahead: ['How’s the air down there?', 'I can see the top of your skull.'],
  behind: ['Hey, wait up!', 'No fair. Tiptoes!'],
};
export type Moment = keyof typeof LINES;

/** One of his lines. The next number gives the next line, so he doesn't repeat himself. */
export const lineFor = (moment: Moment, number: number) => LINES[moment][number % LINES[moment].length];

export type Mood = 'calm' | 'glad' | 'wow' | 'sad' | 'hurry' | 'sleepy';
export type Act = 'wave' | 'climb' | 'party' | 'slip' | 'think' | 'poke';

export interface Reaction {
  mood: Mood;
  act: Act;
  says?: string;
}

/**
 * What he does after an answer in Streak or Blitz.
 *
 * @param count right answers so far
 * @param number how many answers there were, which picks the line
 */
export function reactTo({ isRight, count, best, number }: { isRight: boolean; count: number; best: number; number: number }): Reaction {
  if (!isRight) return { mood: 'sad', act: 'slip', says: lineFor('wrong', number) };
  const passed = passedAt(count);
  if (best > 0 && count === best + 1) return { mood: 'wow', act: 'party', says: lineFor('newBest', number) };
  if (passed && passed !== passedAt(count - 1)) return { mood: 'wow', act: 'party', says: passed.says };
  if (best > 1 && count === best) return { mood: 'wow', act: 'climb', says: lineFor('nearBest', number) };
  const odd = oddThingAt(count - 1)?.says;
  if (odd) return { mood: 'glad', act: 'climb', says: odd };
  if (count % 5 === 0) return { mood: 'wow', act: 'climb', says: lineFor('streak', number) };
  return { mood: 'glad', act: 'climb', says: count === 1 ? lineFor('right', number) : undefined };
}

/** With a friend he only speaks when the lead changes, and then keeps quiet for this many answers. */
const QUIET_FOR = 4;

/** What he says when a point in a match changed the lead. `spokeAt` is the number of answers at his last words. */
export function leadLine({ before, now, number, spokeAt }: { before: number; now: number; number: number; spokeAt: number }): string | undefined {
  if (now === 0 || Math.sign(now) === Math.sign(before) || number < 2 || number - spokeAt < QUIET_FOR) return undefined;
  return lineFor(now > 0 ? 'ahead' : 'behind', number);
}
