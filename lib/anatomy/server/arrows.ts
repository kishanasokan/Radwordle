import { supabase } from '@/lib/supabase';
import { IMAGE_BASE } from '@/lib/featuredImages';
import type { AnatomyLibrary } from '@/types/anatomy';
import { findPlain, findTakenOut, loadNotes, type ArrowAnswer, type ArrowAnswers, type HighlightAnswer, type HighlightAnswers } from '../arrowCheck';
import { BadRequest } from './site';

/** The test site's answers about the arrows. Its database functions answer only to its key (lib/rehearsal.ts). */

export async function listAnswers(): Promise<ArrowAnswers> {
  const { data, error } = await supabase.rpc('anatomy_arrow_list');
  if (error) throw new Error(`anatomy_arrow_list failed: ${error.code} ${error.message}`);
  return data;
}

/** Null takes the answer back. */
export async function saveAnswer(mark: string, answer: ArrowAnswer | null) {
  const { error } = await supabase.rpc('anatomy_arrow_save', {
    p_mark: mark,
    p_verdict: answer?.verdict ?? null,
    p_note: answer?.note ?? null,
    p_shown_image: answer?.shown_image ?? null,
    p_shown_tip: answer?.shown_tip ?? null,
    p_new_image: answer?.new_image ?? null,
    p_new_tip: answer?.new_tip ?? null,
    p_library: answer?.library ?? null,
  });
  if (error && ['22023', '22P02', '23514', '23502'].includes(error.code)) throw new BadRequest();
  if (error) throw new Error(`anatomy_arrow_save failed: ${error.code} ${error.message}`);
}

export async function listHighlightAnswers(): Promise<HighlightAnswers> {
  const { data, error } = await supabase.rpc('anatomy_highlight_list');
  if (error) throw new Error(`anatomy_highlight_list failed: ${error.code} ${error.message}`);
  return data;
}

/** Null takes the answer back. */
export async function saveHighlightAnswer(mark: string, answer: HighlightAnswer | null) {
  const { error } = await supabase.rpc('anatomy_highlight_save', { p_mark: mark, p_verdict: answer?.verdict ?? null, p_shape: answer?.shape ?? null });
  if (error && ['23514', '23502'].includes(error.code)) throw new BadRequest();
  if (error) throw new Error(`anatomy_highlight_save failed: ${error.code} ${error.message}`);
}

/** The newest library's marks. Kept here, because the file is larger than Next.js keeps. */
let known: { path: string; marks: Promise<AnatomyLibrary['marks']> } | null = null;

function loadMarks(path: string) {
  if (known?.path !== path) {
    const marks = fetch(`${IMAGE_BASE}/${path}`, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error(`The library couldn't be loaded: ${response.status}`);
      return ((await response.json()) as AnatomyLibrary).marks;
    });
    known = { path, marks };
    marks.catch(() => {
      known = null;
    });
  }
  return known.marks;
}

/** The arrows and the highlights that the test site's game doesn't show. */
export async function leftOutHere(libraryPath: string): Promise<{ takenOut: string[]; plain: string[] }> {
  const [notes, answers, highlights, marks] = await Promise.all([loadNotes(libraryPath), listAnswers(), listHighlightAnswers(), loadMarks(libraryPath)]);
  return { takenOut: findTakenOut(marks, notes, answers), plain: findPlain(marks, notes, highlights) };
}
