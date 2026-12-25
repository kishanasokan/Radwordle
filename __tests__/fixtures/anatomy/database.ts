import fs from 'node:fs'
import path from 'node:path'
import { openSyncDatabase } from '../../../e2e/fixtures/syncDatabase.mjs'

export const readAnatomyMigration = () =>
  fs.readFileSync(path.resolve(__dirname, '../../../supabase/migrations/20261225120000_anatomy_tables.sql'), 'utf8').replaceAll('now()', 'public.test_now()')

/** The Postgres of the sync tests, with the Anatomy migration after it. */
export async function openAnatomyDatabase() {
  const { db, rpc: syncRpc } = await openSyncDatabase()
  const listOthers = async () =>
    (await db.query(`select c.relname, c.relacl::text, c.relrowsecurity, (select count(*)::int from pg_trigger where tgrelid = c.oid) as triggers
      from pg_class c where relnamespace = 'public'::regnamespace and relname not like 'anatomy\\_%'
      union all select proname, proacl::text, prosecdef, hashtext(prosrc) from pg_proc
      where pronamespace = 'public'::regnamespace and proname not like 'anatomy\\_%' order by 1`).then(({ rows }) => rows)) as object[]
  const before = await listOthers()
  await db.exec(`begin; ${readAnatomyMigration()} commit;`)

  return {
    /** Everything that isn't Anatomy's, with its rights: before the migration and now. */
    others: { before, now: await listOthers() },
    syncRpc,
    query: async <T = Record<string, unknown>>(sql: string, role?: string): Promise<T[]> =>
      db.transaction(async (tx) => {
        if (role) await tx.exec(`set local role ${role}`)
        return (await tx.query(sql)).rows as T[]
      }),
    /** Calls a function with the public key, as the website does. Throws what the database throws. */
    call: async <T = Record<string, unknown>>(name: string, ...args: unknown[]): Promise<T> =>
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        const values = args.map((arg) => (typeof arg === 'object' && arg !== null ? JSON.stringify(arg) : arg))
        return ((await tx.query(`select public.anatomy_${name}(${args.map((_, i) => `$${i + 1}`)}) as data`, values)).rows[0] as { data: T }).data
      }),
    setNow: (time: number | null) => db.query('update test_clock set now = $1', [time === null ? null : new Date(time).toISOString()]),
  }
}
