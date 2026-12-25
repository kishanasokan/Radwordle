import type { OldResult } from './combine';

/**
 * The results that this player's browser sent when it finished its games. They say how each game day
 * was played, which the game day itself doesn't (FEATURED_PLAN.md §9.3). It only reads.
 */

// Supabase returns at most 1,000 rows per request and leaves out the rest without an error.
const PAGE_SIZE = 1000;
type Page = { data: unknown; error: unknown };

async function readAll<T>(readPage: (from: number, to: number) => PromiseLike<Page>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await readPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** All of the player's games in one answer, oldest first. */
async function readGames(answer: PromiseLike<Page>): Promise<OldResult[]> {
  const { data, error } = await answer;
  if (error) throw error;
  return data as OldResult[];
}

export interface OwnResults {
  results: OldResult[];
  /** The number of the puzzle of each day so far. */
  puzzleOnDay: Record<number, number>;
}

/** Throws when they can't be read. Connecting then has to wait. */
export async function readOwnResults(playerHash: string, today: number): Promise<OwnResults> {
  // Only for this, so that no other page waits for the database client
  const { supabase } = await import('@/lib/supabase');
  const [results, schedule, puzzles] = await Promise.all([
    readGames(supabase.rpc('player_results', { p_hash: playerHash }, { get: true })),
    readAll<{ day_number: number; puzzle_id: string }>((from, to) =>
      supabase.from('puzzle_schedule').select('day_number, puzzle_id').lte('day_number', today).order('day_number').range(from, to)
    ),
    readAll<{ id: string; puzzle_number: number }>((from, to) => supabase.from('puzzles').select('id, puzzle_number').order('id').range(from, to)),
  ]);
  const numberOf = new Map(puzzles.map(({ id, puzzle_number }) => [id, puzzle_number]));
  const puzzleOnDay: Record<number, number> = {};
  for (const { day_number, puzzle_id } of schedule) {
    const puzzleNumber = numberOf.get(puzzle_id);
    if (puzzleNumber !== undefined) puzzleOnDay[day_number] = puzzleNumber;
  }
  return { results, puzzleOnDay };
}
