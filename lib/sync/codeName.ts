/** The part of a sync code that the player chooses. It is only a label: the 12 characters after it open the progress. */
export const MAX_CODE_NAME_LENGTH = 20;

/** 3 to 20 letters, numbers or hyphens, as capitals. Null for anything else. */
export function readCodeName(typed: unknown): string | null {
  const name = typeof typed === 'string' ? typed.trim().toUpperCase() : '';
  return /^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$/.test(name) ? name : null;
}
