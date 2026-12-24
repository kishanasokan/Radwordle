import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { describePictures, previewPicture, previewUrl } from './featuredImages';
import { getDayNumber, weekStart } from './gameLogic';
import type {
  CaseIntro,
  FeaturedArchiveCase,
  FeaturedCase,
  FeaturedCaseStats,
  FeaturedPlayerResult,
  FeaturedResultInput,
  FeaturedResultOutput,
  FeaturedSeries,
  NewestCase,
} from '@/types/featured';

/**
 * Reads and saves for the weekly Featured Case. Only the featured_* tables are used here.
 *
 * The database hides a case until its Sunday whatever is asked for. The queries ask for released
 * cases only as well, so an earlier `today` (?day=N in development) hides later cases too.
 */

const RELEASED = ['scheduled', 'retired'];

// What the page needs. The unused vignette, the case title and the editor's fields are left out.
const CASE_COLUMNS = `
  id, case_number, release_day, answer, condition_description, clue_vignette, vignette_broad, vignette_narrow,
  radiopaedia_rid, radiopaedia_url, case_author, co_author_credit, citation, citation_full, preview_path,
  series:featured_series (
    id, picture_no, label, kind, stage_order, storage_prefix, slice_count, start_slice, width, height,
    caption, caption_stage_order, source_url, source_credit, source_license, source_license_url
  ),
  hints:featured_hints ( id, stage_order, text ),
  lab_panels:featured_lab_panels (
    id, name, stage_order,
    values:featured_lab_values ( id, test, value, value_text, unit, ref_low, ref_high, ref_text, flag )
  )
`;

export type CaseRow = Omit<FeaturedCase, 'clue'> & {
  clue_vignette: 'broad' | 'narrow';
  vignette_broad: string;
  vignette_narrow: string;
};

/** Asks for whole cases as the page needs them. The caller says which. */
export function selectCases(client: SupabaseClient) {
  return client
    .from('featured_cases')
    .select(CASE_COLUMNS)
    .not('hints.stage_order', 'is', null)
    .order('picture_no', { referencedTable: 'series' })
    .order('stage_order', { referencedTable: 'hints' })
    .order('stage_order', { referencedTable: 'lab_panels' })
    .order('display_order', { referencedTable: 'lab_panels' })
    .order('display_order', { referencedTable: 'lab_panels.values' });
}

/** Keeps only the vignette chosen as the clue. */
export function toFeaturedCase({ clue_vignette, vignette_broad, vignette_narrow, ...rest }: CaseRow): FeaturedCase {
  return { ...rest, clue: clue_vignette === 'narrow' ? vignette_narrow : vignette_broad };
}

/**
 * With FEATURED_FIXTURES=1 the reads return invented cases, because pages load their case on the
 * server, where the browser tests can't step in. A production build ignores the setting and leaves
 * the invented cases out.
 */
async function loadFixtures() {
  if (process.env.NODE_ENV === 'production' || process.env.FEATURED_FIXTURES !== '1') return null;
  return import('@/__tests__/fixtures/featured/cases');
}

/** Where the pictures are, when not at their real address: the development server draws those of the invented cases. */
export function getImageBase(): string | undefined {
  return process.env.NODE_ENV !== 'production' && process.env.FEATURED_FIXTURES === '1' ? '/dev/featured/images' : undefined;
}

async function findCase(column: 'case_number' | 'release_day', value: number, today: number): Promise<FeaturedCase | null> {
  const fixtures = await loadFixtures();
  if (fixtures) return fixtures.releasedCases(today).find((c) => c[column] === value) ?? null;

  const { data, error } = await selectCases(supabase)
    .in('status', RELEASED)
    .lte('release_day', today)
    .eq(column, value)
    .maybeSingle<CaseRow>();

  if (error) {
    console.error('Error getting featured case:', error);
    throw error;
  }
  return data && toFeaturedCase(data);
}

/** This week's case, or null when no case was released on the latest Sunday. */
export function getLiveCase(today: number): Promise<FeaturedCase | null> {
  return findCase('release_day', weekStart(today), today);
}

/** The newest released case: this week's, or the last one when no case came out on the latest Sunday. */
export async function getLatestCase(today: number): Promise<FeaturedCase | null> {
  const fixtures = await loadFixtures();
  if (fixtures) return fixtures.releasedCases(today)[0] ?? null;

  const { data, error } = await selectCases(supabase)
    .in('status', RELEASED)
    .lte('release_day', today)
    .order('release_day', { ascending: false })
    .limit(1)
    .maybeSingle<CaseRow>();

  if (error) {
    console.error('Error getting latest featured case:', error);
    throw error;
  }
  return data && toFeaturedCase(data);
}

/** A released case by its number, or null when there is none or its Sunday hasn't come yet. */
export function getCaseByNumber(caseNumber: number, today: number): Promise<FeaturedCase | null> {
  return findCase('case_number', caseNumber, today);
}

/** Every released case, newest first, without answers. */
export async function getArchiveCases(today: number): Promise<FeaturedArchiveCase[]> {
  const fixtures = await loadFixtures();
  if (fixtures) {
    return fixtures
      .releasedCases(today)
      .map(({ case_number, release_day }) => ({ case_number, release_day, status: 'scheduled' as const }));
  }

  const { data, error } = await supabase
    .from('featured_cases')
    .select('case_number, release_day, status')
    .in('status', RELEASED)
    .lte('release_day', today)
    .order('release_day', { ascending: false })
    .returns<FeaturedArchiveCase[]>();

  if (error) {
    console.error('Error getting featured archive:', error);
    throw error;
  }
  return data;
}

/**
 * The newest case that is out, for the daily pages that link to it. Null when there is none, and when
 * it can't be read: the daily game must open whatever happens to the Featured Case.
 */
export async function getNewestCase(today = getDayNumber()): Promise<NewestCase | null> {
  try {
    const [newest] = await getArchiveCases(today);
    return newest ? { case_number: newest.case_number, release_day: newest.release_day } : null;
  } catch {
    return null; // already logged
  }
}

type IntroRow = Pick<FeaturedCase, 'case_number' | 'release_day' | 'preview_path'> & {
  series: Pick<FeaturedSeries, 'picture_no' | 'label' | 'kind' | 'stage_order' | 'slice_count'>[];
};

/**
 * What the popups on the daily page need about this week's case. Null when there is none, and when it
 * can't be read. The rest of the case, such as what is still locked, stays out of the daily page.
 */
export async function getCaseIntro(today = getDayNumber()): Promise<CaseIntro | null> {
  try {
    const fixtures = await loadFixtures();
    let row: IntroRow | null | undefined;
    if (fixtures) {
      row = fixtures.releasedCases(today).find((c) => c.release_day === weekStart(today));
    } else {
      const { data, error } = await supabase
        .from('featured_cases')
        .select('case_number, release_day, preview_path, series:featured_series ( picture_no, label, kind, stage_order, slice_count )')
        .in('status', RELEASED)
        .eq('release_day', weekStart(today))
        .order('picture_no', { referencedTable: 'series' })
        .maybeSingle<IntroRow>();
      if (error) throw error;
      row = data;
    }
    if (!row) return null;

    const { case_number, release_day, preview_path, series } = row;
    const picture = previewPicture(series);
    return {
      case_number,
      release_day,
      pictures: describePictures(series),
      strip: preview_path && picture ? { url: previewUrl(preview_path, getImageBase()), label: picture.label, sliceCount: picture.slice_count } : null,
    };
  } catch (error) {
    console.error('Error getting the introduction of the featured case:', error);
    return null;
  }
}

/** Counts from all players for one case, or null when they can't be read. */
export async function getCaseStats(caseNumber: number): Promise<FeaturedCaseStats | null> {
  const fixtures = await loadFixtures();
  if (fixtures) return fixtures.CASE_STATS;

  const [totals, distribution] = await Promise.all([
    supabase.from('featured_stats_by_case').select('times_played, wins').eq('case_number', caseNumber).maybeSingle(),
    supabase.from('featured_guess_distribution_by_case').select('guess_count, wins').eq('case_number', caseNumber),
  ]);
  const error = totals.error ?? distribution.error;
  if (error) {
    console.error('Error getting featured case stats:', error);
    return null;
  }

  return {
    // No row means nobody has finished this case yet.
    timesPlayed: totals.data?.times_played ?? 0,
    wins: totals.data?.wins ?? 0,
    guessDistribution: Object.fromEntries((distribution.data ?? []).map((row) => [row.guess_count, row.wins])),
  };
}

// Postgres error for a row that already exists.
const ALREADY_SAVED = '23505';

/**
 * Saves a finished game. Each player has one result per case, so sending it again changes nothing
 * and counts as saved. Results can be added but not read back.
 */
export async function submitFeaturedResult(result: FeaturedResultInput): Promise<FeaturedResultOutput> {
  if (await loadFixtures()) return { saved: true, isFirstSolver: false };

  // Read the wins first, because afterwards they include this game.
  const isFirstSolver = result.won && (await getCaseStats(result.case_number))?.wins === 0;

  const { error } = await supabase.from('featured_results').insert({
    case_id: result.case_id,
    case_number: result.case_number,
    won: result.won,
    guess_count: result.guess_count,
    stages_unlocked: result.stages_unlocked,
    guesses: result.guesses,
    player_hash: result.player_hash,
    played_live: result.played_live,
    is_first_solver: isFirstSolver,
    time_to_complete_seconds:
      result.time_to_complete_seconds === undefined ? null : Math.round(result.time_to_complete_seconds),
  });

  if (error?.code === ALREADY_SAVED) return { saved: true, isFirstSolver: false };
  if (error) {
    // Don't throw: a result that can't be saved must not break the game.
    console.error('Error saving featured result:', error);
    return { saved: false, isFirstSolver: false };
  }
  return { saved: true, isFirstSolver };
}

/** Every case this player has finished, to put back on a device that lost them. Throws when they can't be read. */
export async function getPlayerResults(playerHash: string): Promise<FeaturedPlayerResult[]> {
  const { data, error } = await supabase.rpc('featured_player_results', { p_hash: playerHash }, { get: true });
  if (error) {
    console.error('Error getting featured results of a player:', error);
    throw error;
  }
  return data;
}
