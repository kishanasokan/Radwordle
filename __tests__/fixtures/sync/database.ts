import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'

/**
 * A real Postgres 17 inside the test, with the sync migration in it. Nothing leaves this process.
 *
 * As on the live project, anon, authenticated and service_role start with every right on new tables and
 * functions, so the tests also show that the migration takes those away. The one change to the migration
 * is its clock, which setNow() moves.
 */
export interface TestDatabase {
  /** Calls a database function as the website does, with the public key. */
  rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code: string; message: string } | null }>
  /** Runs SQL as the owner of the tables, or as another role. */
  query: <T = Record<string, unknown>>(sql: string, role?: string) => Promise<T[]>
  /** Null is the real time. */
  setNow: (time: number | null) => Promise<void>
}

const MIGRATION = path.resolve(__dirname, '../../../supabase/migrations/20261224120000_progress_sync.sql')

export const SETUP = `
  create table test_clock (now timestamptz);
  insert into test_clock values (null);
  create function test_now() returns timestamptz language sql stable security definer set search_path = ''
    as $$ select coalesce((select now from public.test_clock), pg_catalog.now()) $$;
`
export const readMigration = () => fs.readFileSync(MIGRATION, 'utf8').replaceAll('now()', 'public.test_now()')

export async function openDatabase(): Promise<TestDatabase> {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    ${SETUP}
    begin; ${readMigration()} commit;
  `)
  const { rows } = await db.query<{ name: string; args: string[]; types: string[] }>(`
    select proname as name, proargnames as args, array(select format_type(t, null) from unnest(proargtypes) t) as types
    from pg_proc where proname like 'sync\\_%'`)
  const functions = new Map(rows.map((row) => [row.name, row]))

  return {
    // The same query as the live project's API makes of a call
    async rpc(name, args) {
      const { args: names, types } = functions.get(name)!
      const given = Object.keys(args)
      const columns = given.map((arg) => `${arg} ${types[names.indexOf(arg)]}`)
      try {
        const data = await db.transaction(async (tx) => {
          await tx.exec('set local role anon')
          const result = await tx.query<{ data: unknown }>(
            `select public.${name}(${given.map((arg) => `${arg} => x.${arg}`)}) as data from json_to_record($1) as x(${columns})`,
            [JSON.stringify(args)]
          )
          return result.rows[0].data
        })
        return { data, error: null }
      } catch (error) {
        const { code, message } = error as { code: string; message: string }
        return { data: null, error: { code, message } }
      }
    },
    query: (sql, role) =>
      db.transaction(async (tx) => {
        if (role) await tx.exec(`set local role ${role}`)
        return (await tx.query(sql)).rows as never
      }),
    async setNow(time) {
      await db.query('update test_clock set now = $1', [time === null ? null : new Date(time).toISOString()])
    },
  }
}
