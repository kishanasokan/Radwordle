/**
 * Players who already have games on their device and continue with Google for the first time
 * (FEATURED_PLAN.md §9.9). They must lose nothing, have all of it saved, and stay synced afterwards.
 *
 * Every player has a twin: the same browser, on which the same games are played, but which never signs in.
 * At every moment the two must show the same numbers and have the same data, byte for byte. Meanwhile
 * pages close and the server stops halfway through signing in, and the months after that have long breaks.
 * In the end Safari clears the browser, and the account is opened on a new device.
 *
 * Here it is a few players. SYNC_PLAYERS=200 plays that many, and SYNC_FIRST_PLAYER starts further on.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { GameState } from '@/lib/localStorage'
import { longTimePlayer } from '../fixtures/playerData'
import { openDatabase } from '../fixtures/sync/database'
import { turnSyncOn } from '../fixtures/sync/google'
import { makeRandom, type Random } from '../fixtures/sync/players'
import { addResult, fakePlayerIdentity, fakeSupabase, noon, setTime, site, SiteDevice, wait, type Page } from '../fixtures/sync/site'

// site.ts loads the routes, which load these, so it can't be imported here
const mocks = vi.hoisted(() => ({}) as { supabase: object; checkBackupStorageOnly: object; getOrCreatePlayerHash: object })
vi.mock('@/lib/supabase', () => ({ get supabase() { return mocks.supabase } }))
vi.mock('@/lib/playerIdentity', () => ({
  get checkBackupStorageOnly() { return mocks.checkBackupStorageOnly },
  get getOrCreatePlayerHash() { return mocks.getOrCreatePlayerHash },
}))
Object.assign(mocks, { supabase: fakeSupabase, ...fakePlayerIdentity })

const PLAYERS = Number(process.env.SYNC_PLAYERS ?? 20)
const FIRST_PLAYER = Number(process.env.SYNC_FIRST_PLAYER ?? 0)
/** The day on which sync comes out. */
const LAUNCH = 400
const VISITS_AFTER = 12
const DAY_MINUTES = 24 * 60
const DAY_KEY = 'radiordle_game_day_'
/** What only sync writes. */
const SYNC_KEYS = ['radiordle_sync_state', 'radiordle_sync_backup']

beforeAll(async () => {
  turnSyncOn()
  site.db = await openDatabase()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const count = {
  oldGames: 0, withoutDays: 0, withoutResults: 0, unfinishedToday: 0,
  stoppedBeforeGoogle: 0, stoppedAfterGoogle: 0, savedWithoutAnAnswer: 0, offline: 0, stoppedLater: 0, longBreaks: 0,
}

const todayOf = () => Math.floor((site.now - noon(0)) / (DAY_MINUTES * 60_000))
/** Every game day in a browser, except one that was cut off long ago. That stays on the device as it is. */
const daysOf = ({ storage }: SiteDevice): GameState[] =>
  [...storage].flatMap(([key, value]) => {
    if (!key.startsWith(DAY_KEY)) return []
    try {
      return [JSON.parse(value)]
    } catch {
      return []
    }
  })
const dataOf = ({ storage }: SiteDevice) => Object.fromEntries([...storage].filter(([key]) => !SYNC_KEYS.includes(key)).sort())
function shownOn(page: Page) {
  page.use()
  const { currentStreak, maxStreak, totalGuessTime = 0, totalGuessCount = 0, gamesPlayed, gamesWon, guessDistribution } = page.code.getDisplayStatistics()
  const daily = { gamesPlayed, gamesWon, guessDistribution, totalGuessTime, totalGuessCount }
  return { daily, streaks: [currentStreak, maxStreak], featured: page.code.getDisplayFeaturedStatistics() }
}

/** What years on the site without sync left in a browser. */
async function playBefore(device: SiteDevice, random: Random) {
  if (random.chance(0.25)) {
    // The invented long-time player of the stats guard, with the odd records that real players have
    const { localStorage } = longTimePlayer(LAUNCH)
    for (const [key, value] of Object.entries(localStorage)) device.storage.set(key, value)
    device.storage.set('radiordle_player_hash', device.name)
    for (const [key, value] of Object.entries(localStorage)) {
      const day = Number(key.slice(DAY_KEY.length))
      if (key.startsWith(DAY_KEY) && day > 300) addResult(device.name, day, JSON.parse(value), noon(day))
    }
  } else {
    const page = await device.open()
    const share = random.below(10) / 10
    for (let day = LAUNCH - 1 - random.below(90); day < LAUNCH; day++) {
      if (!random.chance(share)) continue
      await setTime(noon(day))
      page.play('daily', day, random.chance(0.8) ? 1 + random.below(5) : null)
      const past = random.below(290)
      if (random.chance(0.2) && !page.code.getGameState(past)) {
        if (random.chance(0.3)) page.guess('archive', past, false)
        else page.play('archive', past, random.chance(0.7) ? 1 + random.below(5) : null)
      }
    }
    // Older versions of the site counted games without keeping them
    const days = [...device.storage.keys()].filter((key) => key.startsWith(DAY_KEY) && random.chance(0.2))
    for (const day of days) device.storage.delete(day)
    count.withoutDays += days.length
  }
  // Results that never arrived
  if (random.chance(0.3)) {
    site.results = site.results.filter(() => random.chance(0.5))
    count.withoutResults++
  }
  // The site has kept a play log only since sync came out
  device.storage.delete('radiordle_play_log')
  count.oldGames += site.results.length
  await setTime(noon(LAUNCH))
}

/** What the player does on this visit, the same on every page it is given. */
function chooseGame(page: Page, random: Random): ((page: Page) => void) | null {
  page.use()
  const today = todayOf()
  const action = random.below(10)
  if (action === 9) return null
  if (action === 8) {
    const caseNumber = 1 + Math.floor((today - 398) / 7)
    if (page.code.getFeaturedGame(caseNumber)) return null
    const won = random.chance(0.75) ? 1 + random.below(6) : null
    return (page) => page.playCase(caseNumber, won, { releaseDay: 398 + (caseNumber - 1) * 7, startedDay: today })
  }
  const mode = action < 6 ? 'daily' : 'archive'
  const day = mode === 'daily' ? today : 320 + random.below(today - 320)
  const before = page.code.getGameState(day)
  if (before?.isComplete) return null
  const guesses = before?.guesses.length ?? 0
  if (guesses < 4 && random.chance(0.2)) return (page) => page.guess(mode, day, false)
  const won = random.chance(0.8) ? guesses + 1 + random.below(5 - guesses) : null
  return (page) => page.play(mode, day, won)
}

it.each(Array.from({ length: PLAYERS }, (_, i) => FIRST_PLAYER + i))('player %i loses nothing and stays synced', async (seed) => {
  const random = makeRandom(seed)
  const account = `first-time-${seed}@example.com`
  site.results = []
  site.cases = []
  site.isDown = false
  const device = new SiteDevice(`first-time-${seed}`)
  if (random.chance(0.2)) device.clockIsAhead = (random.below(60) - 30) * 60_000
  await playBefore(device, random)
  const twin = device.copy()

  /** The same game on both. The twin's result isn't sent, because it is the same player. */
  async function playOnBoth(page: Page) {
    const game = chooseGame(page, random)
    if (!game) return
    game(page)
    const wasDown = site.isDown
    site.isDown = true
    game(await twin.open())
    site.isDown = wasDown
  }
  /** The server had saved an earlier attempt, and its answer was lost. */
  let hadEarlierStart = false
  function expectSame(page: Page, expected: ReturnType<typeof shownOn>, moment: string) {
    const shown = shownOn(page)
    // Signing in never lowers a streak (§9.3). So if the player loses a game between two attempts, the streak
    // that the first one saved stays
    if (hadEarlierStart) shown.streaks.forEach((streak, i) => expect(streak, moment).toBeGreaterThanOrEqual(expected.streaks[i]))
    else expect(shown.streaks, moment).toEqual(expected.streaks)
    expect({ ...shown, streaks: null }, moment).toEqual({ ...expected, streaks: null })
  }
  /** Nothing is lost or changed, on this page and on the next one. */
  async function expectNothingLost(page: Page, moment: string) {
    const wasDown = site.isDown
    const expected = shownOn(await twin.open())
    if (!page.isClosed) expectSame(page, expected, `${moment}, on the same page`)
    expectSame(await device.open(), expected, `${moment}, on the next page`)
    expect(dataOf(device), moment).toEqual(dataOf(twin))
    site.isDown = wasDown
  }
  const getStop = (steps: number) => ({ stopAt: random.below(steps), what: random.chance(0.5) ? ('page' as const) : ('server' as const) })

  // The site with sync is out, and the player hasn't noticed yet
  for (let visit = random.below(4); visit > 0; visit--) {
    const page = await device.open()
    await page.start()
    await playOnBoth(page)
    await expectNothingLost(page, 'before signing in')
    await wait(DAY_MINUTES * (1 + random.below(3)))
  }
  if (random.chance(0.3)) {
    const today = todayOf()
    const page = await device.open()
    if (!page.code.getGameState(today)) {
      for (const each of [page, await twin.open()]) each.guess('daily', today, false)
      count.unfinishedToday++
    }
  }

  // "Continue with Google", until it works
  let hasCopy = false
  let stops = 1 + random.below(4)
  for (let attempt = 1; ; attempt++) {
    const moment = `attempt ${attempt} to sign in`
    const leaving = await device.open(stops > 0 && random.chance(0.3) ? getStop(5) : {})
    await leaving.start()
    if (leaving.code.getConnection()) break
    let isBack = false
    try {
      await leaving.signIn(account)
      isBack = true
    } catch {
      count.stoppedBeforeGoogle++
    }
    if (isBack) {
      const page = await device.open(stops > 0 ? getStop(16) : {})
      // The same as SavePage, while the site itself starts up as on any page
      const result = await page.run(async (code) => {
        code.startSync()
        const found = await code.lookUpGoogle()
        if (!found.ok) return found
        if (found.saved) {
          hadEarlierStart = true
          count.savedWithoutAnAnswer++
        }
        return found.saved ? code.connectWithGoogle({ onlySaved: false }) : code.createWithGoogle()
      })
      if (page.isClosed || site.isDown) count.stoppedAfterGoogle++
      await expectNothingLost(page, moment)
      if (!hasCopy && device.storage.has('radiordle_sync_backup')) {
        const { values } = JSON.parse(device.storage.get('radiordle_sync_backup')!)
        expect(values, 'the copy from before sync').toEqual(dataOf(device))
        hasCopy = true
      }
      if (result?.ok) break
      if (stops <= 0) throw new Error(`Signing in failed without a reason: ${JSON.stringify(result)}`)
    } else await expectNothingLost(leaving, moment)
    stops--
    site.isDown = false
    await wait(2 + random.below(DAY_MINUTES))
    // They can also play on first
    if (random.chance(0.3)) await playOnBoth(await device.open())
  }
  site.isDown = false
  expect(hasCopy).toBe(true)

  // Every game is saved, and not only the numbers
  const saved = await device.browser.fetchAll()
  for (const { dayNumber, guesses, isComplete, isWon } of daysOf(device)) {
    const games = saved.games.filter((game) => game.mode !== 'featured' && game.day === dayNumber)
    expect(games, `day ${dayNumber}`).toContainEqual(expect.objectContaining({ guesses, finished: isComplete, won: isWon }))
  }

  // The months after that: it stays synced without signing in again
  for (let visit = 1; visit <= VISITS_AFTER; visit++) {
    const isLong = random.chance(0.1)
    if (isLong) count.longBreaks++
    await wait(DAY_MINUTES * (isLong ? 100 + random.below(260) : 1 + random.below(12)))
    const isOffline = random.chance(0.15)
    const isStopped = !isOffline && random.chance(0.2)
    const page = await device.open(isStopped ? getStop(8) : {})
    site.isDown = isOffline
    if (isOffline) count.offline++
    await page.start()
    if (!page.isClosed) await playOnBoth(page)
    await page.sync()
    if (page.isClosed || (isStopped && site.isDown)) count.stoppedLater++
    await expectNothingLost(page, `visit ${visit} after signing in`)
    site.isDown = false
    const next = await device.open()
    expect(next.code.getConnection(), `visit ${visit}`).not.toBeNull()
    // Each contact with the server lasts for another year
    expect(await next.sync(), `visit ${visit}`).toBe(true)
  }

  // A guess from an offline visit goes once its game is opened again (§9.6)
  const last = await device.open()
  await last.run((code) => {
    for (const state of daysOf(device).filter(({ isComplete }) => !isComplete)) code.noteDay(state, 'archive', { hasNewGuess: false, seconds: null })
    return code.syncNow()
  })

  async function expectAll(page: Page, moment: string) {
    expectSame(page, shownOn(await twin.open()), moment)
    page.use()
    for (const { dayNumber, guesses, isComplete, isWon } of daysOf(twin)) {
      expect(page.code.getGameState(dayNumber), `day ${dayNumber} ${moment}`).toMatchObject({ guesses, isComplete, isWon })
    }
  }

  // Safari clears what a site saved after a week without a visit. The player doesn't have to do anything
  device.clear({ keepsBackup: true, keepsCookies: true })
  await wait(DAY_MINUTES * (8 + random.below(300)))
  const cleared = await device.open()
  await cleared.start()
  await expectAll(cleared, 'after Safari cleared the browser')

  // A new device has all of it after signing in
  const second = new SiteDevice(`second-${seed}`)
  await (await second.open()).signIn(account)
  const page = await second.open()
  expect(await page.run((code) => code.connectWithGoogle({ onlySaved: false }))).toEqual({ ok: true })
  await expectAll(page, 'on a new device')
}, 30_000)

it('had all of it happen', () => {
  if (PLAYERS < 10) return
  for (const [what, times] of Object.entries(count)) expect(times, what).toBeGreaterThan(0)
})
