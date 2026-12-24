import type { FeaturedGuess } from '@/types/featured';

const SQUARES: Record<FeaturedGuess['result'], string> = { correct: '🟩', partial: '🟨', incorrect: '🟥' };

/** What a player shares about a Featured Case. The wording is fixed (FEATURED_PLAN.md §3.5) and gives nothing away. */
export function featuredShareText(caseNumber: number, results: FeaturedGuess['result'][], won: boolean, maxGuesses: number): string {
  return [
    `Radiordle · Radiopaedia Featured Case #${caseNumber}`,
    `${results.map((result) => SQUARES[result]).join('')} ${won ? results.length : 'X'}/${maxGuesses}`,
    'radiordle.org/featured',
  ].join('\n');
}

/** Copies a text. Returns whether that worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, and pages not opened over https, only have the old way
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

/** Opens the device's share sheet. Returns false when there is none, so the caller can copy the text instead. */
export async function shareText(text: string): Promise<boolean> {
  if (!navigator.share) return false;
  try {
    await navigator.share({ title: 'Radiordle', text });
    return true;
  } catch (error) {
    // Closing the share sheet without sharing ends here too
    return (error as Error).name === 'AbortError';
  }
}
