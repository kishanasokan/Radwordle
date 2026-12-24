/**
 * The promise that sync never takes progress away (FEATURED_PLAN.md §9.3 and §9.9), on 1,000 made-up
 * players with up to 5 devices. Each device keeps its own stats with the site's real code. They play,
 * connect, disconnect, lose their connection and get cleared at random, and games arrive late.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getArchiveStatistics, getStatistics, saveArchiveStatistics, saveStatistics, updateArchiveStatistics, updateStatistics } from '@/lib/localStorage'
import { calculateStatsFromResults } from '@/lib/statsCalculation'
import { combineProgress, type DayGame, type SyncFacts } from '@/lib/sync/combine'

const PLAYERS = 1000
const FIRST_DAY = 300
/** From here on devices can connect, and it is known how each game was played. */
const RELEASE_DAY = 312
const LAST_DAY = 335
const MINUTE = 60 * 1000
const noon = (day: number) => Date.UTC(2025, 11, 29, 17) + day * 24 * 60 * MINUTE

/** The same numbers for the same seed, so a failure can be repeated. */
function makeRandom(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const below = (limit: number) => Math.floor(next() * limit)
  const shuffle = <T,>(items: T[]) => items.map((item) => [next(), item] as const).sort(([a], [b]) => a - b).map(([, item]) => item)
  return { chance: (share: number) => next() < share, below, shuffle }
}
type Random = ReturnType<typeof makeRandom>

// The storage of the device whose turn it is
let storage = new Map<string, string>()
beforeAll(() => {
  vi.stubGlobal('window', {})
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
})
afterAll(() => vi.unstubAllGlobals())

class Device {
  storage = new Map<string, string>()
  games: DayGame[] = []
  unsent: DayGame[] = []
  isConnected = false
  wasCleared = false
  /** Stats from before the site kept game days. */
  before: { daily: ReturnType<typeof getStatistics>; archive: ReturnType<typeof getArchiveStatistics> }

  constructor(readonly playerHash: string, random: Random) {
    const makeWins = () => Object.fromEntries([1, 2, 3, 4, 5].map((guessCount) => [guessCount, random.below(8)]))
    const sum = (wins: Record<number, number>) => Object.values(wins).reduce((a, b) => a + b, 0)
    const [daily, archive] = [makeWins(), makeWins()]
    const currentStreak = random.below(sum(daily) + 1)
    this.before = {
      daily: {
        gamesPlayed: sum(daily) + random.below(9), gamesWon: sum(daily), guessDistribution: daily,
        currentStreak, maxStreak: currentStreak + random.below(sum(daily) - currentStreak + 1), lastPlayedDay: FIRST_DAY - 1,
      },
      archive: { gamesPlayed: sum(archive) + random.below(9), gamesWon: sum(archive), guessDistribution: archive },
    }
    this.use(() => {
      saveStatistics(this.before.daily)
      saveArchiveStatistics(this.before.archive)
    })
  }

  use<T>(action: () => T): T {
    storage = this.storage
    return action()
  }

  /** What the device itself shows. */
  get stats() {
    return this.use(() => ({ daily: getStatistics(), archive: getArchiveStatistics() }))
  }

  play(mode: 'daily' | 'archive', day: number, finishedAt: number, random: Random) {
    const won = random.chance(0.8)
    const guessCount = won ? 1 + random.below(5) : 5
    this.use(() => (mode === 'daily' ? updateStatistics(won, guessCount, day) : updateArchiveStatistics(won, guessCount)))
    const game: DayGame = { playerHash: this.playerHash, mode, day, finished: true, won, guessCount, finishedAt, beforeStart: false }
    this.games.push(game)
    this.unsent.push(game)
  }

  /** Sends its stats and every game that hasn't been sent, in one go. */
  connect(facts: SyncFacts, connectedAt: number) {
    const { daily, archive } = this.stats
    facts.startingPoints.push({ playerHash: this.playerHash, connectedAt, daily, archive, guessTime: { seconds: 0, guesses: 0 } })
    facts.days.push(...this.unsent.map((game) => ({ ...game, beforeStart: true })))
    this.unsent = []
    this.isConnected = true
  }

  /** The browser is cleared, and the site's own recovery brings the stats back from the results. */
  clear() {
    this.storage = new Map()
    const results = this.games.map((game) => ({ puzzle_number: game.day + 1, won: game.won, guess_count: game.guessCount, played_at: '' }))
    const recovered = calculateStatsFromResults(results, Object.fromEntries(this.games.map(({ day }) => [day + 1, day])))
    this.use(() => saveStatistics({ ...recovered, lastPlayedDay: recovered.lastPlayedDay ?? undefined }))
    this.wasCleared = true
    this.isConnected = false
  }
}

const count = { again: 0, cleared: 0, late: 0 }

/** Plays through one made-up player's weeks, and checks the promise each time a device connects. */
function playThrough(seed: number, { alwaysConnected = false, devices: size = 0 } = {}) {
  const random = makeRandom(seed)
  const facts: SyncFacts = { startingPoints: [], days: [], cases: [] }
  const devices = Array.from({ length: size || 1 + random.below(5) }, (_, i) => new Device(`device-${i}`, random))
  const combine = () => combineProgress(facts, LAST_DAY)

  const connect = (device: Device, time: number) => {
    const { daily: earlier, archive: earlierArchive } = combine()
    if (facts.startingPoints.some(({ playerHash }) => playerHash === device.playerHash)) count.again++
    device.connect(facts, time)

    const { daily, archive } = combine()
    const own = device.stats
    const numbers = [daily.gamesPlayed, daily.gamesWon, daily.currentStreak, daily.maxStreak, archive.gamesPlayed, archive.gamesWon]
    const atLeast = [
      [earlier.gamesPlayed, earlier.gamesWon, earlier.currentStreak, earlier.maxStreak, earlierArchive.gamesPlayed, earlierArchive.gamesWon],
      [own.daily.gamesPlayed, own.daily.gamesWon, own.daily.currentStreak, own.daily.maxStreak, own.archive.gamesPlayed, own.archive.gamesWon],
    ]
    if (device.wasCleared) {
      // Recovery counts archive games as dailies, so only the two together can be compared
      for (const row of [numbers, atLeast[1]]) row.splice(0, 6, row[0] + row[4], row[1] + row[5], row[2], row[3])
      atLeast.shift()
    }
    for (const least of atLeast) {
      if (numbers.some((number, i) => number < least[i])) throw new Error(`Seed ${seed}: ${device.playerHash} connects, and ${least} becomes ${numbers}`)
    }
  }

  if (alwaysConnected) for (const device of devices) connect(device, noon(RELEASE_DAY) - MINUTE)
  for (let day = alwaysConnected ? RELEASE_DAY : FIRST_DAY; day <= LAST_DAY; day++) {
    let time = noon(day)
    const isReleased = day >= RELEASE_DAY
    for (const device of random.shuffle(devices)) {
      const step = () => (time += 1 + random.below(20 * MINUTE))
      if (isReleased && !device.isConnected && random.chance(0.1)) connect(device, step())
      if (random.chance(0.6)) device.play('daily', day, step(), random)
      if (random.chance(0.3)) {
        const past = 280 + random.below(day - 280)
        if (!device.games.some((game) => game.day === past)) device.play('archive', past, step(), random)
      }
      if (isReleased && !device.isConnected && random.chance(0.1)) connect(device, step())

      // Older games don't always say how they were played
      if (!isReleased) for (const game of device.unsent) if (random.chance(0.05)) game.mode = 'unknown'
      if (!device.isConnected) continue
      if (alwaysConnected || random.chance(0.7)) facts.days.push(...device.unsent.splice(0))
      else count.late += device.unsent.length
      if (alwaysConnected) continue
      if (device.unsent.length === 0 && random.chance(0.02)) {
        device.clear()
        count.cleared++
      } else if (random.chance(0.04)) device.isConnected = false
    }
  }
  for (const device of devices) {
    if (!device.isConnected) connect(device, noon(LAST_DAY + 1))
    facts.days.push(...device.unsent.splice(0))
  }
  return { random, facts, devices, combined: combine() }
}

/** The better of two results of one game: a win, then the fewest guesses. Losses are the 6th. */
const rank = ({ won, guessCount }: DayGame) => (won ? guessCount : 6)

function countByHand(mode: 'daily' | 'archive', devices: Device[], modes: Map<DayGame, string>) {
  const wins: Record<number, number> = {}
  let played = 0
  const best = new Map<number, number>()
  const add = (result: number) => {
    played++
    if (result < 6) wins[result] = (wins[result] ?? 0) + 1
  }
  for (const device of devices) {
    played += device.before[mode].gamesPlayed
    for (const [guessCount, number] of Object.entries(device.before[mode].guessDistribution)) wins[Number(guessCount)] = (wins[Number(guessCount)] ?? 0) + number
    for (const game of device.games) {
      if (modes.get(game) !== mode) continue
      if (game.mode === 'unknown') add(rank(game))
      else best.set(game.day, Math.min(best.get(game.day) ?? 6, rank(game)))
    }
  }
  best.forEach(add)
  return { gamesPlayed: played, gamesWon: Object.values(wins).reduce((a, b) => a + b, 0), guessDistribution: withoutZeros(wins) }
}
const withoutZeros = (wins: Record<number, number>) => Object.fromEntries(Object.entries(wins).filter(([, number]) => number !== 0))
const counts = ({ gamesPlayed, gamesWon, guessDistribution }: { gamesPlayed: number; gamesWon: number; guessDistribution: Record<number, number> }) => ({
  gamesPlayed, gamesWon, guessDistribution: withoutZeros(guessDistribution),
})

describe(`${PLAYERS} made-up players`, () => {
  const players = () => Array.from({ length: PLAYERS }, (_, seed) => playThrough(seed))
  let all: ReturnType<typeof players>
  beforeAll(() => { all = players() })

  it('never see a lower number because a device connects', () => {
    // playThrough has checked it. This makes sure that it had enough to check
    expect(count.again).toBeGreaterThan(500)
    expect(count.cleared).toBeGreaterThan(200)
    expect(count.late).toBeGreaterThan(2000)
  })

  it('end with every game counted once', () => {
    for (const { devices, combined } of all) {
      const modes = new Map(devices.flatMap(({ games }) => games.map((game) => [game, game.mode === 'unknown' ? (isPlayedOnItsDay(game) ? 'daily' : 'archive') : game.mode])))
      expect(counts(combined.daily)).toEqual(countByHand('daily', devices, modes))
      expect(counts(combined.archive)).toEqual(countByHand('archive', devices, modes))
    }
  })

  it('get the same numbers in any order, and when everything is sent twice', () => {
    for (const { random, facts, combined } of all) {
      const twice = { startingPoints: random.shuffle([...facts.startingPoints, ...facts.startingPoints]), days: random.shuffle([...facts.days, ...facts.days]), cases: [] }
      expect(combineProgress(twice, LAST_DAY)).toEqual(combined)
    }
  })

  it('keep every game when the clocks of their devices are wrong', () => {
    for (const { random, facts, combined } of all) {
      const isOnce = (hash: string) => facts.startingPoints.filter(({ playerHash }) => playerHash === hash).length === 1
      const days = facts.days.map((game) => (isOnce(game.playerHash) ? { ...game, finishedAt: noon(random.below(3000)) } : game))
      const { daily, archive } = combineProgress({ ...facts, days }, LAST_DAY)
      expect([counts(daily), archive]).toEqual([counts(combined.daily), combined.archive])
    }
  })
})

const isPlayedOnItsDay = (game: DayGame) => game.finishedAt! >= noon(game.day) && game.finishedAt! < noon(game.day + 1)

describe('devices that stay connected', () => {
  it('show exactly the device’s own numbers when there is only one', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { devices, combined } = playThrough(seed, { alwaysConnected: true, devices: 1 })
      const { daily, archive } = devices[0].stats
      expect(counts(combined.daily)).toEqual(counts(daily))
      expect([combined.daily.currentStreak, combined.daily.maxStreak]).toEqual([daily.currentStreak, daily.maxStreak])
      expect(counts(combined.archive)).toEqual(counts(archive))
    }
  })

  it('have the streak of one device that played it all', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { devices, combined } = playThrough(seed, { alwaysConnected: true })
      const best = new Map<number, DayGame>()
      for (const game of devices.flatMap(({ games }) => games)) {
        const other = best.get(game.day)
        if (game.mode === 'daily' && (!other || rank(game) < rank(other))) best.set(game.day, game)
      }
      const starts = devices.map(({ before }) => before.daily)
      let streak = Math.max(...starts.map(({ currentStreak }) => currentStreak))
      let longest = Math.max(...starts.map(({ maxStreak }) => maxStreak))
      for (const [, { won }] of [...best].sort(([a], [b]) => a - b)) {
        streak = won ? streak + 1 : 0
        longest = Math.max(longest, streak)
      }
      expect([seed, combined.daily.currentStreak, combined.daily.maxStreak]).toEqual([seed, streak, longest])
    }
  })
})
