/** Google sign-in, from a browser's request down to a real Postgres, with a stand-in for Google (FEATURED_PLAN.md S05, §9.5). */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { combineProgress } from '@/lib/sync/combine'
import { toFacts, type SavedProgress, type SentAnswer } from '@/lib/sync/saved'
import { FakeGoogle, GOOGLE_SETUP, makeAccountId } from '../../../e2e/fixtures/fakeGoogle.mjs'
import { Browser, makeGame, makeStart, SITE } from '../../fixtures/sync/browser'
import { openDatabase, type TestDatabase } from '../../fixtures/sync/database'

const { database } = vi.hoisted(() => ({ database: { rpc: null as null | ((name: string, args: Record<string, unknown>) => unknown) } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc!(name, args) } }))

const TOKEN_ADDRESS = 'https://oauth2.googleapis.com/token'
const ALEX = 'alex@example.com'
const SAM = 'sam@example.com'

let db: TestDatabase
let google: FakeGoogle
let logged: string[]
/** What the site's server sends to Google. */
const askGoogle = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
beforeAll(async () => { db = await openDatabase() })
beforeEach(async () => {
  // Every test uses the same two accounts. The tables refuse to be emptied, unless their triggers are off
  await db.query(`do $$ begin set local session_replication_role = replica; truncate sync_profiles cascade; end $$`)
  database.rpc = db.rpc
  google = new FakeGoogle()
  for (const [name, value] of Object.entries({ ...GOOGLE_SETUP, SYNC_PEPPER: 'an invented pepper for the tests only', NEXT_PUBLIC_SYNC_ENABLED: 'true' })) vi.stubEnv(name, value)
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...parts) => { logged.push(parts.join(' ')) })
  askGoogle.mockReset().mockImplementation(async (url, init) => {
    expect([url, init.method, init.cache]).toEqual([TOKEN_ADDRESS, 'POST', 'no-store'])
    const { status, body } = google.token(String(init.body))
    return Response.json(body, { status })
  })
  vi.stubGlobal('fetch', askGoogle)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

let made = 0
function open() {
  const browser = new Browser()
  browser.address = `10.2.0.${++made & 255}`
  return browser
}
/** What a device brings: one daily, and more games before that. */
const bring = (day: number, played = 10, streak = 4) => ({ clock: Date.now(), start: makeStart(`device-${day}`, { played, streak }), games: [makeGame(day)] })
const signedIn = async (email = ALEX, browser = open()) => {
  expect(await browser.signIn(google, email)).toBe('/sync?google=done')
  return browser
}
type Check = { googleHint: string; saved: SavedProgress | null }
const check = (browser: Browser) => browser.call<Check>('POST', 'google/check', {})
const status = async (browser: Browser, name: string, body: object = {}) => (await browser.call('POST', name, body)).status
const daysOf = ({ games }: Pick<SavedProgress, 'games'>) => games.map((game) => (game.mode === 'featured' ? 0 : game.day)).sort((a, b) => a - b)
/** A device whose progress is saved with Google. */
async function saveWithGoogle(email: string, day: number, played?: number, streak?: number) {
  const browser = await signedIn(email)
  expect(await status(browser, 'profile', { google: true, ...bring(day, played, streak) })).toBe(201)
  return browser
}
async function saveWithCode(day: number, played?: number, streak?: number) {
  const browser = open()
  const { body } = await browser.call<{ code: string }>('POST', 'profile', { codeName: 'abc', ...bring(day, played, streak) })
  return { browser, code: body.code }
}

describe('signing in', () => {
  it('saves this device’s progress, which the same account then opens on another one', async () => {
    const phone = await signedIn()
    expect(await check(phone)).toEqual({ status: 200, body: { googleHint: 'a•••@example.com', saved: null } })
    const { status, body } = await phone.call<SentAnswer>('POST', 'profile', { google: true, ...bring(1) })
    expect(status).toBe(201)
    expect(body).toMatchObject({ codeName: null, googleHint: 'a•••@example.com', refused: [], devices: [{ isThis: true }] })
    expect(body).not.toHaveProperty('code')

    const laptop = await signedIn()
    const found = await check(laptop)
    expect([found.body.googleHint, daysOf(found.body.saved!), laptop.cookie]).toEqual(['a•••@example.com', [1], null])
    expect((await phone.fetchAll()).devices).toHaveLength(1)
    const joined = await laptop.call<SentAnswer>('POST', 'connection', { google: true, ...bring(2) })
    expect([joined.status, daysOf(joined.body), joined.body.devices.length]).toEqual([200, [1, 2], 2])
    expect((await check(await signedIn(SAM))).body.saved).toBeNull()
  })

  it('keeps nothing readable: not in the database, the browser, the page or a log', async () => {
    const sent: string[] = []
    database.rpc = (name, args) => { sent.push(JSON.stringify(args)); return db.rpc(name, args) }
    const browser = open()
    const started = await browser.call<{ url: string }>('POST', 'google', {})
    const startCookie = browser.googleCookie!
    const back = google.signIn(started.body.url, ALEX)
    await browser.follow(back)
    const doneCookie = browser.googleCookie!
    const checked = await check(browser)
    const { body } = await browser.call('POST', 'profile', { google: true, ...bring(1) })
    const [{ dump }] = await db.query<{ dump: string }>(`select concat_ws(' ', (select string_agg(k::text, ' ') from sync_keys k), (select string_agg(d::text, ' ') from sync_devices d), (select string_agg(p::text, ' ') from sync_profiles p)) as dump`)

    const key = JSON.parse(sent.find((args) => args.includes('"google"'))!).p_key
    const googleCode = new URL(back).searchParams.get('code')!
    const secrets = [makeAccountId(ALEX), ALEX, 'alex', googleCode, 'access token', GOOGLE_SETUP.GOOGLE_CLIENT_SECRET]
    const readable = (cookie: string) => Buffer.from(cookie, 'base64url').toString('latin1')
    const everywhere = [dump, ...sent, JSON.stringify([checked, body, started]), startCookie, readable(startCookie), doneCookie, readable(doneCookie), ...logged]
    for (const text of everywhere) for (const secret of secrets) expect(text).not.toContain(secret)
    // This one opens the progress, so it may not leave the server either
    for (const text of everywhere.filter((text) => !sent.includes(text))) expect(text).not.toContain(key)
  })

  it('uses a cookie that scripts can’t read and that ends after 15 minutes', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const browser = open()
    const attributes = (from: Response) => from.headers.getSetCookie()[0].split('; ').filter((part) => !/^(radiordle_google|Expires)=/.test(part)).sort()
    const started = await browser.request('POST', 'google', {})
    const expected = ['HttpOnly', 'Max-Age=900', 'Path=/api/sync', 'SameSite=lax', 'Secure']
    expect(attributes(started)).toEqual(expected)
    const { url } = await browser.receive(started).json()
    const response = await browser.request('GET', google.signIn(url, ALEX).replace(`${SITE}/api/sync/`, ''))
    expect(attributes(response)).toEqual(expected)
    expect([response.status, response.headers.get('cache-control'), response.headers.get('referrer-policy')]).toEqual([303, 'no-store', 'no-referrer'])
  })

  it('is over after one use', async () => {
    const browser = await signedIn()
    expect(await status(browser, 'profile', { google: true, ...bring(1) })).toBe(201)
    expect(browser.googleCookie).toBeNull()
    for (const [name, body] of [['google/check', {}], ['google/add', {}], ['google/combine', {}], ['connection', { google: true, ...bring(2) }], ['profile', { google: true, ...bring(2) }]] as const) {
      expect(await status(browser, name, body)).toBe(410)
    }
  })

  it('is over after 15 minutes, also for a browser that kept its cookie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const browser = await signedIn()
    vi.setSystemTime(Date.now() + 14 * 60_000)
    expect(await status(browser, 'google/check')).toBe(200)
    vi.setSystemTime(Date.now() + 2 * 60_000)
    expect(await status(browser, 'google/check')).toBe(410)

    const { body } = await browser.call<{ url: string }>('POST', 'google', {})
    vi.setSystemTime(Date.now() + 16 * 60_000)
    expect(await browser.follow(google.signIn(body.url, ALEX))).toBe('/sync?google=failed')
  })
})

describe('coming back from Google', () => {
  const start = async (browser = open()) => {
    const { body } = await browser.call<{ url: string }>('POST', 'google', {})
    return { browser, url: body.url }
  }
  /** Nobody is signed in, and the player can simply try again. */
  const expectNothing = async (browser: Browser) => {
    expect(await status(browser, 'google/check')).toBe(410)
    expect(await db.query('select 1 from sync_profiles')).toEqual([])
    expect(await browser.signIn(google, ALEX)).toBe('/sync?google=done')
  }

  it('after cancelling says so', async () => {
    const browser = open()
    expect(await browser.signIn(google, null)).toBe('/sync?google=cancelled')
    expect(askGoogle).not.toHaveBeenCalled()
    await expectNothing(browser)
  })

  it.each(['', 'wrong', null])('with the state “%s” is refused', async (state) => {
    const { browser, url } = await start()
    const back = new URL(google.signIn(url, ALEX))
    if (state === null) back.searchParams.delete('state')
    else back.searchParams.set('state', state)
    expect(await browser.follow(back.toString())).toBe('/sync?google=failed')
    expect(askGoogle).not.toHaveBeenCalled()
    await expectNothing(browser)
  })

  it('is refused in another browser than the one that started', async () => {
    // Someone signs in with their own account and sends the link to a player, whose games would go there
    const { url } = await start()
    const back = google.signIn(url, SAM)
    const player = open()
    expect(await player.follow(back)).toBe('/sync?google=failed')
    expect(player.googleCookie).toBeNull()
    const { browser: busy } = await start()
    expect(await busy.follow(back)).toBe('/sync?google=failed')
    expect(askGoogle).not.toHaveBeenCalled()
  })

  it('works once', async () => {
    const { browser, url } = await start()
    const back = google.signIn(url, ALEX)
    expect(await browser.follow(back)).toBe('/sync?google=done')
    expect(await browser.follow(back)).toBe('/sync?google=failed')
    // The player went back a page. They are still signed in
    expect(await status(browser, 'google/check')).toBe(200)
  })

  it.each([
    ['another nonce', { nonce: 'other' }, 'belongs to another sign-in'],
    ['another audience', { aud: 'other.example' }, 'is for another site'],
    ['a time that is over', { exp: Math.floor(Date.now() / 1000) - 10 }, 'has expired'],
    ['another issuer', { iss: 'https://evil.example' }, 'isn’t from Google'],
    ['no account', { sub: undefined }, 'names no account'],
  ])('is refused when the ID token has %s', async (_, claims, problem) => {
    const browser = open()
    google.claims = claims
    expect(await browser.signIn(google, ALEX)).toBe('/sync?google=failed')
    expect(logged).toEqual([`Google sign-in failed: The ID token ${problem}`])
    expect(browser.googleCookie).toBeNull()
    google.claims = {}
    await expectNothing(browser)
  })

  it.each([
    ['is down', () => Promise.reject(new TypeError('fetch failed')), 'fetch failed'],
    ['takes too long', () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), 'The operation was aborted due to timeout'],
    ['refuses, with everything it was sent', async () => Response.json({ error: 'invalid_client', error_description: 'an invented secret' }, { status: 401 }), 'Google answered 401 invalid_client'],
    ['gives no token', async () => Response.json({}), 'The ID token is missing'],
  ])('is refused when Google %s', async (_, reply, problem) => {
    const browser = open()
    askGoogle.mockImplementationOnce(reply)
    expect(await browser.signIn(google, ALEX)).toBe('/sync?google=failed')
    expect(logged).toEqual([`Google sign-in failed: ${problem}`])
    await expectNothing(browser)
  })

  it('needs the code, also with the right state', async () => {
    const { browser, url } = await start()
    const state = new URL(url).searchParams.get('state')
    expect(await browser.follow(`${SITE}/api/sync/google/callback?state=${state}`)).toBe('/sync?google=failed')
    expect(await browser.follow(`${SITE}/api/sync/google/callback?state=${state}&error=server_error`)).toBe('/sync?google=failed')
    await expectNothing(browser)
  })

  it('is a stand-in that checks PKCE and the secret, as Google does', async () => {
    const { url } = await start()
    const code = new URL(google.signIn(url, ALEX)).searchParams.get('code')!
    const sent = { grant_type: 'authorization_code', code, redirect_uri: `${SITE}/api/sync/google/callback`, client_id: GOOGLE_SETUP.GOOGLE_CLIENT_ID }
    expect(google.token(new URLSearchParams({ ...sent, client_secret: 'wrong', code_verifier: 'x' }).toString()).body).toMatchObject({ error: 'invalid_client' })
    expect(google.token(new URLSearchParams({ ...sent, client_secret: GOOGLE_SETUP.GOOGLE_CLIENT_SECRET, code_verifier: 'x' }).toString()).body).toMatchObject({ error: 'invalid_grant' })
  })
})

describe('an account that already opens progress', () => {
  it('isn’t given a second one, and the page can look again', async () => {
    const phone = await saveWithGoogle(ALEX, 1)
    const laptop = await signedIn()
    for (const startOver of [false, true]) expect(await status(laptop, 'profile', { google: true, startOver, ...bring(2) })).toBe(409)
    expect(daysOf((await check(laptop)).body.saved!)).toEqual([1])
    expect((await phone.fetchAll()).devices).toHaveLength(1)
  })

  it('counts nothing twice when the answer to the first try got lost', async () => {
    const phone = await signedIn()
    const sent = { google: true, ...bring(1) }
    expect((await phone.request('POST', 'profile', sent)).status).toBe(201)
    expect(await status(phone, 'profile', sent)).toBe(409)
    const { body } = await phone.call<SentAnswer>('POST', 'connection', sent)
    expect(combineProgress(toFacts(body)).daily).toMatchObject({ gamesPlayed: 10, currentStreak: 4 })
  })

  it('brings back what was deleted, or leaves it behind when the player says so', async () => {
    const phone = await saveWithGoogle(ALEX, 1)
    expect((await phone.call('DELETE', 'profile', {})).status).toBe(200)
    const laptop = await signedIn()
    expect((await check(laptop)).body.saved).toMatchObject({ deletedAt: expect.any(Number), games: [{ day: 1 }] })
    expect(await status(laptop, 'profile', { google: true, ...bring(2) })).toBe(409)
    expect(await status(laptop, 'connection', { google: true, ...bring(2) })).toBe(409)
    const { body } = await laptop.call<SentAnswer>('POST', 'connection', { google: true, restore: true, ...bring(2) })
    expect([body.deletedAt, daysOf(body)]).toEqual([null, [1, 2]])

    await laptop.call('DELETE', 'profile', {})
    const tablet = await signedIn()
    const { body: fresh } = await tablet.call<SentAnswer>('POST', 'profile', { google: true, startOver: true, ...bring(3) })
    expect(daysOf(fresh)).toEqual([3])
    expect(daysOf((await check(await signedIn())).body.saved!)).toEqual([3])
  })
})

describe('adding Google to progress with a code, and the reverse', () => {
  it('makes both open the same', async () => {
    const { browser: phone, code } = await saveWithCode(1)
    await signedIn(ALEX, phone)
    expect(await phone.call('POST', 'google/add', {})).toEqual({ status: 200, body: { googleHint: 'a•••@example.com' } })
    expect(await phone.fetchAll()).toMatchObject({ codeName: 'ABC', googleHint: 'a•••@example.com' })
    const laptop = await signedIn()
    expect(daysOf((await laptop.call<SentAnswer>('POST', 'connection', { google: true, ...bring(2) })).body)).toEqual([1, 2])
    expect(daysOf((await open().call<SavedProgress>('POST', 'check', { code })).body)).toEqual([1, 2])
  })

  it('makes a first code for progress with Google only', async () => {
    const phone = await saveWithGoogle(ALEX, 1)
    expect(await status(phone, 'code', { codeName: 'abc' })).toBe(400) // there is nothing to rename
    const { body } = await phone.call<{ code: string }>('POST', 'code', { codeName: 'abc', makeNew: true })
    expect(body.code).toMatch(/^ABC(-[0-9A-Z]{4}){3}$/)
    expect((await open().call<SavedProgress>('POST', 'check', { code: body.code })).body).toMatchObject({ codeName: 'ABC', googleHint: 'a•••@example.com' })
    expect(await phone.fetchAll()).toMatchObject({ codeName: 'ABC', googleHint: 'a•••@example.com' })
  })

  it('takes no account from other progress', async () => {
    const theirs = await saveWithGoogle(ALEX, 1)
    const { browser } = await saveWithCode(2)
    await signedIn(ALEX, browser)
    for (const startOver of [false, true]) expect(await status(browser, 'google/add', { startOver })).toBe(409)
    expect([(await browser.fetchAll()).googleHint, (await theirs.fetchAll()).googleHint]).toEqual([null, 'a•••@example.com'])
  })

  it('takes the account of deleted progress only when the player says so', async () => {
    await (await saveWithGoogle(ALEX, 1)).call('DELETE', 'profile', {})
    const { browser } = await saveWithCode(2)
    await signedIn(ALEX, browser)
    expect(await status(browser, 'google/add')).toBe(409)
    expect(await status(browser, 'google/add', { startOver: true })).toBe(200)
    expect(daysOf((await check(await signedIn())).body.saved!)).toEqual([2])
  })

  it('can be repeated when the answer got lost', async () => {
    const { browser } = await saveWithCode(1)
    await signedIn(ALEX, browser)
    expect((await browser.request('POST', 'google/add', {})).status).toBe(200)
    expect(await status(browser, 'google/add')).toBe(200)
  })
})

describe('combining two profiles', () => {
  it('has every game of both, the higher streak, and both ways in', async () => {
    const theirs = await saveWithGoogle(ALEX, 1, 100, 40)
    const { browser, code } = await saveWithCode(2, 20, 3)
    await signedIn(ALEX, browser)
    expect(await browser.call('POST', 'google/combine', {})).toEqual({ status: 200, body: { googleHint: 'a•••@example.com' } })
    const both = await browser.fetchAll()
    expect(daysOf(both)).toEqual([1, 2])
    expect(combineProgress(toFacts(both)).daily).toMatchObject({ gamesPlayed: 120, currentStreak: 40 })
    expect(await theirs.fetchAll()).toMatchObject({ codeName: 'ABC', devices: { length: 2 } })
    for (const found of [(await open().call<SavedProgress>('POST', 'check', { code })).body, (await check(await signedIn())).body.saved!]) expect(daysOf(found)).toEqual([1, 2])
  })

  it('changes nothing when it fails halfway, and works the next time', async () => {
    const theirs = await saveWithGoogle(ALEX, 1, 100, 40)
    const { browser } = await saveWithCode(2, 20, 3)
    const read = async () => Promise.all([theirs, browser].map(async (each) => ({ ...(await each.fetchAll()), devices: null })))
    const before = await read()
    await signedIn(ALEX, browser)
    await db.query(`create function crash() returns trigger language plpgsql as $$ begin raise exception 'crash'; end $$`)
    for (const [table, event] of [['sync_plays', 'insert'], ['sync_sources', 'insert'], ['sync_devices', 'update of profile_id'], ['sync_keys', 'update'], ['sync_profiles', 'update of combined_into']]) {
      await db.query(`create trigger crash before ${event} on ${table} for each row execute function crash()`)
      expect(await status(browser, 'google/combine')).toBe(502)
      await db.query(`drop trigger crash on ${table}`)
      expect(await read()).toEqual(before)
    }
    expect(await status(browser, 'google/combine')).toBe(200)
    expect(daysOf(await browser.fetchAll())).toEqual([1, 2])
  })

  it('can be repeated when the answer got lost, and counts nothing twice', async () => {
    await saveWithGoogle(ALEX, 1, 100, 40)
    const { browser } = await saveWithCode(2, 20, 3)
    await signedIn(ALEX, browser)
    expect((await browser.request('POST', 'google/combine', {})).status).toBe(200)
    const once = await browser.fetchAll()
    expect(await status(browser, 'google/combine')).toBe(200)
    expect({ ...(await browser.fetchAll()), devices: null }).toEqual({ ...once, devices: null })
  })
})

describe('who may ask', () => {
  const ROUTES = ['google', 'google/check', 'google/add', 'google/combine']

  it.each(ROUTES)('%s refuses other sites, and anything but JSON', async (name) => {
    const { browser } = await saveWithCode(1)
    await signedIn(ALEX, browser)
    const calls = vi.fn(db.rpc)
    database.rpc = calls
    const ask = async (headers: Record<string, string | undefined>) => (await browser.request('POST', name, {}, headers)).status
    for (const origin of ['https://evil.example', 'https://radiordle.org.evil.example', 'null', undefined]) expect(await ask({ origin })).toBe(403)
    for (const type of ['text/plain', undefined]) expect(await ask({ 'content-type': type })).toBe(415)
    expect(calls).not.toHaveBeenCalled()
  })

  it.each(['google/add', 'google/combine'])('%s needs a connected device', async (name) => {
    expect(await status(await signedIn(), name)).toBe(401)
    const browser = await signedIn()
    browser.cookie = 'not-a-token'
    expect(await status(browser, name)).toBe(401)
  })

  it.each(['connection', 'profile'])('%s needs a sign-in, whatever the browser says', async (name) => {
    for (const google of [true, 'true', { key: 'x' }]) expect([404, 400, 410]).toContain(await status(open(), name, { google, ...bring(1) }))
    const browser = open()
    browser.googleCookie = 'made-up'
    expect(await status(browser, name, { google: true, ...bring(1) })).toBe(410)
    // Started, and not finished
    await browser.call('POST', 'google', {})
    expect(await status(browser, name, { google: true, ...bring(1) })).toBe(410)
  })

  it('nothing of it is there while sync is off, and no sign-in starts without the setup', async () => {
    const browser = open()
    const { body } = await browser.call<{ url: string }>('POST', 'google', {})
    const back = google.signIn(body.url, ALEX)
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '')
    expect(await status(open(), 'google')).toBe(503)
    expect(await browser.follow(back)).toBe('/')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', GOOGLE_SETUP.GOOGLE_CLIENT_SECRET)
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', '')
    for (const name of ROUTES) expect(await status(browser, name)).toBe(503)
    expect(await browser.follow(back)).toBe('/')
    expect(askGoogle).not.toHaveBeenCalled()
  })

  it('sends the player back to the address where the page was open', async () => {
    const response = await open().request('POST', 'google', {}, { origin: 'https://www.radiordle.org', host: 'www.radiordle.org' })
    expect(new URL((await response.json()).url).searchParams.get('redirect_uri')).toBe('https://www.radiordle.org/api/sync/google/callback')
  })
})
