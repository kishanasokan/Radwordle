/**
 * Made-up players for a few weeks, with the site's own code on each of their devices (FEATURED_PLAN.md
 * §9.9). Devices are offline, pages close and the server stops halfway, clocks are wrong, and devices
 * connect and disconnect in between, and Safari clears one now and then. In the end every device must
 * show every game once.
 *
 * Here it is a few players. SYNC_PLAYERS=200 plays that many, and SYNC_FIRST_PLAYER starts further on.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { openDatabase } from '../fixtures/sync/database'
import { turnSyncOn } from '../fixtures/sync/google'
import { makeRandom } from '../fixtures/sync/players'
import { fakePlayerIdentity, fakeSupabase, noon, setTime, site, SiteDevice, wait, type Page } from '../fixtures/sync/site'

// site.ts loads the routes, which load these, so it can't be imported here
const mocks = vi.hoisted(() => ({}) as { supabase: object; checkBackupStorageOnly: object; getOrCreatePlayerHash: object })
vi.mock('@/lib/supabase', () => ({ get supabase() { return mocks.supabase } }))
vi.mock('@/lib/playerIdentity', () => ({
  get checkBackupStorageOnly() { return mocks.checkBackupStorageOnly },
  get getOrCreatePlayerHash() { return mocks.getOrCreatePlayerHash },
}))
Object.assign(mocks, { supabase: fakeSupabase, ...fakePlayerIdentity })

const PLAYERS = Number(process.env.SYNC_PLAYERS ?? 12)
const FIRST_PLAYER = Number(process.env.SYNC_FIRST_PLAYER ?? 0)
const EVENTS = 45
const FIRST_DAY = 400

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

const count = { games: 0, sameDay: 0, continued: 0, connected: 0, onlySaved: 0, disconnected: 0, offline: 0, stopped: 0, stoppedConnecting: 0, cleared: 0 }

interface Finished { device: string; mode: 'daily' | 'archive' | 'featured'; day: number; won: boolean; guessCount: number }

/** The best result of each game, as the numbers to show. */
function countOf(games: Finished[], mode: Finished['mode']) {
  const best = new Map<number, number>() // the guess it was won with, or 99
  for (const { day, won, guessCount } of games.filter((game) => game.mode === mode)) best.set(day, Math.min(best.get(day) ?? 99, won ? guessCount : 99))
  const wins = [...best.values()].filter((guess) => guess < 99)
  return { played: best.size, won: wins.length, distribution: [1, 2, 3, 4, 5, 6].map((guess) => wins.filter((win) => win === guess).length) }
}
const winsOf = (distribution: Record<number, number>) => [1, 2, 3, 4, 5, 6].map((guess) => distribution[guess] ?? 0)

it.each(Array.from({ length: PLAYERS }, (_, i) => FIRST_PLAYER + i))('player %i sees every game once on every device', async (seed) => {
  const random = makeRandom(seed)
  const devices = Array.from({ length: 2 + random.below(2) }, (_, i) => {
    const device = new SiteDevice(`player-${seed}-device-${i}`)
    if (random.chance(0.3)) device.clockIsAhead = (random.below(400) - 200) * 60 * 60 * 1000
    return device
  })
  const finished: Finished[] = []
  const chosenOnlySaved = new Set<SiteDevice>()
  const cleared = new Set<SiteDevice>()
  site.results = []
  site.cases = []
  site.isDown = false
  await setTime(noon(FIRST_DAY) + seed)

  /** What the Save progress page does once the player is back from Google. That is a new page, and it can be stopped too. */
  const connect = async (device: SiteDevice, onlySaved: boolean, stops: Parameters<SiteDevice['open']>[0] = {}) => {
    await (await device.open()).signIn(`player-${seed}@example.com`)
    const page = await device.open(stops)
    const found = await page.run((site) => site.lookUpGoogle())
    const result = found?.ok ? await page.run((site) => (found.saved ? site.connectWithGoogle({ onlySaved }) : site.createWithGoogle())) : found
    return { page, isConnected: result?.ok === true, wasStopped: page.isClosed || site.isDown, choseOnlySaved: onlySaved && Boolean(found?.ok && found.saved) }
  }

  /** Safari clears the browser, and the site's own recovery brings back the ID, the daily's numbers and the cases. */
  const clear = async (device: SiteDevice) => {
    device.clear({ keepsBackup: true, keepsCookies: true })
    device.storage.set('radiordle_player_hash', device.name)
    const { played, won, distribution } = countOf(finished.filter((game) => game.device === device.name), 'daily')
    const guessDistribution = Object.fromEntries(distribution.map((wins, i) => [i + 1, wins]))
    const { code } = await device.open()
    code.saveStatistics({ gamesPlayed: played, gamesWon: won, currentStreak: 0, maxStreak: 0, guessDistribution })
    code.restoreFeaturedGames(site.cases.filter((row) => row.player_hash === device.name))
    cleared.add(device)
    count.cleared++
  }

  /** Whether every game of this device has reached sync or the results. What was played offline is only on the device until then. */
  const hasLeft = ({ name, storage }: SiteDevice) => {
    const saved: { playerHash: string; mode: string; day?: number; caseNumber?: number; finished: boolean }[] = JSON.parse(storage.get('radiordle_sync_state') ?? '{}').saved?.games ?? []
    return finished.filter(({ device }) => device === name).every(({ mode, day, won, guessCount }) =>
      saved.some((game) => game.finished && game.playerHash === name && game.mode === mode && (game.day ?? game.caseNumber) === day) ||
      (mode === 'featured'
        ? site.cases.some((row) => row.player_hash === name && row.case_number === day)
        : site.results.some((row) => row.player_hash === name && row.puzzle_number === day + 1 && row.won === won && row.guess_count === guessCount)))
  }

  for (let event = 0; event < EVENTS; event++) {
    const device = devices[random.below(devices.length)]
    if (random.chance(0.1) && device.browser.readableCookie && hasLeft(device)) await clear(device)
    const isOffline = random.chance(0.25)
    const stops = !isOffline && random.chance(0.35)
    const getStop = (steps: number) => (stops ? { stopAt: random.below(steps), what: random.chance(0.5) ? ('page' as const) : ('server' as const) } : {})
    let page = await device.open(getStop(9))
    site.isDown = isOffline
    if (isOffline) count.offline++
    await page.start()

    // It is winter in all of this, so no day has another length
    const today = Math.floor((site.now - noon(0)) / (24 * 60 * 60 * 1000) + 0.5)
    const action = random.below(12)
    if (!page.isClosed && action < 7) {
      const mode = action < 4 ? 'daily' : 'archive'
      const day = mode === 'daily' ? today : 340 + random.below(40)
      page.use()
      const before = page.code.getGameState(day)
      // A cleared browser that is still offline can play a daily twice. Its own stats then count both
      const isAgain = mode === 'daily' && finished.some((game) => game.device === device.name && game.mode === mode && game.day === day)
      if (!before?.isComplete && !isAgain) {
        const start = before?.guesses.length ?? 0
        if (start > 0) count.continued++
        const wrong = random.below(5 - start)
        const leaves = random.chance(0.25) && start + wrong > 0
        for (let i = 0; i < wrong; i++) page.guess(mode, day, false)
        if (!leaves) {
          // The last guess, or the one after the wrong ones
          const won = random.chance(0.75)
          if (won) page.guess(mode, day, true)
          else page.play(mode, day, null)
          if (finished.some((game) => game.mode === mode && game.day === day)) count.sameDay++
          finished.push({ device: device.name, mode, day, won, guessCount: won ? start + wrong + 1 : 5 })
        }
      }
    } else if (!page.isClosed && action === 7) {
      const caseNumber = 1 + Math.floor((today - 398) / 7)
      page.use()
      if (!page.code.getFeaturedGame(caseNumber)) {
        const won = random.chance(0.75) ? 1 + random.below(6) : null
        page.playCase(caseNumber, won, { releaseDay: 398 + (caseNumber - 1) * 7, startedDay: today })
        finished.push({ device: device.name, mode: 'featured', day: caseNumber, won: won !== null, guessCount: won ?? 6 })
      }
    } else if (!page.isClosed && action >= 8) {
      page.use()
      if (!page.code.getConnection()) {
        if (!site.isDown) {
          const result = await connect(device, random.chance(0.25), getStop(25))
          page = result.page
          if (result.isConnected) count.connected++
          if (result.wasStopped) count.stoppedConnecting++
          // The server can have done it even when no answer came
          if (result.choseOnlySaved) chosenOnlySaved.add(device)
          if (result.choseOnlySaved && result.isConnected) count.onlySaved++
        }
      } else if (action === 8) {
        await page.run((site) => site.disconnect())
        count.disconnected++
      }
    }

    // Right after a game, every device shows at least what is its own
    const own = finished.filter((game) => game.device === device.name)
    page.use()
    if (!chosenOnlySaved.has(device)) expect(page.numbers.played, `event ${event}`).toBeGreaterThanOrEqual(countOf(own, 'daily').played)
    await page.sync()
    if (page.isClosed || (stops && site.isDown)) count.stopped++
    site.isDown = false
    await wait(2 + random.below(700))
  }
  count.games += finished.length

  // Everyone is online again, and connects what isn't
  const pages: Page[] = []
  for (const device of devices) {
    let page = await device.open()
    await page.start()
    expect(await page.sync()).toBe(true)
    if (chosenOnlySaved.has(device) && page.code.getConnection()) expect(await page.run((site) => site.disconnect())).toEqual({ ok: true })
    page.use()
    if (!page.code.getConnection()) {
      const result = await connect(device, false)
      expect(result.isConnected).toBe(true)
      page = result.page
    }
    pages.push(page)
    await wait(2)
  }
  for (const page of [...pages, ...pages]) {
    expect(await page.sync()).toBe(true)
    await wait(2)
  }

  const [first] = pages
  first.use()
  const shown = first.code.getDisplayStatistics()
  for (const page of pages) {
    page.use()
    const daily = page.code.getDisplayStatistics()
    expect({ played: daily.gamesPlayed, won: daily.gamesWon, distribution: winsOf(daily.guessDistribution) }).toEqual(countOf(finished, 'daily'))
    expect([daily.currentStreak, daily.maxStreak]).toEqual([shown.currentStreak, shown.maxStreak])
    const featured = page.code.getDisplayFeaturedStatistics()
    expect({ played: featured.played, won: featured.won, distribution: featured.distribution }).toEqual(countOf(finished, 'featured'))

    // Its own stats only have what was played on it
    const own = finished.filter((game) => game.device === page.device.name)
    const { gamesPlayed, gamesWon } = page.code.getStatistics()
    const hasAll = !cleared.has(page.device)
    if (hasAll) expect([gamesPlayed, gamesWon]).toEqual([own.filter(({ mode }) => mode === 'daily').length, own.filter(({ mode, won }) => mode === 'daily' && won).length])
    // A streak never drops by connecting. After that, a loss on any device ends it
    for (const start of page.code.getConnection()!.saved.startingPoints) expect(daily.maxStreak).toBeGreaterThanOrEqual(start.daily.maxStreak)
    if (hasAll) expect(page.code.getFeaturedStatistics().played).toBe(own.filter(({ mode }) => mode === 'featured').length)
    // Every day is there as finished, and each device kept its own result
    for (const { mode, day, device, won, guessCount } of finished) {
      const game = mode === 'featured' ? page.code.getFeaturedGame(day) : page.code.getGameState(day)
      expect(game && ('finished' in game ? game.finished : game.isComplete), `${mode} ${day}`).toBe(true)
      if (hasAll && device === page.device.name) expect([game!.guesses.length, 'won' in game! ? game.won : (game as { isWon: boolean }).isWon]).toEqual([guessCount, won])
    }
  }
}, 30_000)

it('had all of it happen', () => {
  if (PLAYERS < 10) return
  for (const [what, times] of Object.entries(count)) expect(times, what).toBeGreaterThan(0)
})
