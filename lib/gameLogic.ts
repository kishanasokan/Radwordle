import { DAY_MS, DAYS_AHEAD } from './rehearsal';

export const MAX_GUESSES = 5;

// Epoch: December 29, 2025 - Day 0 is the first puzzle
// Uses EST timezone (America/New_York) for consistency
const EPOCH = new Date('2025-12-29T00:00:00-05:00'); // Midnight EST

/**
 * Returns the current day number based on America/New_York timezone.
 * Day 0 = Dec 29, 2025, Day 1 = Dec 30, 2025, etc.
 * Handles both EST (UTC-5) and EDT (UTC-4) automatically.
 */
export function getDayNumber(): number {
  const now = new Date();

  // Get current date in America/New_York timezone
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  // Returns YYYY-MM-DD format
  const [year, month, day] = formatter.format(now).split('-').map(Number);

  const msPerDay = 24 * 60 * 60 * 1000;

  // Calculate day difference using UTC dates (avoids timezone issues)
  const todayDays = Math.floor(Date.UTC(year, month - 1, day) / msPerDay);
  const epochDays = Math.floor(Date.UTC(2025, 11, 29) / msPerDay); // Dec 29, 2025

  return todayDays - epochDays + DAYS_AHEAD;
}

/**
 * Converts a day number back to its corresponding date.
 */
export function dayNumberToDate(dayNumber: number): Date {
  const msPerDay = 24 * 60 * 60 * 1000;
  return new Date(EPOCH.getTime() + dayNumber * msPerDay);
}

/**
 * Normalizes a diagnosis string for comparison by:
 * - Converting to lowercase
 * - Removing punctuation and special characters
 * - Trimming whitespace
 */
function normalizeDiagnosis(diagnosis: string): string {
  return diagnosis
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

/**
 * Extracts significant words from a diagnosis (excludes common medical terms)
 */
function getSignificantWords(diagnosis: string): string[] {
  const normalized = normalizeDiagnosis(diagnosis);
  const words = normalized.split(/\s+/);

  // Filter out common medical terms that shouldn't count for partial matches
  const commonTerms = new Set([
    'of', 'the', 'a', 'an', 'with', 'without', 'and', 'or',
    'disease', 'syndrome', 'disorder', 'condition', 'injury',
    'acute', 'chronic',
    'left', 'right', 'bilateral',
    'type', 'stage', 'grade',
    'primary', 'secondary',
    'benign', 'malignant',
    'congenital', 'acquired',
    'early', 'late', 'advanced',
    'mild', 'moderate', 'severe',
    'upper', 'lower',
    'small', 'large'
  ]);

  return words.filter(word => word.length > 0 && !commonTerms.has(word));
}

const MIN_PREFIX_LENGTH = 5;

// Groups of anatomically related/synonymous terms
const anatomicalSynonyms: string[][] = [
  ['liver', 'hepatic', 'hepato'],
  ['kidney', 'renal', 'nephro'],
  ['lung', 'pulmonary', 'pneumo'],
  ['heart', 'cardiac', 'coronary', 'myocardial'],
  ['brain', 'cerebral', 'intracranial', 'neuro'],
  ['bone', 'osseous', 'skeletal', 'osteo'],
  ['stomach', 'gastric', 'gastro'],
  ['intestine', 'bowel', 'enteric', 'intestinal'],
  ['colon', 'colonic', 'colorectal'],
  ['spine', 'spinal', 'vertebral'],
  ['blood', 'hematologic', 'vascular', 'hemorrhagic'],
  ['chest', 'thoracic', 'thorax'],
  ['abdomen', 'abdominal'],
  ['pelvis', 'pelvic'],
  ['neck', 'cervical'],
  ['head', 'cranial', 'cephalic'],
  ['skin', 'dermal', 'cutaneous'],
  ['muscle', 'muscular', 'myopathy'],
  ['nerve', 'neural', 'neurologic'],
  ['vessel', 'vascular', 'arterial', 'venous'],
  ['pancreas', 'pancreatic'],
  ['spleen', 'splenic'],
  ['gallbladder', 'biliary', 'cholecyst'],
  ['thyroid', 'thyroidal'],
  ['adrenal', 'adrenal'],
  ['esophagus', 'esophageal'],
  ['trachea', 'tracheal'],
  ['bladder', 'vesical', 'cystic'],
  ['uterus', 'uterine', 'endometrial'],
  ['ovary', 'ovarian'],
  ['prostate', 'prostatic'],
  ['breast', 'mammary'],
  ['lymph', 'lymphatic', 'lymphoid'],
  ['joint', 'articular', 'arthro'],
  ['tendon', 'tendinous'],
  ['cartilage', 'chondral'],
  ['eye', 'ocular', 'optic', 'ophthalmic'],
  ['ear', 'otic', 'aural'],
];

// Build a map from each term to its synonym group index for O(1) lookup
const synonymMap = new Map<string, number>();
anatomicalSynonyms.forEach((group, index) => {
  group.forEach(term => synonymMap.set(term.toLowerCase(), index));
});

/**
 * Checks if two words are anatomical synonyms
 */
function areAnatomicalSynonyms(word1: string, word2: string): boolean {
  const group1 = synonymMap.get(word1.toLowerCase());
  const group2 = synonymMap.get(word2.toLowerCase());
  return group1 !== undefined && group1 === group2;
}

/**
 * Checks if any word from the guess is an anatomical synonym of any word from the answer
 */
function hasAnatomicalSynonymMatch(guessWords: string[], answerWords: string[]): boolean {
  for (const guessWord of guessWords) {
    for (const answerWord of answerWords) {
      if (areAnatomicalSynonyms(guessWord, answerWord)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks if two words share a common prefix of at least MIN_PREFIX_LENGTH characters.
 * Used to match related medical terms like "esophagus" and "esophageal".
 */
function sharesPrefix(word1: string, word2: string): boolean {
  if (word1.length < MIN_PREFIX_LENGTH || word2.length < MIN_PREFIX_LENGTH) {
    return false;
  }
  return word1.slice(0, MIN_PREFIX_LENGTH) === word2.slice(0, MIN_PREFIX_LENGTH);
}

/**
 * Checks if any word from the guess shares a prefix with any word from the answer.
 */
function hasPrefixMatch(guessWords: string[], answerWords: string[]): boolean {
  for (const guessWord of guessWords) {
    for (const answerWord of answerWords) {
      if (sharesPrefix(guessWord, answerWord)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks if a guess matches the correct answer
 * Returns: 'correct', 'partial', or 'incorrect'
 */
export function checkAnswer(guess: string, correctAnswer: string): 'correct' | 'partial' | 'incorrect' {
  const normalizedGuess = normalizeDiagnosis(guess);
  const normalizedAnswer = normalizeDiagnosis(correctAnswer);

  // Exact match
  if (normalizedGuess === normalizedAnswer) {
    return 'correct';
  }

  // Check for partial match (common significant words)
  const guessWords = getSignificantWords(guess);
  const answerWords = getSignificantWords(correctAnswer);

  // Find common words between guess and answer (exact word match)
  const commonWords = guessWords.filter(word => answerWords.includes(word));

  // Partial match if they share at least one significant word
  if (commonWords.length > 0) {
    return 'partial';
  }

  // Check for prefix match (e.g., "esophagus" matches "esophageal")
  if (hasPrefixMatch(guessWords, answerWords)) {
    return 'partial';
  }

  // Check for anatomical synonym match (e.g., "liver" matches "hepatic")
  if (hasAnatomicalSynonymMatch(guessWords, answerWords)) {
    return 'partial';
  }

  return 'incorrect';
}

// ============================================
// Featured Case: the weekly clock
// ============================================

const DAYS_PER_WEEK = 7;

/** The Sunday that starts the week of this day. Day 0 is a Monday, so Sundays are days 6, 13, 20… */
export function weekStart(day: number): number {
  return day - ((day + 1) % DAYS_PER_WEEK);
}

/** Whether a case released on `releaseDay` is still this week's case. */
export function isFeaturedLive(releaseDay: number, today: number): boolean {
  return releaseDay <= today && today - releaseDay < DAYS_PER_WEEK;
}

/** The first Sunday after today. On a Sunday that is the next one. */
export function nextSundayDay(today: number): number {
  return weekStart(today) + DAYS_PER_WEEK;
}

// Made once, because that is slow
const easternFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** The time on a New York clock at this moment, written as if it were UTC. */
function easternClock(time: number): number {
  const parts = easternFormat.formatToParts(time);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
}

/** The day number at this moment, in milliseconds, as getDayNumber gives it for now. */
export function easternDay(time: number): number {
  return Math.floor((easternClock(time) - Date.UTC(2025, 11, 29)) / (24 * 60 * 60 * 1000)) + DAYS_AHEAD;
}

/** Milliseconds until the next Sunday at midnight US Eastern, whatever the device's own time zone. */
export function msUntilNextSundayEastern(now: Date): number {
  const start = now.getTime() + DAYS_AHEAD * DAY_MS;
  const time = Math.floor(start / 1000) * 1000;
  const clock = new Date(easternClock(time));
  const sunday = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate() + 7 - clock.getUTCDay());

  // Clocks change at 2 AM on a Sunday, so next Sunday can have another UTC offset than now.
  const estimate = sunday + time - clock.getTime();
  const midnight = estimate + sunday - easternClock(estimate);
  return midnight - start;
}
