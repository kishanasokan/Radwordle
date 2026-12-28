/** A friend match through its route, down to a real Postgres (ANATOMY_PLAN.md §8). The timing is tested in anatomyMatches.test.ts. */
import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/anatomy/match/route'
import type { MatchRequest, MatchState } from '@/lib/anatomy/match'
import { getSiteKey } from '@/lib/anatomy/server/site'
import { inventedLibrary } from '../../fixtures/anatomy/inventedLibrary'
import { openDatabase, type TestDatabase } from '../../fixtures/sync/database'
import { PEPPER } from '../../fixtures/sync/google'

const { database } = vi.hoisted(() => ({ database: { rpc: null as null | ((name: string, args: Record<string, unknown>) => unknown) } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc!(name, args) } }))

let db: TestDatabase
beforeAll(async () => { db = await openDatabase({ withAnatomy: true }) })
beforeEach(async () => {
  database.rpc = db.rpc
  vi.stubEnv('SYNC_PEPPER', PEPPER)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (url: string) => {
    expect(url).toBe('https://radiordle.org/dev/anatomy/files/anatomy/library/current.json')
    return Response.json(inventedLibrary)
  })
  await db.setNow(null)
  await db.query('delete from anatomy_matches')
  await db.query('delete from anatomy_library')
  const hash = createHash('sha256').update(Buffer.from(getSiteKey(), 'hex')).digest('hex')
  await db.query(`insert into anatomy_library (path, site_key_hash) values ('anatomy/library/0123456789ab.json', decode('${hash}', 'hex'))`)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const [HOST, FRIEND] = ['h'.repeat(32), 'f'.repeat(32)]
const MARKS = inventedLibrary.marks.slice(0, 5)
const nameOf = (structure: string) => inventedLibrary.structures.find(({ id }) => id === structure)!.name

async function send(body: object, origin = 'https://radiordle.org') {
  const response = await POST(new NextRequest('https://radiordle.org/api/anatomy/match', { method: 'POST', body: JSON.stringify(body), headers: { origin, host: 'radiordle.org' } }))
  return { status: response.status, body: (await response.json()) as MatchState }
}
const ask = async (body: MatchRequest) => {
  const { status, body: state } = await send(body)
  expect(status).toBe(200)
  return state
}
/** Both are in, and the first structure is on. */
async function begin(game: 'battle' | 'blitz') {
  const { code } = await ask({ action: 'create', player: HOST, game, seconds: game === 'battle' ? 10 : 60, marks: MARKS.map(({ id }) => id), filters: 'all.any.1', name: 'Ana' })
  await ask({ action: 'join', player: FRIEND, code, name: ' Bo\u202e \n x' })
  await ask({ action: 'ready', player: HOST, code, isReady: true })
  await ask({ action: 'ready', player: FRIEND, code, isReady: true })
  await db.setNow(Date.now() + 6000)
  return code
}

describe('a friend match', () => {
  it('gives the point to a right answer, and says so at once', async () => {
    const code = await begin('battle')
    const typed = nameOf(MARKS[0].structure)
    // The test's clock stands still, so it moves on while the route waits
    const claim = ask({ action: 'claim', player: FRIEND, code, round: 1, mark: MARKS[0].id, ms: 1500, typed })
    await new Promise((resolve) => setTimeout(resolve, 200))
    await db.setNow(Date.now() + 6500)
    expect(await claim).toMatchObject({ winners: [2], me: 2 })
    expect(await ask({ action: 'look', player: HOST, code })).toMatchObject({ winners: [2], me: 1 })
  })

  it('checks the answer itself', async () => {
    const code = await begin('battle')
    const claim = { action: 'claim', player: FRIEND, code, round: 1, mark: MARKS[0].id, ms: 1500, typed: 'xqzw' }
    expect((await send(claim)).status).toBe(400)
    expect((await send({ ...claim, mark: 'unknown', typed: nameOf(MARKS[0].structure) })).status).toBe(400)
    await db.setNow(Date.now() + 7000)
    expect((await ask({ action: 'look', player: HOST, code })).winners).toEqual([])
  })

  it('takes names, cleaned up', async () => {
    const code = await begin('battle')
    expect((await ask({ action: 'look', player: HOST, code })).names).toEqual(['Ana', 'Bo x'])
    expect((await ask({ action: 'name', player: HOST, code, name: 'A very long name for a player' })).names[0]).toBe('A very long name')
  })

  it('counts a wrong answer in a Battle, but not a close or a right one', async () => {
    const code = await begin('battle')
    const miss = { action: 'miss', player: HOST, code, mark: MARKS[0].id, typed: 'xqzw', misses: 1 }
    expect((await send(miss)).body.misses).toEqual([1, 0])
    for (const change of [{ typed: nameOf(MARKS[0].structure) }, { typed: '' }, { mark: 'unknown' }, { misses: 'many' }]) expect((await send({ ...miss, ...change })).status).toBe(400)
  })

  it('checks a match that is on with the library it began with', async () => {
    const code = await begin('battle')
    // Since then the site has a library without this structure's name
    const loaded = vi.fn(async (url: string) =>
      Response.json(url.includes('aaaaaaaaaaaa') ? inventedLibrary : { ...inventedLibrary, marks: inventedLibrary.marks.slice(5) }))
    vi.stubGlobal('fetch', loaded)
    const claim = { action: 'claim', player: FRIEND, code, round: 1, mark: MARKS[0].id, ms: 1500, typed: nameOf(MARKS[0].structure) }
    expect((await send({ ...claim, library: 'bbbbbbbbbbbb' })).status).toBe(400)
    expect((await send({ ...claim, library: 'aaaaaaaaaaaa' })).status).toBe(200)
    expect((await send({ ...claim, library: '../../other' })).status).toBe(400)
    expect(loaded.mock.calls.map(([url]) => url)).toEqual(['bbbbbbbbbbbb', 'aaaaaaaaaaaa'].map((version) => `https://images.radiordle.org/anatomy/library/${version}.json`))
  })

  it('counts Blitz itself, each structure once', async () => {
    const code = await begin('blitz')
    const right = MARKS.slice(0, 3).map(({ id, structure }) => [id, structure] as [string, string])
    const picks = [...right, right[0], [MARKS[3].id, MARKS[0].structure], ['unknown', 'x']] as [string, string][]
    expect(await ask({ action: 'score', player: HOST, code, picks })).toMatchObject({ scores: [3, 0], misses: [1, 0] })
  })

  it('refuses other sites, strangers and anything else', async () => {
    const code = await begin('battle')
    expect((await send({ action: 'look', player: HOST, code }, 'https://evil.example')).status).toBe(403)
    expect((await send({ action: 'look', player: 's'.repeat(32), code })).body).toEqual({ status: 'none' })
    for (const body of [
      {}, { action: 'look', player: 'x', code }, { action: 'dance', player: HOST, code }, { action: 'look', player: HOST }, { action: 'score', player: HOST, code, picks: 'x' },
      { action: 'create', player: HOST, game: 'battle', seconds: 5, marks: ['unknown'] }, { action: 'create', player: HOST, game: 'battle', seconds: 6, marks: MARKS.map(({ id }) => id), filters: 'all.any.1' },
    ]) expect((await send(body)).status).toBe(400)
  })

  it('keeps neither a player’s key nor an address', async () => {
    await begin('battle')
    const [row] = await db.query('select * from anatomy_matches')
    expect(JSON.stringify(row)).not.toMatch(/h{32}|f{32}|unknown/)
  })
})
