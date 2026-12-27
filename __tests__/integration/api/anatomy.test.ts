/** Reports and totals, from the page's own code down to a real Postgres (ANATOMY_PLAN.md §7). */
import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as postReport } from '@/app/api/anatomy/report/route'
import { POST as postTotals } from '@/app/api/anatomy/totals/route'
import { noteAnswer, sendReport, sendTotals } from '@/lib/anatomy/feedback'
import { getSiteKey } from '@/lib/anatomy/server/site'
import { findLibrary } from '@/lib/anatomy/source'
import { getDeviceCode, getUnsent } from '@/lib/anatomy/storage'
import { openDatabase, type TestDatabase } from '../../fixtures/sync/database'
import { PEPPER } from '../../fixtures/sync/google'

const { database } = vi.hoisted(() => ({ database: { rpc: null as null | ((name: string, args: Record<string, unknown>) => unknown) } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc!(name, args) } }))

const LIBRARY = '0123456789ab'
let db: TestDatabase
let storage: Record<string, string>
let sent: string[]
/** Runs while a request is on its way. */
let during: () => void
beforeAll(async () => { db = await openDatabase({ withAnatomy: true }) })
beforeEach(async () => {
  database.rpc = db.rpc
  vi.stubEnv('SYNC_PEPPER', PEPPER)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  ;[storage, sent, during] = [{}, [], () => {}]
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage[key] ?? null, setItem: (key: string, value: string) => { storage[key] = value } })
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    sent.push(String(init.body))
    during()
    return post(path, init.body as string)
  })
  for (const table of ['library', 'reports', 'mark_totals']) await db.query(`delete from anatomy_${table}`)
  const hash = createHash('sha256').update(Buffer.from(getSiteKey(), 'hex')).digest('hex')
  await db.query(`insert into anatomy_library (path, site_key_hash) values ('anatomy/library/${LIBRARY}.json', decode('${hash}', 'hex'))`)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const post = (path: string, body: string, origin = 'https://radiordle.org') =>
  (path.endsWith('report') ? postReport : postTotals)(new NextRequest(`https://radiordle.org${path}`, { method: 'POST', body, headers: { origin, host: 'radiordle.org' } }))
const totals = () => db.query('select mark, answered_right::int as r, answered_wrong::int as w from anatomy_mark_totals order by 1')

describe('reports', () => {
  it('save the mark, the reason and what was typed, and nothing that names the device', async () => {
    expect(await sendReport({ mark: 'm1', reason: 'answer', library: LIBRARY, answer: 'livver' })).toBe(true)
    const [row] = await db.query('select * from anatomy_reports')
    expect(row).toMatchObject({ mark: 'm1', reason: 'answer', library: LIBRARY, answer: 'livver', settled_at: null })
    expect(JSON.stringify(row)).not.toContain(getDeviceCode())
  })

  it('count once for a device, and take the mark out at five', async () => {
    for (let device = 0; device < 5; device++) {
      storage = {}
      await sendReport({ mark: 'm1', reason: 'highlight', library: LIBRARY })
      await sendReport({ mark: 'm1', reason: 'name', library: LIBRARY })
      vi.stubEnv('NODE_ENV', 'production')
      expect((await findLibrary())!.takenOut).toEqual(device === 4 ? ['m1'] : [])
      vi.unstubAllEnvs()
      vi.stubEnv('SYNC_PEPPER', PEPPER)
    }
  })

  it('tell when they didn’t arrive', async () => {
    database.rpc = async () => ({ data: null, error: { code: '500', message: 'down' } })
    expect(await sendReport({ mark: 'm1', reason: 'other', library: LIBRARY })).toBe(false)
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline') })
    expect(await sendReport({ mark: 'm1', reason: 'other', library: LIBRARY })).toBe(false)
  })

  it('refuse other sites and anything else', async () => {
    const good = { device: 'x'.repeat(32), mark: 'm1', reason: 'other', library: LIBRARY }
    expect((await post('/api/anatomy/report', JSON.stringify(good), 'https://evil.example')).status).toBe(403)
    for (const body of ['', '[]', 'null', JSON.stringify({ ...good, device: 'x' }), JSON.stringify({ ...good, reason: 'x' }), JSON.stringify({ ...good, mark: '<b>' }), JSON.stringify({ ...good, library: undefined })]) {
      expect((await post('/api/anatomy/report', body)).status).toBe(400)
    }
    expect((await post('/api/anatomy/report', 'x'.repeat(60_000))).status).toBe(413)
    expect(await db.query('select * from anatomy_reports')).toEqual([])
  })
})

describe('totals', () => {
  it('are sent once, without who answered', async () => {
    for (const isRight of [true, true, false]) noteAnswer('m1', isRight)
    noteAnswer('m2', false)
    await sendTotals()
    await sendTotals()
    expect(sent).toEqual(['{"totals":{"m1":[2,1],"m2":[0,1]}}'])
    expect(await totals()).toEqual([{ mark: 'm1', r: 2, w: 1 }, { mark: 'm2', r: 0, w: 1 }])
  })

  it('wait for the next time when they don’t arrive', async () => {
    noteAnswer('m1', true)
    database.rpc = async () => ({ data: null, error: { code: '500', message: 'down' } })
    await sendTotals()
    expect(getUnsent()).toEqual({ m1: [1, 0] })
    database.rpc = db.rpc
    await sendTotals()
    expect([getUnsent(), await totals()]).toEqual([{}, [{ mark: 'm1', r: 1, w: 0 }]])
  })

  it('keep what is answered while they are on their way, and more than one request can take', async () => {
    for (let i = 0; i < 120; i++) noteAnswer('m1', true)
    during = () => noteAnswer('m2', false)
    await sendTotals()
    expect(getUnsent()).toEqual({ m1: [21, 0], m2: [0, 1] })
  })
})

describe('the library of the live site', () => {
  beforeEach(() => vi.stubEnv('NODE_ENV', 'production'))

  it('is the one the database names, or none', async () => {
    expect(await findLibrary()).toEqual({ isFriendOff: false, base: 'https://images.radiordle.org', path: `anatomy/library/${LIBRARY}.json`, takenOut: [] })
    await db.query('update anatomy_library set friends_on = false')
    expect(await findLibrary()).toMatchObject({ isFriendOff: true })
    await db.query('delete from anatomy_library')
    expect(await findLibrary()).toBeNull()
  })

  it('is none before the tables are there, and an error keeps the page as it was', async () => {
    database.rpc = async () => ({ data: null, error: { code: 'PGRST202', message: 'no function' } })
    expect(await findLibrary()).toBeNull()
    database.rpc = async () => ({ data: null, error: { code: '', message: 'fetch failed' } })
    await expect(findLibrary()).rejects.toThrow('fetch failed')
    vi.stubEnv('NEXT_PHASE', 'phase-production-build')
    expect(await findLibrary()).toBeNull()
  })
})
