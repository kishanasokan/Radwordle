import { openSyncDatabase, readMigration, SETUP } from '../../../e2e/fixtures/syncDatabase.mjs'

export { readMigration, SETUP }

/** The Postgres of e2e/fixtures/syncDatabase.mjs, with a clock that setNow() moves. */
export interface TestDatabase {
  /** Calls a database function as the website does, with the public key. */
  rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code: string; message: string } | null }>
  /** Runs SQL as the owner of the tables, or as another role. */
  query: <T = Record<string, unknown>>(sql: string, role?: string) => Promise<T[]>
  /** Null is the real time. */
  setNow: (time: number | null) => Promise<void>
}

export async function openDatabase(options?: { withAnatomy?: boolean }): Promise<TestDatabase> {
  const { db, rpc } = await openSyncDatabase(options)
  return {
    rpc,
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
