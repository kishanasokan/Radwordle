/** The routes under /api/sync, from a browser's request down to a real Postgres (FEATURED_PLAN.md §9.5 and §9.9). */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDayNumber } from '@/lib/gameLogic'
import { combineProgress } from '@/lib/sync/combine'
import { toFacts, type SavedProgress, type SentAnswer } from '@/lib/sync/saved'
import { makeAccountId } from '../../../e2e/fixtures/fakeGoogle.mjs'
import { Browser, makeGame, makeStart } from '../../fixtures/sync/browser'
import { openDatabase, type TestDatabase } from '../../fixtures/sync/database'
import { PEPPER, turnSyncOn } from '../../fixtures/sync/google'

const { database } = vi.hoisted(() => ({ database: { rpc: null as null | ((name: string, args: Record<string, unknown>) => unknown) } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc!(name, args) } }))

const today = getDayNumber()
let db: TestDatabase
let google: ReturnType<typeof turnSyncOn>['google']
let logged: string[]
beforeAll(async () => { db = await openDatabase() })
beforeEach(() => {
  database.rpc = db.rpc
  ;({ google } = turnSyncOn())
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...parts) => { logged.push(parts.join(' ')) })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

let made = 0
/** A browser in which the player has just signed in with Google. Without an account it is a new one. */
async function open(account = `player-${++made}@example.com`) {
  const browser = new Browser()
  expect(await browser.signIn(google, account)).toBe('/sync?google=done')
  return browser
}
const bring = (start = makeStart(`device-${made}`), games = [makeGame(1)]) => ({ clock: Date.now(), start, games })

async function create(start = makeStart(`device-${made + 1}`, { played: 10, streak: 4 }), games = [makeGame(1)]) {
  const browser = await open()
  const account = `player-${made}@example.com`
  const { status, body } = await browser.call<SentAnswer>('POST', 'profile', bring(start, games))
  expect(status).toBe(201)
  return { browser, account, body }
}
async function connect(account: string, games = [makeGame(2)], start = makeStart(`other-${++made}`, { played: 3 })) {
  const browser = await open(account)
  return { browser, ...(await browser.call<SentAnswer>('POST', 'connection', bring(start, games))) }
}
const daysOf = ({ games }: SavedProgress) => games.map((game) => (game.mode === 'featured' ? -game.caseNumber : game.day))

describe('saving progress', () => {
  it('gives back everything that was saved', async () => {
    const start = makeStart('phone', { played: 10, won: 8, streak: 4, best: 6, lastPlayedDay: 340 })
    start.guessTime = { seconds: 812.5, guesses: 21 }
    const aCase = makeGame(0, false, { mode: 'featured', caseNumber: 2, releaseDay: 349, startedDay: 351, guessCount: 6, day: undefined } as never)
    const daily = makeGame(340, true, { finishedAt: Date.now() - 60_000 })
    const { browser, body } = await create(start, [daily, aCase])
    expect(body).toMatchObject({ accounts: [{ id: expect.any(String), hint: 'p•••@example.com' }], deletedAt: null, more: false, refused: [], devices: [{ name: 'iPhone, Safari', isThis: true }] })
    expect(body.startingPoints).toEqual([{ ...start, id: expect.any(String), connectedAt: expect.any(Number) }])
    const saved = { playerHash: 'phone', beforeStart: true, finishedAt: expect.any(Number) }
    expect(body.games).toEqual([{ ...daily, ...saved }, { ...aCase, ...saved }])
    expect(Math.abs(body.games[0].finishedAt! - daily.finishedAt!)).toBeLessThan(1000)

    const fetched = await browser.fetchAll()
    expect(fetched).toMatchObject({ games: body.games, startingPoints: body.startingPoints })
  })

  it('is what a second device gets, and both see each other’s games from then on', async () => {
    const { browser: phone, account, body } = await create()
    const { browser: laptop, body: joined } = await connect(account)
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
    const browser = await open()
    const clock = Date.now() + YEAR
    const { body } = await browser.call<SentAnswer>('POST', 'profile', { start: makeStart('future'), clock, games: [makeGame(1, true, { finishedAt: clock - 5000 })] })
    expect(Date.now() - body.games[0].finishedAt!).toBeGreaterThanOrEqual(5000)
    expect(Date.now() - body.games[0].finishedAt!).toBeLessThan(7000)
    expect(body.startingPoints[0].connectedAt).toBeLessThanOrEqual(Date.now())
  })
})

describe('the cookies', () => {
  it('keep the key out of reach of scripts, last a year and are renewed on use', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const browser = await open()
    const response = await browser.request('POST', 'profile', bring())
    const attributes = (from: Response) => from.headers.getSetCookie().map((cookie) => cookie.split('; ').filter((part) => !/^(radiordle_sync|Expires)=/.test(part)).sort())
    const synced = [
      ['HttpOnly', 'Max-Age=31536000', 'Path=/api/sync', 'SameSite=lax', 'Secure'],
      // Scripts can read this one, and it is the same for everyone
      ['Max-Age=31536000', 'Path=/', 'SameSite=lax', 'Secure', 'radiordle_connected=1'],
    ]
    // The sign-in with Google is over
    expect(attributes(response)).toEqual([...synced, expect.arrayContaining(['Max-Age=0', 'radiordle_google='])])
    browser.receive(response)
    expect(browser.cookie).toMatch(/^[\w-]{43}$/)
    expect(JSON.stringify(await response.json())).not.toContain(browser.cookie)
    expect(attributes(await browser.request('GET', 'progress'))).toEqual(synced)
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

    vi.stubEnv('SYNC_PEPPER', PEPPER)
    database.rpc = db.rpc
    expect((await browser.call('GET', 'progress')).status).toBe(200)
    browser.cookie = 'not-a-token'
    expect((await browser.call('GET', 'progress')).status).toBe(401)
    expect([browser.cookie, browser.readableCookie]).toEqual([null, ''])
  })
})

describe('disconnecting', () => {
  it('forgets this device and keeps what is saved', async () => {
    const { browser, account } = await create()
    expect(await browser.call('DELETE', 'connection', {})).toEqual({ status: 200, body: { ok: true } })
    expect([browser.cookie, browser.readableCookie]).toEqual([null, ''])
    expect((await browser.call('GET', 'progress')).status).toBe(401)
    expect(daysOf((await connect(account)).body)).toEqual([1, 2])
  })

  it('works for another device of the same player only', async () => {
    const { browser, account } = await create()
    const { browser: laptop, body } = await connect(account)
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
  it('disconnects every device, and the account offers to bring it back', async () => {
    const { browser, account } = await create()
    const { browser: laptop } = await connect(account)
    expect((await browser.call('DELETE', 'profile', {})).status).toBe(200)
    expect([browser.cookie, (await laptop.call('GET', 'progress')).status]).toEqual([null, 401])

    const again = await open(account)
    const checked = await again.call<{ saved: SavedProgress }>('POST', 'google/check', {})
    expect(Date.now() - checked.body.saved.deletedAt!).toBeLessThan(5000)
    expect((await connect(account)).status).toBe(409)
    const { status, body } = await again.call<SentAnswer>('POST', 'connection', { restore: true, ...bring() })
    expect([status, body.deletedAt, daysOf(body).slice(0, 2)]).toEqual([200, null, [1, 2]])
  })
})

describe('the download', () => {
  it('has everything but keys and player IDs', async () => {
    const { browser, account } = await create(makeStart('secret-hash', { played: 10, streak: 4 }))
    await connect(account, [makeGame(2)], makeStart('other-hash'))
    const response = await browser.request('GET', 'download')
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="radiordle-progress.json"')
    expect(response.headers.get('cache-control')).toBe('no-store')
    const text = await response.text()
    expect(JSON.parse(text)).toMatchObject({
      accounts: ['p•••@example.com'],
      stats: { daily: { gamesPlayed: 11, currentStreak: 4 } },
      startingPoints: [{ device: 1 }, { device: 2 }],
      games: [{ device: 1, day: 1 }, { device: 2, day: 2 }],
    })
    for (const secret of ['secret-hash', 'other-hash', account, makeAccountId(account), browser.cookie!]) expect(text).not.toContain(secret)
  })

  it('has every page', async () => {
    const all = ['daily', 'archive', 'unknown'].flatMap((mode) => Array.from({ length: 340 }, (_, day) => makeGame(day, true, { mode } as never)))
    const { browser, account } = await create(makeStart('page-1'), all)
    for (const hash of ['page-2', 'page-3']) await connect(account, all, makeStart(hash))
    expect((await browser.fetchAll()).more).toBe(true)
    expect((await (await browser.request('GET', 'download')).json()).games).toHaveLength(3 * 1020)
  })
})

describe('who may ask', () => {
  const CHANGES: [string, string][] = [['POST', 'profile'], ['DELETE', 'profile'], ['POST', 'connection'], ['DELETE', 'connection'], ['POST', 'progress'], ['DELETE', 'accounts/00000000-0000-0000-0000-000000000000'], ['DELETE', 'devices/00000000-0000-0000-0000-000000000000']]
  const READS: [string, string][] = [['GET', 'progress'], ['GET', 'download']]

  it.each(CHANGES)('%s %s refuses other sites, and anything but JSON', async (method, name) => {
    const { browser } = await create()
    const calls = vi.fn(db.rpc)
    database.rpc = calls
    const body = { after: 0, guessTime: { seconds: 0, guesses: 0 }, ...bring() }
    const ask = async (headers: Record<string, string | undefined>, sent: object | null = body) => (await browser.request(method, name, sent ?? undefined, headers)).status
    for (const origin of ['https://evil.example', 'https://radiordle.org.evil.example', 'http://radiordle.org:8080', 'null', '', undefined]) expect(await ask({ origin })).toBe(403)
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', undefined]) expect(await ask({ 'content-type': type })).toBe(415)
    for (const sent of [[], null]) expect(await ask({}, sent)).toBe(400)
    expect(calls).not.toHaveBeenCalled()
  })

  it.each([...CHANGES, ...READS])('%s %s needs a connected device, or a sign-in', async (method, name) => {
    const { status } = await new Browser().call(method, name, method === 'GET' ? undefined : bring())
    expect(status).toBe(['connection', 'profile'].includes(name) && method === 'POST' ? 410 : 401)
  })

  it.each([...CHANGES, ...READS])('%s %s is off until sync is turned on, and is never stored by a cache', async (method, name) => {
    const { browser } = await create()
    const body = method === 'GET' ? undefined : bring()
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
    const { browser, account } = await create()
    await connect(account)
    const failing = 'new row violates a check'
    database.rpc = async (_, args) => ({ data: null, error: { code: '23514', message: failing, details: JSON.stringify(args) } })
    await browser.signIn(google, account)
    for (const [method, name] of [['POST', 'google/check'], ['POST', 'connection'], ['POST', 'google/add'], ['GET', 'progress']]) {
      const response = await browser.request(method, name, method === 'GET' ? undefined : bring())
      expect([response.status, await response.json()]).toEqual([502, { error: 'Something went wrong. Try again later.' }])
    }
    expect(logged).toHaveLength(4)
    expect(logged[0]).toBe(`Sync failed: sync_look failed: 23514 ${failing}`)

    // What the database gets isn't the account or the token either
    for (const text of [...logged, ...sent]) for (const secret of [account, makeAccountId(account), browser.cookie!]) expect(text).not.toContain(secret)
  })
})
