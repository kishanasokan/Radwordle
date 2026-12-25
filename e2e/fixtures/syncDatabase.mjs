import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

/**
 * A real Postgres 17 inside this process, with the sync migration in it. The unit tests use it through
 * __tests__/fixtures/sync/database.ts, and fakeSupabase.mjs gives it to the site. Nothing is kept.
 *
 * As on the live project, anon, authenticated and service_role start with every right on new tables and
 * functions, so the tests also show that the migration takes those away. The one change to the migration
 * is its clock, which the unit tests can move.
 */
const MIGRATION = fileURLToPath(new URL('../../supabase/migrations/20261224120000_progress_sync.sql', import.meta.url));

const ANATOMY_MIGRATIONS = ['20261225120000_anatomy_tables', '20261225180000_anatomy_matches'].map((name) =>
  fileURLToPath(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url))
);

export const SETUP = `
  create table test_clock (now timestamptz);
  insert into test_clock values (null);
  create function test_now() returns timestamptz language sql stable security definer set search_path = ''
    as $$ select coalesce((select now from public.test_clock), pg_catalog.now()) $$;
`;
const read = (file) => fs.readFileSync(file, 'utf8').replaceAll('now()', 'public.test_now()');
export const readMigration = () => read(MIGRATION);
export const readAnatomyMigration = () => ANATOMY_MIGRATIONS.map(read).join('\n');

/** @param {{ withAnatomy?: boolean }} [options] Whether Learn Anatomy's migrations go after it. */
export async function openSyncDatabase({ withAnatomy = false } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    ${SETUP}
    begin; ${readMigration()} commit;
    ${withAnatomy ? `begin; ${readAnatomyMigration()} commit;` : ''}
  `);
  const { rows } = await db.query(`
    select proname as name, proargnames as args, array(select format_type(t, null) from unnest(proargtypes) t) as types
    from pg_proc where proname like 'sync\\_%' or proname like 'anatomy\\_%'`);
  const functions = new Map(rows.map((row) => [row.name, row]));

  /**
   * Calls a database function as the website does, with the public key and the same query as the live
   * project's API makes of it.
   *
   * @param {string} name
   * @param {Record<string, unknown>} args
   * @returns {Promise<{ data: unknown; error: { code: string; message: string } | null }>}
   */
  async function rpc(name, args) {
    const { args: names, types } = functions.get(name);
    const given = Object.keys(args);
    const columns = given.map((arg) => `${arg} ${types[names.indexOf(arg)]}`);
    try {
      const data = await db.transaction(async (tx) => {
        await tx.exec('set local role anon');
        const result = await tx.query(
          `select public.${name}(${given.map((arg) => `${arg} => x.${arg}`)}) as data ${given.length > 0 ? `from json_to_record($1) as x(${columns})` : ''}`,
          given.length > 0 ? [JSON.stringify(args)] : []
        );
        return result.rows[0].data;
      });
      return { data, error: null };
    } catch ({ code, message }) {
      return { data: null, error: { code, message } };
    }
  }

  return { db, rpc, has: (/** @type {string} */ name) => functions.has(name) };
}
