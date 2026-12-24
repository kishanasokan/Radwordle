import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sameName } from './checkPuzzle';
import type { CaseContent } from './payload';
import type { DatabaseSettings } from './settings';
import type { UploadState } from './uploadState';

/** A whole case as featured_save_case takes it: the puzzle files' content plus what the upload adds. */
export interface FullCase extends Omit<CaseContent, 'case' | 'series'> {
  case: CaseContent['case'] & {
    storage_token: string;
    preview_path: string | null;
    // Not in the puzzle files. Whatever was typed into the database stays.
    condition_description: string | null;
    editor_notes: string | null;
  };
  series: (CaseContent['series'][number] & Omit<UploadState['pictures'][string], 'hash'>)[];
}

export interface CaseStatus {
  id: string;
  catalog_n: number;
  radiopaedia_title: string;
  status: 'draft' | 'ready' | 'scheduled' | 'retired';
  release_day: number | null;
  case_number: number | null;
}

export interface StoredCase extends CaseStatus {
  full: FullCase;
}

const STATUS_COLUMNS = 'id, catalog_n, radiopaedia_title, status, release_day, case_number';

const FULL_COLUMNS = `
  ${STATUS_COLUMNS}, storage_token, preview_path, condition_description, editor_notes,
  answer, vignette_broad, vignette_narrow, clue_vignette, clue_origin, radiopaedia_rid, radiopaedia_url,
  case_author, co_author_credit, doi, study_ids, published_on, citation, citation_full, category, domain,
  series:featured_series (
    picture_no, label, kind, stage_order, study_id, caption, caption_stage_order, caption_origin, source_title,
    source_author, source_url, source_license, source_license_url, source_credit, source_rid,
    storage_prefix, slice_count, start_slice, width, height
  ),
  hints:featured_hints ( option_no, text, tag, modality, origin, stage_order ),
  labs:featured_lab_panels (
    name, stage_order, display_order,
    values:featured_lab_values ( test, value, value_text, unit, ref_low, ref_high, ref_text, origin, display_order )
  )
`;

type FullRow = CaseStatus & Omit<FullCase['case'], 'catalog_n' | 'radiopaedia_title'> & Omit<FullCase, 'case'>;

/** Everything the commands read from and write to the database. They use the service key. */
export type CaseDatabase = ReturnType<typeof createCaseDatabase>;

export function createCaseDatabase({ url, serviceKey }: DatabaseSettings) {
  const db: SupabaseClient = createClient(url, serviceKey, { auth: { persistSession: false } });

  const fail = (what: string, error: { message: string }): never => {
    throw new Error(`The database couldn't ${what}: ${error.message}`);
  };

  async function readGuessList(): Promise<string[]> {
    const names: string[] = [];
    const PAGE = 1000; // Supabase returns at most this many rows at a time.
    for (;;) {
      const { data, error } = await db.from('conditions').select('name').order('id').range(names.length, names.length + PAGE - 1);
      if (error) return fail('read the guess list', error);
      names.push(...data.map((row) => row.name as string));
      if (data.length < PAGE) return names;
    }
  }

  return {
    async readCase(catalogN: number): Promise<StoredCase | null> {
      const { data, error } = await db
        .from('featured_cases')
        .select(FULL_COLUMNS)
        .eq('catalog_n', catalogN)
        .order('picture_no', { referencedTable: 'series' })
        .order('option_no', { referencedTable: 'hints' })
        .order('display_order', { referencedTable: 'labs' })
        .order('display_order', { referencedTable: 'labs.values' })
        .maybeSingle<FullRow>();
      if (error) return fail('read the case', error);
      if (!data) return null;
      const { id, status, release_day, case_number, series, hints, labs, ...rest } = data;
      const { catalog_n, radiopaedia_title } = rest;
      return { id, catalog_n, radiopaedia_title, status, release_day, case_number, full: { case: rest, series, hints, labs } };
    },

    async readStatuses(): Promise<CaseStatus[]> {
      const { data, error } = await db.from('featured_cases').select(STATUS_COLUMNS).order('catalog_n').returns<CaseStatus[]>();
      return error ? fail('list the cases', error) : data;
    },

    /** Whether the answer still has to be added to the guess list, ignoring capitals and outer spaces. */
    async isNewName(name: string): Promise<boolean> {
      return !(await readGuessList()).some((existing) => sameName(existing, name));
    },

    /** Adds a row to the guess list that the daily game shares. It never changes one. */
    async addName(name: string) {
      const { error } = await db.from('conditions').insert({ name: name.trim() });
      if (error) fail(`add "${name}" to the guess list`, error);
    },

    /** Saves the whole case in one transaction. Kishan has reviewed every line of puzzles.json. */
    async saveCase(full: FullCase) {
      const p = { ...full, case: { ...full.case, reviewed_at: new Date().toISOString() } };
      const { error } = await db.rpc('featured_save_case', { p });
      if (error) fail('save the case', error);
    },

    /** Takes cases off the schedule. A case that is out stays, whatever is asked. */
    async unschedule(ids: string[], today: number) {
      const { data, error } = await db
        .from('featured_cases')
        .update({ status: 'draft', release_day: null, case_number: null })
        .in('id', ids)
        .eq('status', 'scheduled')
        .gt('release_day', today)
        .select('id');
      if (error) return fail('take cases off the schedule', error);
      if (data.length !== ids.length) throw new Error('Some of these cases changed or came out in the meantime. Run the command again.');
    },

    /** Gives an unscheduled case its Sunday and number. */
    async schedule(id: string, releaseDay: number, caseNumber: number) {
      const { data, error } = await db
        .from('featured_cases')
        .update({ status: 'scheduled', release_day: releaseDay, case_number: caseNumber })
        .eq('id', id)
        .in('status', ['draft', 'ready'])
        .select('id');
      if (error) return fail(`schedule case ${caseNumber}`, error);
      if (data.length !== 1) throw new Error(`Case ${caseNumber} changed in the meantime. Run the command again.`);
    },
  };
}
