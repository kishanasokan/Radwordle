/**
 * Made-up players on up to 5 devices, through the real routes and a real Postgres (FEATURED_PLAN.md
 * §9.9). Requests and answers get lost, everything can arrive twice and out of order, device clocks are
 * wrong, and devices are removed, cleared and connected again. The test keeps its own list of what
 * reached the server. In the end the server must have exactly that, and give the same numbers.
 *
 * Here it is a few players. SYNC_PLAYERS=1000 plays that many, and SYNC_FIRST_PLAYER starts further on.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { combineProgress, type CaseGame, type DayGame, type SyncFacts } from '@/lib/sync/combine'
import { toFacts, type SavedGame, type SavedProgress, type SentGame } from '@/lib/sync/saved'
import { combineProfiles } from '@/lib/sync/server/combineProfiles'
import { hashKey } from '@/lib/sync/server/keys'
import { makeAccountId } from '../../e2e/fixtures/fakeGoogle.mjs'
import { Browser } from '../fixtures/sync/browser'
import { openDatabase, type TestDatabase } from '../fixtures/sync/database'
import { turnSyncOn } from '../fixtures/sync/google'
import { Device, FIRST_DAY, makeRandom, setUpDeviceStorage, type Random } from '../fixtures/sync/players'

const PLAYERS = Number(process.env.SYNC_PLAYERS ?? 24)
const FIRST_PLAYER = Number(process.env.SYNC_FIRST_PLAYER ?? 0)
const RELEASE_DAY = 308
const LAST_DAY = 325
const MINUTE = 60 * 1000
const noon = (day: number) => Date.UTC(2025, 11, 29, 17) + day * 24 * 60 * MINUTE

const { database } = vi.hoisted(() => ({ database: {} as { rpc: TestDatabase['rpc'] } }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => database.rpc(name, args) } }))

let db: TestDatabase
let google: ReturnType<typeof turnSyncOn>['google']
beforeAll(async () => {
  google = turnSyncOn().google
  db = await openDatabase()
  database.rpc = db.rpc
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
// After opening the database, which would take this for a browser
setUpDeviceStorage()

async function setTime(time: number) {
  vi.setSystemTime(time)
  await db.setNow(time)
}

const count = { requestLost: 0, answerLost: 0, sentAgain: 0, connectedAgain: 0, cleared: 0, removed: 0, deleted: 0, unfinished: 0 }

const keyOf = (game: SavedGame) => `${game.playerHash} ${game.mode} ${game.mode === 'featured' ? game.caseNumber : game.day}`
const resultOf = (game: { finished: boolean; won: boolean; guessCount: number }) => (!game.finished ? 'unfinished' : game.won ? game.guessCount : 'lost')

/** One device in a browser with a clock of its own, which keeps a copy of what is saved. */
class SyncedDevice extends Device {
  browser = new Browser()
  clockIsAhead: number
  cases: CaseGame[] = []
  unsentCases: CaseGame[] = []
  /** What it can still send: a cleared browser has lost the rest. */
  known = new Set<DayGame | CaseGame>()
  rev = 0
  copy = { games: new Map<string, SavedGame>(), startingPoints: new Map<string, SavedProgress['startingPoints'][number]>() }

  constructor(playerHash: string, random: Random) {
    super(playerHash, random)
    this.clockIsAhead = random.chance(0.3) ? (random.below(2000) - 1000) * 24 * 60 * MINUTE : 0
  }

  playCase(caseNumber: number, startedDay: number, random: Random) {
    const won = random.chance(0.8)
    const game = { caseNumber, releaseDay: FIRST_DAY + (caseNumber - 1) * 7, startedDay, finished: true, won, guessCount: won ? 1 + random.below(6) : 6 }
    this.cases.push(game)
    this.unsentCases.push(game)
  }

  toSent(game: DayGame | CaseGame): SentGame {
    const details = {
      guesses: Array.from({ length: game.guessCount }, (_, i) => `Guess ${i}`), results: [], hintsShown: Math.min(game.guessCount - 1, 4), seconds: 30,
      finished: game.finished, won: game.won, guessCount: game.guessCount,
    }
    if ('caseNumber' in game) {
      const { caseNumber, releaseDay, startedDay } = game
      return { ...details, mode: 'featured', caseNumber, releaseDay, startedDay, finishedAt: Date.now() + this.clockIsAhead }
    }
    return { ...details, mode: game.mode, day: game.day, finishedAt: game.finishedAt === null ? null : game.finishedAt + this.clockIsAhead }
  }

  /** Takes in an answer, as a device does with only what is new. */
  take(progress: SavedProgress, fromStart = false) {
    if (fromStart) this.copy = { games: new Map(), startingPoints: new Map() }
    for (const point of progress.startingPoints) this.copy.startingPoints.set(point.id, point)
    for (const game of progress.games) {
      this.copy.games.delete(`${keyOf(game)} unfinished`)
      this.copy.games.set(`${keyOf(game)} ${resultOf(game)}`, game)
    }
    this.rev = progress.rev
  }
}

const numbersOf = ({ daily, archive, featured }: ReturnType<typeof combineProgress>) => [
  daily.gamesPlayed, daily.gamesWon, daily.currentStreak, daily.maxStreak, archive.gamesPlayed, archive.gamesWon,
  featured.played, featured.won, featured.bestWeeklyStreak,
]
const withoutZeros = ({ daily, archive, featured }: ReturnType<typeof combineProgress>) => {
  const clean = (wins: Record<number, number>) => Object.fromEntries(Object.entries(wins).filter(([, number]) => number !== 0))
  return { daily: { ...daily, guessDistribution: clean(daily.guessDistribution) }, archive: { ...archive, guessDistribution: clean(archive.guessDistribution) }, featured }
}
function expectNoneLower(numbers: number[], least: number[], what: string) {
  if (numbers.some((number, i) => number < least[i])) throw new Error(`${what}: ${least} becomes ${numbers}`)
}

/** One player with their devices, one Google account and what is saved with it, and the test's own list of what it has been given. */
class Player {
  random: Random
  devices: SyncedDevice[]
  /** Something is saved with the account, so the site connects the next device to it. */
  hasProfile = false
  isDeleted = false
  facts: SyncFacts = { startingPoints: [], days: [], cases: [] }
  arrived = new Set<DayGame | CaseGame>()

  constructor(readonly name: string, seed: number) {
    this.random = makeRandom(seed)
    this.devices = Array.from({ length: 1 + this.random.below(5) }, (_, i) => new SyncedDevice(`${name}-device-${i}`, this.random))
  }

  /** The games reach the server, some of them perhaps again. */
  arrive(games: (DayGame | CaseGame)[], beforeStart: boolean) {
    for (const game of games) {
      if (this.arrived.has(game)) {
        count.sentAgain++
        continue
      }
      this.arrived.add(game)
      if ('caseNumber' in game) this.facts.cases.push(game)
      else this.facts.days.push({ ...game, beforeStart })
    }
  }

  get email() {
    return `${this.name}@example.com`
  }

  combined = (day: number) => combineProgress(this.facts, day)

  async connect(device: SyncedDevice, time: number, day: number) {
    await setTime(time)
    const { random } = this
    const earlier = numbersOf(this.combined(day))
    const { daily, archive } = device.stats
    const games = random.shuffle([...device.games, ...device.cases].filter((game) => device.known.has(game)))
    const guessTime = { seconds: 0, guesses: 0 }
    const body = { clock: time + device.clockIsAhead, start: { playerHash: device.playerHash, daily, archive, guessTime }, games: games.map((game) => device.toSent(game)) }

    if (random.chance(0.05)) return void count.requestLost++
    if ((await device.browser.signIn(google, this.email)) !== '/sync?google=done') throw new Error(`${this.name} can’t sign in`)
    const response = await device.browser.request('POST', this.hasProfile ? 'connection' : 'profile', { ...body, restore: this.isDeleted })
    if (!response.ok) throw new Error(`${this.name} connects, and gets ${response.status}`)
    this.hasProfile = true
    const progress = await response.json()
    this.isDeleted = false
    if (this.facts.startingPoints.some(({ playerHash }) => playerHash === device.playerHash)) count.connectedAgain++
    this.facts.startingPoints.push({ playerHash: device.playerHash, connectedAt: time, daily, archive, guessTime })
    this.arrive(games, true)

    // The promise: no number is lower than on this device, or than what was saved
    const numbers = numbersOf(combineProgress(toFacts(progress), day))
    expect(numbers).toEqual(numbersOf(this.combined(day)))
    expectNoneLower(numbers, earlier, `${this.name}, saved before`)
    if (!device.wasCleared) {
      expectNoneLower(numbers, [daily.gamesPlayed, daily.gamesWon, daily.currentStreak, daily.maxStreak, archive.gamesPlayed, archive.gamesWon], `${this.name}, on ${device.playerHash}`)
    }

    if (random.chance(0.05)) return void count.answerLost++
    device.browser.receive(response)
    device.take(progress, true)
    device.unsent = []
    device.unsentCases = []
    device.isConnected = true
  }

  async send(device: SyncedDevice, extra: SentGame[] = []) {
    const { random } = this
    const all = random.shuffle([...device.unsent, ...device.unsentCases])
    const games = random.chance(0.3) ? all.slice(0, 1 + random.below(all.length)) : all
    if (random.chance(0.05)) return void count.requestLost++
    const body = { clock: Date.now() + device.clockIsAhead, after: device.rev, guessTime: { seconds: 0, guesses: 0 }, games: random.shuffle([...extra, ...games.map((game) => device.toSent(game))]) }
    const response = await device.browser.request('POST', 'progress', body)
    if (response.status === 401) {
      device.browser.receive(response)
      device.isConnected = false
      return
    }
    if (!response.ok) throw new Error(`${this.name} sends, and gets ${response.status}`)
    this.arrive(games, false)
    if (random.chance(0.1)) return void count.answerLost++
    device.browser.receive(response)
    device.take(await response.json())
    device.unsent = device.unsent.filter((game) => !games.includes(game))
    device.unsentCases = device.unsentCases.filter((game) => !games.includes(game))
  }

  /** Fetches what is new. That is also how a device finds out that another one has disconnected it. */
  async refresh(device: SyncedDevice) {
    const { status, body } = await device.browser.call<SavedProgress>('GET', `progress?after=${device.rev}`)
    if (status === 200) device.take(body)
    else device.isConnected = false
  }

  async playDay(day: number) {
    const { random } = this
    let time = noon(day)
    for (const device of random.shuffle(this.devices)) {
      const step = () => (time += 1 + random.below(20 * MINUTE))
      const isReleased = day >= RELEASE_DAY
      if (isReleased && !device.isConnected && random.chance(0.15)) await this.connect(device, step(), day)
      if (device.isConnected && random.chance(0.1)) {
        await setTime(step())
        const guessCount = 1 + random.below(4)
        count.unfinished++
        await this.send(device, [device.toSent({ playerHash: '', mode: 'daily', day, finished: false, won: false, guessCount, finishedAt: null, beforeStart: false })])
      }
      if (random.chance(0.6)) device.play('daily', day, step(), random)
      if (random.chance(0.3)) {
        const past = 280 + random.below(day - 280)
        if (!device.games.some((game) => game.day === past)) device.play('archive', past, step(), random)
      }
      const caseNumber = Math.floor((day - FIRST_DAY) / 7) + 1 - (random.chance(0.2) ? 1 : 0)
      if (random.chance(0.2) && caseNumber > 0 && !device.cases.some((game) => game.caseNumber === caseNumber)) device.playCase(caseNumber, day, random)
      for (const game of [...device.unsent, ...device.unsentCases]) device.known.add(game)
      if (!isReleased) for (const game of device.unsent) if (random.chance(0.05)) game.mode = 'unknown'

      if (!device.isConnected) continue
      await setTime(step())
      if (random.chance(0.7)) await this.send(device)
      await this.refresh(device)
      if (!device.isConnected) continue
      if (random.chance(0.03) && device.unsent.length + device.unsentCases.length === 0) {
        device.clear()
        device.known.clear()
        device.browser.cookie = null
        count.cleared++
      } else if (random.chance(0.03)) {
        const other = random.shuffle((await device.browser.fetchAll()).devices)[0]
        const own = other.isThis
        await device.browser.call('DELETE', own ? 'connection' : `devices/${other.id}`, {})
        device.isConnected = !own
        count.removed++
      } else if (random.chance(0.01)) {
        await device.browser.call('DELETE', 'profile', {})
        device.isConnected = false
        this.isDeleted = true
        count.deleted++
      }
    }
  }

  /** In the end every device gets through. */
  async finish(day: number) {
    let time = noon(day)
    const next = () => setTime((time += MINUTE))
    for (const device of this.devices) {
      if (device.isConnected) await this.refresh(device)
      for (let i = 0; i < 30 && (!device.isConnected || device.unsent.length + device.unsentCases.length > 0); i++) {
        await next()
        if (device.isConnected) await this.refresh(device)
        if (device.isConnected) await this.send(device)
        else await this.connect(device, time, day)
      }
    }
  }

  async check(day: number) {
    const all = await this.devices[0].browser.fetchAll()
    expect(withoutZeros(combineProgress(toFacts(all), day))).toEqual(withoutZeros(this.combined(day)))

    // Every finished game, with what the test knows about it
    const finished = all.games.filter((game) => game.finished)
    const days = finished.flatMap(({ playerHash, won, guessCount, beforeStart, finishedAt, ...game }) => (game.mode === 'featured' ? [] : [{ playerHash, mode: game.mode, day: game.day, finished: true, won, guessCount, finishedAt, beforeStart }]))
    const sort = (games: object[]) => games.map((game) => JSON.stringify(Object.entries(game).sort())).sort()
    expect(sort(days)).toEqual(sort(this.facts.days))
    expect(finished.length - days.length).toBe(this.facts.cases.length)
    expect(all.startingPoints.map(({ playerHash, connectedAt }) => `${playerHash} ${connectedAt}`).sort()).toEqual(this.facts.startingPoints.map(({ playerHash, connectedAt }) => `${playerHash} ${connectedAt}`).sort())

    // A device that only ever fetched what was new has the same
    for (const device of this.devices) {
      await this.refresh(device)
      expect(device.isConnected).toBe(true)
      expect(sort([...device.copy.games.values()])).toEqual(sort(all.games))
      expect(device.copy.startingPoints.size).toBe(all.startingPoints.length)
    }
  }
}

const seeds = Array.from({ length: PLAYERS }, (_, i) => FIRST_PLAYER + i)

describe(`${PLAYERS} made-up players`, () => {
  it('find exactly what they sent, and never a lower number', { timeout: 600_000 }, async () => {
    for (const seed of seeds) {
      const player = new Player(`p${seed}`, seed)
      for (let day = FIRST_DAY; day <= LAST_DAY; day++) await player.playDay(day)
      await player.finish(LAST_DAY + 1)
      await player.check(LAST_DAY + 1)
    }
    // Enough has gone wrong on the way
    for (const [what, times] of Object.entries(count)) expect([what, times > (PLAYERS / 24) * 3]).toEqual([what, true])
  })

  it('can combine two profiles, and lose nothing', { timeout: 600_000 }, async () => {
    for (const seed of seeds.filter((_, i) => i % 3 === 0)) {
      const random = makeRandom(seed)
      const [mine, theirs] = ['a', 'b'].map((name, i) => new Player(`${name}${seed}`, seed * 2 + i + 5000))
      for (let day = FIRST_DAY; day <= LAST_DAY - 4; day++) for (const player of [mine, theirs]) await player.playDay(day)
      for (const player of [mine, theirs]) await player.finish(LAST_DAY - 3)

      // One device goes over from one profile to the other
      if (random.chance(0.5)) {
        const [mover] = mine.devices.splice(0, 1)
        await mover.browser.call('DELETE', 'connection', {})
        mover.isConnected = false
        theirs.devices.push(mover)
        await theirs.finish(LAST_DAY - 3)
        if (mine.devices.length === 0) {
          mine.devices.push(new SyncedDevice(`${mine.name}-new`, random))
          await mine.finish(LAST_DAY - 3)
        }
      }

      const day = LAST_DAY - 2
      await setTime(noon(day))
      const before = [mine, theirs].map((player) => numbersOf(player.combined(day)))
      const games = (await Promise.all([mine, theirs].map((player) => player.devices[0].browser.fetchAll()))).flatMap((each) => each.games)
      const [device] = mine.devices
      expect(await combineProfiles(hashKey('device', device.browser.cookie!), hashKey('google', makeAccountId(theirs.email)))).toBe(true)

      const after = await device.browser.fetchAll()
      const results = (list: SavedGame[]) => new Set(list.filter((game) => game.finished).map((game) => `${keyOf(game)} ${resultOf(game)}`))
      expect(results(after.games)).toEqual(results(games))
      const numbers = numbersOf(combineProgress(toFacts(after), day))
      for (const least of before) expectNoneLower(numbers, least, `Seed ${seed}, combining two profiles`)

      // Everyone plays on. A win on any device goes on from the higher streak
      await setTime(noon(day + 1))
      for (const player of [mine, theirs]) {
        const [first] = player.devices
        first.unsent = [{ playerHash: first.playerHash, mode: 'daily', day: day + 1, finished: true, won: true, guessCount: 1, finishedAt: Date.now(), beforeStart: false }]
        const { status } = await first.browser.call('POST', 'progress', { clock: Date.now(), after: 0, guessTime: { seconds: 0, guesses: 0 }, games: first.unsent.map((game) => ({ ...first.toSent(game), finishedAt: Date.now() })) })
        expect(status).toBe(200)
      }
      const { daily } = combineProgress(toFacts(await device.browser.fetchAll()), day + 1)
      expect([daily.gamesPlayed, daily.gamesWon, daily.currentStreak]).toEqual([numbers[0] + 1, numbers[1] + 1, numbers[2] + 1])
    }
  })
})
