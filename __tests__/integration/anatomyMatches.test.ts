/**
 * Friend matches in the database (ANATOMY_PLAN.md §8), on a real Postgres with a clock that the test moves.
 * The player who pressed Enter first gets the point, on slow, uneven and lost connections too.
 */
import { createHash } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openAnatomyDatabase } from '../fixtures/anatomy/database'

const key = (value: string) => createHash('sha256').update(value).digest('hex')
const SITE = key('site')
const [HOST, FRIEND] = [key('host'), key('friend')]
const LIBRARY = '0123456789ab'

interface State {
  status: string; code: string; me: number; players: number; friend_left: boolean; starts_in: number | null
  winners: number[]; scores: number[]; is_over: boolean; is_longer: boolean; next: string | null
}
let db: Awaited<ReturnType<typeof openAnatomyDatabase>>
let now: number
const at = async (time: number) => { now = time; await db.setNow(time) }
const wait = (ms: number) => at(now + ms)
beforeAll(async () => {
  db = await openAnatomyDatabase()
  await db.query(`insert into anatomy_library (path, site_key_hash) values ('anatomy/library/${LIBRARY}.json', sha256(decode('${SITE}', 'hex')))`)
})
beforeEach(async () => {
  await db.query('delete from anatomy_matches')
  await at(Date.UTC(2026, 11, 25, 12))
})

const literal = (values: string[]) => `{${values.join()}}`
const create = (game = 'battle', { seconds = game === 'battle' ? 5 : 60, count = game === 'battle' ? 5 : 80, address = 'home', site = SITE, player = HOST, after = null as string | null } = {}) =>
  db.call<State>('match_create', site, player, key(address), game, seconds, literal(Array.from({ length: count }, (_, i) => `mark-${i}`)), 'all.any.1', LIBRARY, after)
const join = (code: string, player = FRIEND) => db.call<State>('match_join', SITE, code, player)
const turn = (code: string, player: string, action: string | null = null, round: number | null = null, ms: number | null = null, score: number | null = null) =>
  db.call<State>('match_turn', SITE, code, player, action, round, ms, round === null ? null : `mark-${round - 1}`, score)

/** A match whose first structure is on screen now. */
async function begin(game = 'battle') {
  const { code } = await create(game)
  await join(code)
  await turn(code, HOST, 'start')
  await wait(4000)
  return { code, claim: (player: string, round: number, ms: number) => turn(code, player, 'claim', round, ms), look: () => turn(code, HOST) }
}

describe('before the start', () => {
  it('two players fit in, and joining again is fine', async () => {
    const made = await create()
    expect(made).toMatchObject({ status: 'ok', me: 1, players: 1, starts_in: null, is_over: false })
    expect(made.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/)
    expect(await join(made.code)).toMatchObject({ me: 2, players: 2 })
    expect(await join(made.code)).toMatchObject({ me: 2, players: 2 })
    expect(await join(made.code, HOST)).toMatchObject({ me: 1, players: 2 })
    expect(await join(made.code, key('third'))).toEqual({ status: 'full' })
    expect(await turn(made.code, key('third'))).toEqual({ status: 'none' })
  })

  it('only the host starts it, once the friend is there, and only once', async () => {
    const { code } = await create()
    expect((await turn(code, HOST, 'start')).starts_in).toBeNull()
    await join(code)
    expect((await turn(code, FRIEND, 'start')).starts_in).toBeNull()
    expect((await turn(code, HOST, 'start')).starts_in).toBe(4000)
    await wait(1000)
    expect((await turn(code, HOST, 'start')).starts_in).toBe(3000)
  })

  it('a link works for a day, and then the match is erased', async () => {
    const { code } = await create()
    await wait(24 * 60 * 60 * 1000 + 1)
    expect(await join(code)).toEqual({ status: 'none' })
    await create()
    expect(await db.query('select code from anatomy_matches')).toHaveLength(1)
  })

  it('one address makes at most 100 in 10 minutes, enough for a hospital or a class', async () => {
    for (let i = 0; i < 100; i++) expect((await create()).status).toBe('ok')
    expect((await create()).status).toBe('full')
    expect((await create('battle', { address: 'elsewhere' })).status).toBe('ok')
    await wait(10 * 60 * 1000)
    expect((await create()).status).toBe('ok')
  })

  it('can be turned off, and a match that is on goes on', async () => {
    const [on, waiting] = [await create(), await create()]
    await join(on.code)
    await db.query('update anatomy_library set friends_on = false')
    expect(await create()).toEqual({ status: 'off' })
    expect(await join(waiting.code)).toEqual({ status: 'off' })
    expect(await join(on.code)).toMatchObject({ status: 'ok', me: 2 })
    expect(await turn(on.code, HOST, 'start')).toMatchObject({ status: 'ok', starts_in: 4000 })
    await db.query('update anatomy_library set friends_on = true')
    expect((await create()).status).toBe('ok')
  })

  it('needs the key of the site, and settings that exist', async () => {
    await expect(create('battle', { site: key('x') })).rejects.toThrow('Only the site')
    await expect(db.call('match_join', null, 'ABCDEF', FRIEND)).rejects.toThrow('Only the site')
    await expect(db.call('match_turn', key('x'), 'ABCDEF', FRIEND, null, null, null, null, null)).rejects.toThrow('Only the site')
    await expect(create('battle', { seconds: 60 })).rejects.toThrow('check')
    await expect(create('battle', { count: 7 })).rejects.toThrow('check')
    await expect(create('chess')).rejects.toThrow('check')
  })
})

describe('who was first in a Battle', () => {
  it('the faster player gets the point, also when their answer arrives second', async () => {
    const match = await begin()
    await wait(2100)
    await match.claim(HOST, 1, 2000) // fast connection
    await wait(200)
    await match.claim(FRIEND, 1, 1850) // pressed Enter earlier, 450 ms on the way
    await wait(133)
    expect((await match.look()).winners).toEqual([2])
  })

  it('the slower player doesn’t, whoever arrives first', async () => {
    const match = await begin()
    await wait(2100)
    await match.claim(FRIEND, 1, 2050)
    await wait(100)
    await match.claim(HOST, 1, 2100)
    await wait(300)
    expect((await match.look()).winners).toEqual([2])
  })

  it('the point is given a third of a second after the first answer, and then it stays', async () => {
    const match = await begin()
    await wait(2000)
    expect((await match.claim(HOST, 1, 1950)).winners).toEqual([])
    await wait(332)
    expect((await match.look()).winners).toEqual([])
    await wait(1)
    expect((await match.look())).toMatchObject({ winners: [1], starts_in: 2000 })
    await match.claim(FRIEND, 1, 1000)
    await wait(100)
    expect((await match.look()).winners).toEqual([1])
  })

  it('a slow connection explains at most half a second', async () => {
    const match = await begin()
    await wait(2700)
    await match.claim(HOST, 1, 2400)
    await wait(300)
    await match.claim(FRIEND, 1, 600) // says 0.6 s, counts as 2.5 s
    await wait(333)
    expect((await match.look()).winners).toEqual([1])
  })

  it('impossible times get nothing', async () => {
    const match = await begin()
    await wait(1000)
    for (const ms of [0, 499, 1300, -5]) await match.claim(FRIEND, 1, ms)
    for (const round of [0, 2, 5]) await match.claim(FRIEND, round, 900)
    await db.call('match_turn', SITE, match.code, FRIEND, 'claim', 1, 900, 'mark-3', null)
    await wait(400)
    expect((await match.look()).winners).toEqual([])
  })

  it('nobody can answer before the picture is there', async () => {
    const { code } = await create()
    await join(code)
    await turn(code, FRIEND, 'claim', 1, 600)
    await turn(code, HOST, 'start')
    await wait(3000)
    await turn(code, FRIEND, 'claim', 1, 600)
    await wait(1000)
    expect((await turn(code, HOST)).winners).toEqual([])
  })

  it.each([0, 1, 2, 3, 4, 5])('50 structures on uneven connections: the first Enter always wins (%i)', async (seed) => {
    let state = seed * 7919 + 1
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647
    for (let i = 0; i < 10; i++) {
      const match = await begin()
      const expected: number[] = []
      for (let round = 1; round <= 5; round++) {
        const start = now
        const [host, friend] = [600 + Math.floor(random() * 3000), 600 + Math.floor(random() * 3000)]
        // Each message takes up to 480 ms, but the second one no more than a third of a second longer than the first
        const delays = [20 + random() * 300, 20 + random() * 300].map(Math.floor)
        const sent = [{ who: HOST, ms: host, at: host + delays[0] }, { who: FRIEND, ms: friend, at: friend + delays[1] }].sort((a, b) => a.at - b.at)
        for (const { who, ms, at: arrives } of sent) {
          await at(start + arrives)
          await match.claim(who, round, ms)
        }
        expected.push(host === friend ? expect.any(Number) : host < friend ? 1 : 2)
        await at(start + sent[0].at + 333)
        await at(start + Math.max(sent[0].at + 333, sent[1].at))
        const { winners, starts_in } = await match.look()
        expect(winners).toEqual(expected)
        await wait(Math.max(starts_in!, 0))
      }
      expect((await match.look()).is_over).toBe(true)
    }
  })
})

describe('time', () => {
  it('runs out for a structure that nobody names, and the match goes on by itself', async () => {
    const match = await begin()
    await wait(5699)
    expect((await match.look()).winners).toEqual([])
    await wait(1)
    expect(await match.look()).toMatchObject({ winners: [0], starts_in: 2000 })
    // Both phones slept: the rest of the match is over too
    await wait(60_000)
    expect(await match.look()).toMatchObject({ winners: [0, 0, 0, 0, 0], is_over: true })
  })

  it('takes an answer from the last moment that was still on its way, and none from after it', async () => {
    const match = await begin()
    await wait(5400)
    await match.claim(HOST, 1, 5001)
    await match.claim(FRIEND, 1, 4990)
    await wait(333)
    expect((await match.look()).winners).toEqual([2])
  })

  it('is 3 seconds longer when someone is still typing, for both and for this structure only', async () => {
    const match = await begin()
    await wait(4900)
    expect((await turn(match.code, FRIEND, 'typing', 1)).is_longer).toBe(true)
    await wait(2500)
    await match.claim(HOST, 1, 7300)
    await wait(333)
    expect(await match.look()).toMatchObject({ winners: [1], is_longer: false })
    await wait(2000 + 5700)
    expect((await match.look()).winners).toEqual([1, 0])
  })

  it('a friend who is gone for 15 seconds has left, and can come back with the score', async () => {
    const match = await begin()
    await wait(1000)
    await match.claim(FRIEND, 1, 900)
    await wait(15_001)
    expect(await match.look()).toMatchObject({ friend_left: true, winners: [2, 0] })
    expect(await turn(match.code, FRIEND)).toMatchObject({ me: 2, winners: [2, 0], friend_left: false })
    expect((await match.look()).friend_left).toBe(false)
  })
})

describe('Blitz', () => {
  it('counts for each player, and is over when both are done', async () => {
    const { code } = await begin('blitz')
    await wait(30_000)
    await turn(code, HOST, 'score', null, null, 12)
    expect((await turn(code, FRIEND, 'score', null, null, 9)).scores).toEqual([12, 9])
    // A message that was late
    expect((await turn(code, HOST, 'score', null, null, 5)).scores).toEqual([12, 9])
    await wait(30_500)
    expect(await turn(code, HOST, 'done', null, null, 20)).toMatchObject({ scores: [20, 9], is_over: false })
    expect(await turn(code, FRIEND, 'done', null, null, 21)).toMatchObject({ scores: [20, 21], is_over: true })
    expect((await turn(code, HOST, 'done', null, null, 60)).scores).toEqual([20, 21])
  })

  it('ends without the friend, and takes no score that nobody could reach', async () => {
    const { code } = await begin('blitz')
    await wait(3000)
    expect((await turn(code, HOST, 'score', null, null, 70)).scores).toEqual([10, 0])
    await wait(67_001)
    expect(await turn(code, HOST)).toMatchObject({ is_over: true, friend_left: true })
  })
})

describe('Play again', () => {
  it('whoever is second joins the match of the first', async () => {
    const { code, look } = await begin()
    expect(await look()).toMatchObject({ next: null, filters: 'all.any.1' })
    const next = await create('battle', { player: FRIEND, after: code })
    expect(next).toMatchObject({ me: 1, players: 1 })
    expect((await look()).next).toBe(next.code)
    expect(await create('battle', { after: code })).toMatchObject({ code: next.code, me: 2, players: 2 })
    expect(await create('battle', { after: code })).toMatchObject({ code: next.code, me: 2 })
  })

  it('a stranger can’t get in this way', async () => {
    const { code, look } = await begin()
    expect((await create('battle', { player: key('third'), after: code })).me).toBe(1)
    expect((await look()).next).toBeNull()
  })
})
