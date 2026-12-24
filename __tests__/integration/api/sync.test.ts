/** The routes under /api/sync, from a browser's request down to a real Postgres (FEATURED_PLAN.md §9.5 and §9.9). */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDayNumber } from '@/lib/gameLogic'
import { combineProgress } from '@/lib/sync/combine'
import { toFacts, type SavedProgress, type SentAnswer } from '@/lib/sync/saved'
import { Browser, makeGame, makeStart } from '../../fixtures/sync/browser'
import { openDatabase, type TestDatabase } from '../../fixtures/sync/database'

const { database } = vi.hoisted(() => ({ database: { rpc: null as null | ((name: string, args: Record<string, unknown>) => unknown) } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc!(name, args) } }))

const today = getDayNumber()
let db: TestDatabase
let logged: string[]
beforeAll(async () => { db = await openDatabase() })
beforeEach(() => {
  database.rpc = db.rpc
  vi.stubEnv('SYNC_PEPPER', 'an invented pepper for the tests only')
  vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...parts) => { logged.push(parts.join(' ')) })
})
afterEach(() => vi.unstubAllEnvs())

let made = 0
/** A browser at its own address, so that the attempt limits of the tests don't add up. */
function open() {
  const browser = new Browser()
  browser.address = `10.1.${++made >> 8}.${made & 255}`
  return browser
}
const bring = (start = makeStart(`device-${made}`), games = [makeGame(1)]) => ({ clock: Date.now(), start, games })
type Made = SentAnswer & { code: string }

async function create(start = makeStart(`device-${made + 1}`, { played: 10, streak: 4 }), games = [makeGame(1)]) {
  const browser = open()
  const { status, body } = await browser.call<Made>('POST', 'profile', { codeName: 'kishan', ...bring(start, games) })
  expect(status).toBe(201)
  return { browser, code: body.code, body }
}
async function connect(code: string, games = [makeGame(2)], start = makeStart(`device-${made + 1}`, { played: 3 })) {
  const browser = open()
  return { browser, ...(await browser.call<SentAnswer>('POST', 'connection', { code, ...bring(start, games) })) }
}
const daysOf = ({ games }: SavedProgress) => games.map((game) => (game.mode === 'featured' ? -game.caseNumber : game.day))

describe('saving progress under a code', () => {
  it('gives the code once, and everything that was saved', async () => {
    const start = makeStart('phone', { played: 10, won: 8, streak: 4, best: 6, lastPlayedDay: 340 })
    start.guessTime = { seconds: 812.5, guesses: 21 }
    const aCase = makeGame(0, false, { mode: 'featured', caseNumber: 2, releaseDay: 349, startedDay: 351, guessCount: 6, day: undefined } as never)
    const daily = makeGame(340, true, { finishedAt: Date.now() - 60_000 })
    const { browser, body } = await create(start, [daily, aCase])
    expect(body.code).toMatch(/^KISHAN(-[0-9A-Z]{4}){3}$/)
    expect(body).toMatchObject({ codeName: 'KISHAN', googleHint: null, deletedAt: null, more: false, refused: [], devices: [{ name: 'iPhone, Safari', isThis: true }] })
    expect(body.startingPoints).toEqual([{ ...start, id: expect.any(String), connectedAt: expect.any(Number) }])
    const saved = { playerHash: 'phone', beforeStart: true, finishedAt: expect.any(Number) }
    expect(body.games).toEqual([{ ...daily, ...saved }, { ...aCase, ...saved }])
    expect(Math.abs(body.games[0].finishedAt! - daily.finishedAt!)).toBeLessThan(1000)

    const fetched = await browser.fetchAll()
    expect(fetched).toMatchObject({ games: body.games, startingPoints: body.startingPoints })
    expect(JSON.stringify(fetched)).not.toContain(body.code.slice(-9))
  })

  it('is what a second device gets, and both see each other’s games from then on', async () => {
    const { browser: phone, code, body } = await create()
    const { browser: laptop, body: joined } = await connect(code.toLowerCase().replaceAll('-', ' '))
    expect(daysOf(joined)).toEqual([1, 2])

    const news = await phone.call<SavedProgress>('GET', `progress?after=${body.rev}`)
    expect([daysOf(news.body), news.body.startingPoints.length]).toEqual([[2], 1])
    const sent = await laptop.call<SentAnswer>('POST', 'progress', { clock: Date.now(), after: joined.rev, guessTime: { seconds: 9, guesses: 1 }, games: [makeGame(today), makeGame(today + 1)] })
    expect(sent.body).toMatchObject({ refused: [1], games: [{ mode: 'daily', day: today, beforeStart: false }] })
    expect(daysOf((await phone.call<SavedProgress>('GET', `progress?after=${news.body.rev}`)).body)).toEqual([today])

    const { daily } = combineProgress(toFacts(await phone.fetchAll()))
    expect([daily.gamesPlayed, daily.currentStreak]).toEqual([14, 5])
  })

  it('leaves out a broken record, and still connects', async () => {
    const { body } = await create(makeStart('broken'), [makeGame(1), { ...makeGame(2), guesses: 'A' } as never, makeGame(3)])
    expect([daysOf(body), body.refused]).toEqual([[1, 3], [1]])
  })

  it('puts right the clock of the device', async () => {
    const YEAR = 365 * 24 * 60 * 60 * 1000
    const browser = open()
    const clock = Date.now() + YEAR
    const { body } = await browser.call<Made>('POST', 'profile', { codeName: 'abc', start: makeStart('future'), clock, games: [makeGame(1, true, { finishedAt: clock - 5000 })] })
    expect(Date.now() - body.games[0].finishedAt!).toBeGreaterThanOrEqual(5000)
    expect(Date.now() - body.games[0].finishedAt!).toBeLessThan(7000)
    expect(body.startingPoints[0].connectedAt).toBeLessThanOrEqual(Date.now())
  })
})

describe('the cookies', () => {
  it('keep the key out of reach of scripts, last a year and are renewed on use', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const browser = open()
    const response = await browser.request('POST', 'profile', { codeName: 'abc', ...bring() })
    const attributes = (from: Response) => from.headers.getSetCookie().map((cookie) => cookie.split('; ').filter((part) => !/^(radiordle_sync|Expires)=/.test(part)).sort())
    expect(attributes(response)).toEqual([
      ['HttpOnly', 'Max-Age=31536000', 'Path=/api/sync', 'SameSite=lax', 'Secure'],
      // Scripts can read this one, and it is the same for everyone
      ['Max-Age=31536000', 'Path=/', 'SameSite=lax', 'Secure', 'radiordle_connected=1'],
    ])
    browser.receive(response)
    expect(browser.cookie).toMatch(/^[\w-]{43}$/)
    expect(JSON.stringify(await response.json())).not.toContain(browser.cookie)
    expect(attributes(await browser.request('GET', 'progress'))).toEqual(attributes(response))
  })

  it('are removed when the device is no longer connected, and never because the server is down', async () => {
    const { browser } = await create()
    const { cookie } = browser
    database.rpc = async () => ({ data: null, error: { code: '57P01', message: 'terminating connection' } })
    expect((await browser.call('GET', 'progress')).status).toBe(502)
    database.rpc = () => Promise.reject(new TypeError('fetch failed'))
    expect((await browser.call('GET', 'progress')).status).toBe(502)
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', '')
    expect((await browser.call('GET', 'progress')).status).toBe(503)
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
    vi.stubEnv('SYNC_PEPPER', '')
    expect((await browser.call('GET', 'progress')).status).toBe(502)
    expect([browser.cookie, browser.readableCookie]).toEqual([cookie, 'radiordle_connected=1'])

    vi.stubEnv('SYNC_PEPPER', 'an invented pepper for the tests only')
    database.rpc = db.rpc
    expect((await browser.call('GET', 'progress')).status).toBe(200)
    browser.cookie = 'not-a-token'
    expect((await browser.call('GET', 'progress')).status).toBe(401)
    expect([browser.cookie, browser.readableCookie]).toEqual([null, ''])
  })
})

describe('the code', () => {
  it('fails with one message, whatever is wrong with it', async () => {
    const { code, browser: owner } = await create()
    const { code: replaced, browser } = await create()
    await browser.call('POST', 'code', { codeName: 'abc', makeNew: true })
    const wrong = [code.slice(0, -1), `${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`, replaced, 'KISHAN', '', null, 7, { a: 1 }]
    for (const route of ['check', 'connection']) {
      const answers = await Promise.all(wrong.map((typed) => open().call('POST', route, { code: typed, ...bring() })))
      for (const answer of answers) expect(answer).toEqual({ status: 404, body: { error: 'That code didn’t work. Check it and try again.' } })
    }
    expect(daysOf(await owner.fetchAll())).toEqual([1])
  })

  it('can be tried 10 times in 15 minutes from one address, for both routes together', async () => {
    const { code } = await create()
    const visitor = open()
    for (let i = 0; i < 10; i++) expect((await visitor.call('POST', i % 2 ? 'check' : 'connection', { code: 'nothing', ...bring() })).status).toBe(404)
    const response = await visitor.request('POST', 'check', { code })
    expect([response.status, Number(response.headers.get('retry-after')) > 800]).toEqual([429, true])
    expect((await open().call('POST', 'check', { code })).status).toBe(200)
  })

  it('shows what is saved without connecting anything', async () => {
    const { browser, code } = await create()
    const visitor = open()
    const { status, body } = await visitor.call<SavedProgress>('POST', 'check', { code })
    expect([status, daysOf(body), visitor.cookie]).toEqual([200, [1], null])
    expect((await browser.fetchAll()).devices).toHaveLength(1)
  })

  it('gets another name, or is made new and then replaces the old one', async () => {
    const { browser, code } = await create()
    expect((await browser.call('POST', 'code', { codeName: 'dr-k' })).body).toEqual({ codeName: 'DR-K' })
    expect((await connect(code)).status).toBe(200)
    const { body } = await browser.call<{ code: string }>('POST', 'code', { codeName: 'dr-k', makeNew: true })
    expect(body.code).toMatch(/^DR-K(-[0-9A-Z]{4}){3}$/)
    expect([(await connect(code)).status, (await connect(body.code)).status]).toEqual([404, 200])
    expect((await browser.call('POST', 'code', { codeName: 'a' })).status).toBe(400)
  })
})

describe('disconnecting', () => {
  it('forgets this device and keeps what is saved', async () => {
    const { browser, code } = await create()
    expect(await browser.call('DELETE', 'connection', {})).toEqual({ status: 200, body: { ok: true } })
    expect([browser.cookie, browser.readableCookie]).toEqual([null, ''])
    expect((await browser.call('GET', 'progress')).status).toBe(401)
    expect(daysOf((await connect(code)).body)).toEqual([1, 2])
  })

  it('works for another device of the same player only', async () => {
    const { browser, code } = await create()
    const { browser: laptop, body } = await connect(code)
    const id = body.devices.find(({ isThis }) => isThis)!.id
    const stranger = await create()
    expect((await stranger.browser.call('DELETE', `devices/${id}`, {})).status).toBe(200)
    expect((await laptop.call('GET', 'progress')).status).toBe(200)
    expect((await browser.call('DELETE', `devices/${id}`, {})).status).toBe(200)
    expect((await laptop.call('GET', 'progress')).status).toBe(401)
    expect((await browser.call('DELETE', 'devices/1', {})).status).toBe(400)
  })
})

describe('deleting', () => {
  it('disconnects every device, and the code offers to bring it back', async () => {
    const { browser, code } = await create()
    const { browser: laptop } = await connect(code)
    expect((await browser.call('DELETE', 'profile', {})).status).toBe(200)
    expect([browser.cookie, (await laptop.call('GET', 'progress')).status]).toEqual([null, 401])

    const checked = await laptop.call<SavedProgress>('POST', 'check', { code })
    expect(Date.now() - checked.body.deletedAt!).toBeLessThan(5000)
    expect((await connect(code)).status).toBe(409)
    const { status, body } = await laptop.call<SentAnswer>('POST', 'connection', { code, restore: true, ...bring() })
    expect([status, body.deletedAt, daysOf(body).slice(0, 2)]).toEqual([200, null, [1, 2]])
  })
})

describe('the download', () => {
  it('has everything but keys and player IDs', async () => {
    const { browser, code } = await create(makeStart('secret-hash', { played: 10, streak: 4 }))
    await connect(code, [makeGame(2)], makeStart('other-hash'))
    const response = await browser.request('GET', 'download')
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="radiordle-progress.json"')
    expect(response.headers.get('cache-control')).toBe('no-store')
    const text = await response.text()
    expect(JSON.parse(text)).toMatchObject({
      codeName: 'KISHAN',
      stats: { daily: { gamesPlayed: 11, currentStreak: 4 } },
      startingPoints: [{ device: 1 }, { device: 2 }],
      games: [{ device: 1, day: 1 }, { device: 2, day: 2 }],
    })
    for (const secret of ['secret-hash', 'other-hash', code.slice(-14), browser.cookie!]) expect(text).not.toContain(secret)
  })

  it('has every page', async () => {
    const all = ['daily', 'archive', 'unknown'].flatMap((mode) => Array.from({ length: 340 }, (_, day) => makeGame(day, true, { mode } as never)))
    const { browser, code } = await create(makeStart('page-1'), all)
    for (const hash of ['page-2', 'page-3']) await connect(code, all, makeStart(hash))
    expect((await browser.fetchAll()).more).toBe(true)
    expect((await (await browser.request('GET', 'download')).json()).games).toHaveLength(3 * 1020)
  })
})

describe('who may ask', () => {
  const CHANGES: [string, string][] = [['POST', 'profile'], ['DELETE', 'profile'], ['POST', 'connection'], ['DELETE', 'connection'], ['POST', 'check'], ['POST', 'progress'], ['POST', 'code'], ['DELETE', 'devices/00000000-0000-0000-0000-000000000000']]
  const READS: [string, string][] = [['GET', 'progress'], ['GET', 'download']]

  it.each(CHANGES)('%s %s refuses other sites, and anything but JSON', async (method, name) => {
    const { browser, code } = await create()
    const calls = vi.fn(db.rpc)
    database.rpc = calls
    const body = { code, codeName: 'abc', after: 0, guessTime: { seconds: 0, guesses: 0 }, ...bring() }
    const ask = async (headers: Record<string, string | undefined>, sent: object | null = body) => (await browser.request(method, name, sent ?? undefined, headers)).status
    for (const origin of ['https://evil.example', 'https://radiordle.org.evil.example', 'http://radiordle.org:8080', 'null', '', undefined]) expect(await ask({ origin })).toBe(403)
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', undefined]) expect(await ask({ 'content-type': type })).toBe(415)
    for (const sent of [[], null]) expect(await ask({}, sent)).toBe(400)
    expect(calls).not.toHaveBeenCalled()
  })

  it.each([...CHANGES, ...READS])('%s %s needs a connected device, or a code', async (method, name) => {
    if (name === 'profile' && method === 'POST') return
    const { status } = await open().call(method, name, method === 'GET' ? undefined : { code: '', codeName: 'abc', ...bring() })
    expect(status).toBe(['connection', 'check'].includes(name) && method === 'POST' ? 404 : 401)
  })

  it.each([...CHANGES, ...READS])('%s %s is off until sync is turned on, and is never stored by a cache', async (method, name) => {
    const { browser } = await create()
    const body = method === 'GET' ? undefined : { code: '', codeName: 'abc', ...bring() }
    expect((await browser.request(method, name, body)).headers.get('cache-control')).toBe('no-store')
    const calls = vi.fn()
    database.rpc = calls
    for (const value of ['', 'false', '0', undefined]) {
      vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', value)
      const response = await browser.request(method, name, body)
      expect([response.status, response.headers.get('cache-control')]).toEqual([503, 'no-store'])
    }
    expect(calls).not.toHaveBeenCalled()
  })

  it('refuses a body that is too large, and wrong numbers', async () => {
    const { browser } = await create()
    expect((await browser.call('POST', 'progress', { x: 'x'.repeat(4_000_000) })).status).toBe(413)
    const send = async (rest: object) => (await browser.call('POST', 'progress', { clock: Date.now(), games: [], after: 0, guessTime: { seconds: 0, guesses: 0 }, ...rest })).status
    expect(await send({})).toBe(200)
    for (const wrong of [{ clock: 'now' }, { games: {} }, { after: -1 }, { after: 'x' }, { guessTime: null }]) expect(await send(wrong)).toBe(400)
    expect((await browser.call('GET', 'progress?after=x')).status).toBe(400)
  })
})

describe('secrets', () => {
  it('never reach a log or the address of a request, also when the database refuses', async () => {
    const sent: string[] = []
    database.rpc = (name, args) => { sent.push(JSON.stringify(args)); return db.rpc(name, args) }
    const { browser, code } = await create()
    await connect(code)
    const failing = 'new row violates a check'
    database.rpc = async (_, args) => ({ data: null, error: { code: '23514', message: failing, details: JSON.stringify(args) } })
    for (const [method, name] of [['POST', 'check'], ['POST', 'connection'], ['POST', 'code'], ['GET', 'progress']]) {
      const response = await browser.request(method, name, method === 'GET' ? undefined : { code, codeName: 'abc', makeNew: true, ...bring() })
      expect([response.status, await response.json()]).toEqual([502, { error: 'Something went wrong. Try again later.' }])
    }
    expect(logged).toHaveLength(4)
    expect(logged[0]).toBe(`Sync failed: sync_look failed: 23514 ${failing}`)

    const secret = code.slice(-14)
    // What the database gets isn't the code either
    for (const text of [...logged, ...sent]) for (const each of [secret, secret.replaceAll('-', ''), browser.cookie!]) expect(text).not.toContain(each)
  })
})
