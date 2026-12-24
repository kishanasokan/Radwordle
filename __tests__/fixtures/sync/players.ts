import { afterAll, beforeAll, vi } from 'vitest'
import { getArchiveStatistics, getStatistics, saveArchiveStatistics, saveStatistics, updateArchiveStatistics, updateStatistics } from '@/lib/localStorage'
import { calculateStatsFromResults } from '@/lib/statsCalculation'
import type { DayGame, SyncFacts } from '@/lib/sync/combine'

/** Made-up players for the tests of sync. Each device keeps its own stats with the site's real code. */

export const FIRST_DAY = 300

/** The same numbers for the same seed, so a failure can be repeated. */
export function makeRandom(seed: number) {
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
export type Random = ReturnType<typeof makeRandom>

// The storage of the device whose turn it is
let storage = new Map<string, string>()

/** Call this in a test file that uses Device. */
export function setUpDeviceStorage() {
  beforeAll(() => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    })
  })
  afterAll(() => vi.unstubAllGlobals())
}

export class Device {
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
