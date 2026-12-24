import { createClient } from '@supabase/supabase-js';
import type { DatabaseSettings } from '../featured/settings';
import type { DailyPuzzle, SystemRow } from './organSystems';

const PAGE = 1000; // Supabase returns at most this many rows at a time.

/** Reads the daily puzzles, and reads and writes puzzle_systems. Uses the service key. */
export function createSystemsDatabase({ url, serviceKey }: DatabaseSettings) {
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  async function readAll<Row>(table: string, columns: string, order: string[]): Promise<Row[]> {
    const rows: Row[] = [];
    for (;;) {
      let query = db.from(table).select(columns);
      for (const column of order) query = query.order(column);
      const { data, error } = await query.range(rows.length, rows.length + PAGE - 1).returns<Row[]>();
      if (error) throw new Error(`The database couldn't read ${table}: ${error.message}`);
      rows.push(...data);
      if (data.length < PAGE) return rows;
    }
  }

  return {
    async readPuzzles(): Promise<DailyPuzzle[]> {
      const puzzles = await readAll<{ id: string; puzzle_number: number; answer: string }>('puzzles', 'id, puzzle_number, answer', ['puzzle_number']);
      const schedule = await readAll<{ day_number: number; puzzle_id: string | null }>('puzzle_schedule', 'day_number, puzzle_id', ['day_number']);
      const days = new Map<string, number[]>();
      for (const { day_number, puzzle_id } of schedule) {
        if (puzzle_id) days.set(puzzle_id, [...(days.get(puzzle_id) ?? []), day_number]);
      }
      return puzzles.map(({ id, puzzle_number, answer }) => ({ puzzleNumber: puzzle_number, answer, days: days.get(id) ?? [] }));
    },

    readSystems: () => readAll<SystemRow>('puzzle_systems', 'puzzle_number, system', ['puzzle_number', 'system']),

    async addSystems(rows: SystemRow[]) {
      const { error } = await db.from('puzzle_systems').insert(rows);
      if (error) throw new Error(`The database couldn't add the systems: ${error.message}`);
    },

    async removeSystem({ puzzle_number, system }: SystemRow) {
      const { error } = await db.from('puzzle_systems').delete().eq('puzzle_number', puzzle_number).eq('system', system);
      if (error) throw new Error(`The database couldn't remove ${system} from puzzle ${puzzle_number}: ${error.message}`);
    },
  };
}
