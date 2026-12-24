import { createClient } from '@supabase/supabase-js';
import { selectCases as selectRows, toFeaturedCase, type CaseRow } from '@/lib/featured';
import { getDayNumber, weekStart } from '@/lib/gameLogic';
import type { FeaturedCase } from '@/types/featured';
import { getDataDir } from './dataDir';
import { loadPuzzles, selectCases } from './loadPuzzles';
import { getDatabaseSettings } from './settings';

/**
 * An uploaded case that isn't out yet, for /featured/preview/<week>. It uses the service key, so only a
 * development server may load this file, and only on the server. It reads and never writes.
 */
export async function getPreviewCase(which: string, live: boolean): Promise<FeaturedCase | null> {
  const { url, serviceKey } = getDatabaseSettings(live);
  const [{ catalogN, week }] = selectCases(loadPuzzles(getDataDir()).cases, /^\d+$/.test(which) ? `W${which}` : which);

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await selectRows(db).eq('catalog_n', catalogN).maybeSingle<CaseRow>();
  if (error) throw new Error(`The database couldn't read the case: ${error.message}`);
  if (!data) return null;
  // A draft has no number or Sunday yet. It is shown as if it were this week's case.
  return { ...toFeaturedCase(data), case_number: data.case_number ?? week ?? 0, release_day: data.release_day ?? weekStart(getDayNumber()) };
}
