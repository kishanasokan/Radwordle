/** The Featured Case as the site reads it. Field names match the featured_* tables (plan §4.1). */

export type FeaturedSeriesKind = 'stack' | 'single' | 'pathology' | 'gross';

/** One picture. Image i (from 0) is `<storage_prefix>/<i as 4 digits>.webp`. */
export interface FeaturedSeries {
  id: string;
  picture_no: number;
  label: string;
  kind: FeaturedSeriesKind;
  stage_order: number;
  storage_prefix: string;
  slice_count: number;
  /** Counted from 0. Null means the middle image. */
  start_slice: number | null;
  width: number;
  height: number;
  caption: string | null;
  /** The caption's own stage: the picture's or a later one. */
  caption_stage_order: number | null;
  /** Set only when the picture isn't from this case. Shown only after the game. */
  source_url: string | null;
  source_credit: string | null;
  source_license: string | null;
  source_license_url: string | null;
}

export interface FeaturedHint {
  id: string;
  /** 1 to 5. Hints without a stage are unused and never sent to the site. */
  stage_order: number;
  text: string;
}

export interface FeaturedLabValue {
  id: string;
  test: string;
  /** Null for a text-only result, which is then in value_text. */
  value: number | null;
  value_text: string | null;
  unit: string | null;
  ref_low: number | null;
  ref_high: number | null;
  ref_text: string | null;
  flag: 'L' | 'H' | 'LL' | 'HH' | null;
}

export interface FeaturedLabPanel {
  id: string;
  name: string;
  stage_order: number;
  values: FeaturedLabValue[];
}

/** A released case with everything the page needs. */
export interface FeaturedCase {
  id: string;
  case_number: number;
  release_day: number;
  answer: string;
  condition_description: string | null;
  /** The vignette chosen as the clue. */
  clue: string;
  radiopaedia_rid: number;
  radiopaedia_url: string;
  case_author: string;
  co_author_credit: string | null;
  citation: string;
  citation_full: string;
  preview_path: string | null;
  series: FeaturedSeries[];
  hints: FeaturedHint[];
  lab_panels: FeaturedLabPanel[];
}

/** One guess in a game. */
export interface FeaturedGuess {
  /** As written in the guess list. */
  name: string;
  result: 'correct' | 'partial' | 'incorrect';
}

/** A released case in the archive. It holds no answer. */
export interface FeaturedArchiveCase {
  case_number: number;
  release_day: number;
  status: 'scheduled' | 'retired';
}

/** What the daily pages know about the Featured Case: the newest one that is out. */
export type NewestCase = Pick<FeaturedArchiveCase, 'case_number' | 'release_day'>;

/** What the popups on the daily page say about this week's case (plan §6.12). */
export interface CaseIntro extends NewestCase {
  /** The pictures open from the start, in words: "an X-ray and two CT series". */
  pictures: string;
  /** The moving strip of one of them. Null when the case has none. */
  strip: { url: string; label: string; sliceCount: number } | null;
}

export interface FeaturedResultInput {
  case_id: string;
  case_number: number;
  won: boolean;
  guess_count: number;
  stages_unlocked: number;
  guesses: string[];
  player_hash: string | null;
  /** True when the game was started during the case's live week. */
  played_live: boolean;
  time_to_complete_seconds?: number;
}

export interface FeaturedResultOutput {
  /** False when the result didn't reach the database, so the caller can try again. */
  saved: boolean;
  isFirstSolver: boolean;
}

export interface FeaturedCaseStats {
  timesPlayed: number;
  wins: number;
  /** Wins by number of guesses. */
  guessDistribution: { [guessCount: number]: number };
}

/** How one player's finished case went, as the database gives it back (featured_player_results). */
export interface FeaturedPlayerResult {
  case_number: number;
  release_day: number;
  won: boolean;
  guess_count: number;
  played_live: boolean;
  /** When it was finished, as an ISO date. */
  played_at: string;
}
