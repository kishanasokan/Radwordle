import { IMAGE_BASE } from '@/lib/featuredImages';
import type { AnatomyMark } from '@/types/anatomy';

/**
 * Checking the draft arrows, on the test site only (`/arrows`). Each arrow has how sure its placing is and why.
 * Kishan's answers are kept in the test site's part of the database.
 */

export type Confidence = 'least' | 'fairly' | 'most';
export const CONFIDENCES: Confidence[] = ['least', 'fairly', 'most'];

/** How an arrow got its place. Tips are in the pixels of the finished images. */
export interface ArrowNote {
  level: Confidence;
  /** 1 is the most likely to be wrong, 9 the least. */
  first?: number;
  why: string;
  by: 'contributor' | 'claude' | 'tool';
  /** The contributor's own words. */
  wrote?: string;
  tip: [x: number, y: number];
  from: [x: number, y: number];
  /** Its colored area, if it has one, which is judged on its own. */
  highlight?: HighlightNote;
}

export interface HighlightNote {
  level: Confidence;
  why: string;
  /** Changes when the outline does. */
  shape: string;
}
export type ArrowNotes = Record<string, ArrowNote>;

export type Verdict = 'good' | 'moved' | 'name' | 'remove' | 'unsure';

export interface ArrowAnswer {
  verdict: Verdict;
  note?: string;
  /** What the arrow was when it was checked. If it moved since, it is checked again. */
  shown_image: number;
  shown_tip: [number, number];
  new_image?: number;
  new_tip?: [number, number];
  library: string;
  decided_at?: string;
}
export type ArrowAnswers = Record<string, ArrowAnswer>;

export interface HighlightAnswer {
  verdict: 'good' | 'bad';
  /** The outline that was judged. If it changed since, it is checked again. */
  shape: string;
}
export type HighlightAnswers = Record<string, HighlightAnswer>;

export const notesPath = (libraryPath: string) => libraryPath.replace('/library/', '/confidence/');

/** An answer counts for the arrow it was given about. */
export function answerTo(mark: Pick<AnatomyMark, 'id' | 'image'>, notes: ArrowNotes, answers: ArrowAnswers): ArrowAnswer | null {
  const answer = answers[mark.id];
  const tip = notes[mark.id]?.tip;
  if (!answer || !tip) return null;
  const isSame = answer.shown_image === mark.image && Math.hypot(answer.shown_tip[0] - tip[0], answer.shown_tip[1] - tip[1]) < 0.5;
  return isSame ? answer : null;
}

/** What the game leaves out: the least certain arrows until Kishan agrees with them, and any that turned out wrong. */
export function findTakenOut(marks: Pick<AnatomyMark, 'id' | 'image'>[], notes: ArrowNotes, answers: ArrowAnswers): string[] {
  return marks
    .filter((mark) => {
      const verdict = answerTo(mark, notes, answers)?.verdict;
      return verdict === undefined || verdict === 'unsure' ? notes[mark.id]?.level === 'least' : verdict !== 'good';
    })
    .map(({ id }) => id);
}

export function highlightAnswerTo(id: string, notes: ArrowNotes, answers: HighlightAnswers): HighlightAnswer | null {
  const answer = answers[id];
  return answer && answer.shape === notes[id]?.highlight?.shape ? answer : null;
}

/** Whose highlight the game leaves out: the least certain ones until Kishan agrees with them, and any that is bad. The arrow stays. */
export function findPlain(marks: Pick<AnatomyMark, 'id'>[], notes: ArrowNotes, answers: HighlightAnswers): string[] {
  return marks
    .filter(({ id }) => {
      const verdict = highlightAnswerTo(id, notes, answers)?.verdict;
      return verdict ? verdict === 'bad' : notes[id]?.highlight?.level === 'least';
    })
    .map(({ id }) => id);
}

/** The marks that have a highlight, the least certain highlight first. */
export function inHighlightOrder<Mark extends Pick<AnatomyMark, 'id' | 'scan' | 'image'>>(marks: Mark[], notes: ArrowNotes): Mark[] {
  const level = ({ id }: Mark) => CONFIDENCES.indexOf(notes[id].highlight!.level);
  return marks.filter(({ id }) => notes[id]?.highlight).sort((a, b) => level(a) - level(b) || a.scan.localeCompare(b.scan) || a.image - b.image || a.id.localeCompare(b.id));
}

/** Structures that the game can't ask, because every arrow of theirs is left out. One arrow that is right brings a structure back. */
export function findMissing(marks: Pick<AnatomyMark, 'id' | 'image' | 'structure'>[], notes: ArrowNotes, answers: ArrowAnswers): Set<string> {
  const out = new Set(findTakenOut(marks, notes, answers));
  const missing = new Set(marks.map(({ structure }) => structure));
  for (const { id, structure } of marks) if (!out.has(id)) missing.delete(structure);
  return missing;
}

export interface Tally {
  total: number;
  checked: number;
  good: number;
}

export function tally(marks: Pick<AnatomyMark, 'id' | 'image'>[], notes: ArrowNotes, answers: ArrowAnswers): Tally {
  const given = marks.map((mark) => answerTo(mark, notes, answers)?.verdict).filter((verdict) => verdict && verdict !== 'unsure');
  return { total: marks.length, checked: given.length, good: given.filter((verdict) => verdict === 'good').length };
}

/** Most likely to be wrong first. Among equals the arrows of one scan follow each other, so its images are already there. */
export function inOrder<Mark extends Pick<AnatomyMark, 'id' | 'scan' | 'image'>>(marks: Mark[], notes: ArrowNotes): Mark[] {
  const level = ({ id }: Mark) => CONFIDENCES.indexOf(notes[id]?.level ?? 'least');
  const first = ({ id }: Mark) => notes[id]?.first ?? 0;
  return [...marks].sort((a, b) => level(a) - level(b) || first(a) - first(b) || a.scan.localeCompare(b.scan) || a.image - b.image || a.id.localeCompare(b.id));
}

/** On the server: what the marks thread wrote about each arrow. The file never changes. */
export async function loadNotes(libraryPath: string): Promise<ArrowNotes> {
  const response = await fetch(`${IMAGE_BASE}/${notesPath(libraryPath)}`, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`The arrow notes couldn't be loaded: ${response.status}`);
  return response.json();
}
