import { supabase } from '@/lib/supabase';
import { NotConnected } from '@/lib/sync/server/database';
import { BadRequest } from '@/lib/sync/server/read';
import type { DeviceProgress } from '../saved';

/**
 * Learn Anatomy in Save progress, through the database functions of supabase/migrations/…_anatomy_tables.sql.
 * They take the same device keys as those of the daily (`lib/sync/server/keys.ts`).
 */

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

type Counted = Omit<DeviceProgress, 'isThis'>;

/** The database checks what is in them. */
export function readCounted({ counts, bests }: Record<string, unknown>): Counted {
  if (!isRecord(counts) || !isRecord(bests)) throw new BadRequest('counts and bests are needed');
  return { counts, bests } as Counted;
}

async function call(name: string, args: Record<string, unknown>): Promise<DeviceProgress[]> {
  const { data, error } = await supabase.rpc(`anatomy_${name}`, args);
  if (error?.code === '22023') throw new BadRequest('These aren’t counts and bests');
  if (error) throw new Error(`anatomy_${name} failed: ${error.code} ${error.message}`);
  if (data.status === 'disconnected') throw new NotConnected();
  return data.devices.map(({ is_this, counts, bests }: { is_this: boolean } & Counted) => ({ isThis: is_this, counts, bests }));
}

export const saveProgress = (token: string, { counts, bests }: Counted) => call('save_progress', { p_token: token, p_counts: counts, p_bests: bests });

/** What every device has. After two profiles were combined, this also moves what the other one had. */
export const fetchProgress = (token: string) => call('fetch_progress', { p_token: token });

/**
 * The same, for the routes of the daily. Null when it can't be read: the daily's progress never waits for Learn Anatomy's.
 */
export async function fetchProgressOrNull(token: string): Promise<DeviceProgress[] | null> {
  try {
    return await fetchProgress(token);
  } catch (error) {
    console.error('Anatomy’s progress wasn’t read:', error instanceof Error ? error.message : error);
    return null;
  }
}
