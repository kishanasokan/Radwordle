import { describe, expect, it } from 'vitest'
import {
  combineProgress,
  findModes,
  furthestGame,
  type CaseGame,
  type DayGame,
  type OldDayGame,
  type OldResult,
  type StartingPoint,
  type SyncFacts,
} from '@/lib/sync/combine'

const DAY_MS = 24 * 60 * 60 * 1000
/** This hour on a New York clock on a winter day. */
const at = (day: number, hour = 12) => Date.UTC(2025, 11, 29, 5) + day * DAY_MS + hour * 60 * 60 * 1000
const CONNECTED = 399

interface StartOptions {
  day?: number
  hour?: number
  played?: number
  won?: number
  streak?: number
  best?: number
  lastPlayedDay?: number
  archivePlayed?: number
  archiveWon?: number
  guessTime?: StartingPoint['guessTime']
}

/** A device that connects at 8 PM. Its wins were all in 3 guesses. */
function start(playerHash: string, options: StartOptions = {}): StartingPoint {
  const { day = CONNECTED, hour = 20, played = 0, won = played, streak = 0, best = streak, archivePlayed = 0, archiveWon = archivePlayed } = options
  return {
    playerHash,
    connectedAt: at(day, hour),
    daily: {
      gamesPlayed: played, gamesWon: won, currentStreak: streak, maxStreak: best,
      guessDistribution: won ? { 3: won } : {}, lastPlayedDay: options.lastPlayedDay ?? day - 1,
    },
    archive: { gamesPlayed: archivePlayed, gamesWon: archiveWon, guessDistribution: archiveWon ? { 3: archiveWon } : {} },
    guessTime: options.guessTime ?? { seconds: 0, guesses: 0 },
  }
}

const game = (playerHash: string, day: number, won: boolean, rest: Partial<DayGame> = {}): DayGame => ({
  playerHash, mode: 'daily', day, finished: true, won, guessCount: won ? 3 : 5, finishedAt: at(day, 21), beforeStart: false, ...rest,
})
const win = (playerHash: string, day: number, rest?: Partial<DayGame>) => game(playerHash, day, true, rest)
const loss = (playerHash: string, day: number, rest?: Partial<DayGame>) => game(playerHash, day, false, rest)
/** A game from before the device connected. */
const old = { beforeStart: true, finishedAt: null }

const facts = (startingPoints: StartingPoint[], days: DayGame[] = [], cases: CaseGame[] = []): SyncFacts => ({ startingPoints, days, cases })
/** Played, won and streak, as the plan's examples give them. */
function daily(...args: Parameters<typeof facts>) {
  const { gamesPlayed, gamesWon, currentStreak } = combineProgress(facts(...args)).daily
  return [gamesPlayed, gamesWon, currentStreak]
}

const phone = start('phone', { played: 100, won: 90, streak: 40 })
const laptop = start('laptop', { played: 20, won: 15, streak: 3 })
const shared = [390, 391, 392, 393, 394].flatMap((day) => [win('phone', day, old), win('laptop', day, old)])

describe('the examples in the plan', () => {
  it('phone 100 played, laptop 20 played, five shared wins: 115 played, 100 won, streak 40', () => {
    const { daily } = combineProgress(facts([phone, laptop], shared))
    expect(daily).toMatchObject({ gamesPlayed: 115, gamesWon: 100, currentStreak: 40, maxStreak: 40, guessDistribution: { 3: 100 } })
  })

  it('the laptop lost yesterday, before connecting: the streak stays 40, whichever connects first', () => {
    const lostBefore = start('laptop', { played: 21, won: 15, streak: 0, best: 3, lastPlayedDay: 398 })
    expect(daily([phone, lostBefore], [...shared, loss('laptop', 398, old)])).toEqual([116, 100, 40])

    // The laptop was already connected when it lost, and the phone connects the day after
    const laterPhone = start('phone', { day: 401, played: 100, won: 90, streak: 40, lastPlayedDay: 398 })
    expect(daily([laptop, laterPhone], [...shared, loss('laptop', 400)])).toEqual([116, 100, 40])
  })

  it('the phone wins day 400 offline, the laptop wins 401, then the phone reconnects: both count', () => {
    const onPhone = win('phone', 400)
    const onLaptop = win('laptop', 401)
    expect(daily([phone, laptop], [onLaptop])).toEqual([121, 106, 41])
    expect(daily([phone, laptop], [onLaptop, onPhone])).toEqual([122, 107, 42])
    expect(daily([phone, laptop], [onPhone, onLaptop])).toEqual([122, 107, 42])
  })

  it('both offline on day 402, the phone loses and the laptop wins in 3: one game, a win in 3', () => {
    const { daily } = combineProgress(facts([phone, laptop], [loss('phone', 402), win('laptop', 402)]))
    expect(daily).toMatchObject({ gamesPlayed: 121, gamesWon: 106, currentStreak: 41, guessDistribution: { 3: 106 } })
  })

  it('browser cleared, stats recovered, same hash connects again: the same totals as before', () => {
    const first = start('phone', { played: 100, won: 90, streak: 40, archivePlayed: 30, archiveWon: 20 })
    const games = [win('phone', 400), win('phone', 401)]
    const before = combineProgress(facts([first], games))
    // Recovery counts archive games as dailies, and breaks the streak at a missed day
    const again = start('phone', { day: 403, played: 132, won: 112, streak: 7, best: 12, lastPlayedDay: 401 })
    expect(combineProgress(facts([first, again], games))).toEqual(before)
    expect(before.daily).toMatchObject({ gamesPlayed: 102, gamesWon: 92, currentStreak: 42 })
    expect(before.archive).toMatchObject({ gamesPlayed: 30, gamesWon: 20 })
  })

  it('“Use only my saved progress” on a shared computer adds nothing but what is played from then on', () => {
    const library = start('library', { lastPlayedDay: undefined })
    expect(daily([phone, library])).toEqual([100, 90, 40])
    expect(daily([phone, library], [win('library', 400)])).toEqual([101, 91, 41])
  })
})

describe('a game finished on two devices', () => {
  it.each([
    ['both before connecting', old, old],
    ['one before connecting', old, {}],
    ['both after connecting', {}, {}],
  ])('is counted once, with the better result: %s', (_, onPhone, onLaptop) => {
    const day = 400
    const result = (a: DayGame, b: DayGame) => {
      // The starting points contain the games finished before them
      const has = (game: DayGame, guessCount: number) => (game.beforeStart ? { played: 1, won: 1, guessCount } : { played: 0, won: 0, guessCount })
      const from = (game: DayGame) => {
        const { played, won, guessCount } = has(game, game.guessCount)
        const point = start(game.playerHash, { day: 401, played, won, lastPlayedDay: 0 })
        return { ...point, daily: { ...point.daily, guessDistribution: played ? { [guessCount]: 1 } : {} } }
      }
      const { gamesPlayed, gamesWon, guessDistribution } = combineProgress(facts([from(a), from(b)], [a, b])).daily
      return [gamesPlayed, gamesWon, Object.entries(guessDistribution).filter(([, wins]) => wins !== 0)]
    }
    const inFour = win('phone', day, { guessCount: 4, ...onPhone })
    const inTwo = win('laptop', day, { guessCount: 2, ...onLaptop })
    expect(result(inFour, inTwo)).toEqual([1, 1, [['2', 1]]])
    expect(result(inTwo, inFour)).toEqual([1, 1, [['2', 1]]])
  })

  it('counts twice when one was the daily and the other from the archive', () => {
    const { daily, archive } = combineProgress(facts([phone, laptop], [win('phone', 400), win('laptop', 400, { mode: 'archive', finishedAt: at(405) })]))
    expect([daily.gamesPlayed, archive.gamesPlayed]).toEqual([121, 1])
  })

  it('is never taken off when it isn’t known how it was played', () => {
    const unknown = shared.map((each) => (each.playerHash === 'phone' ? { ...each, mode: 'unknown' as const } : each))
    expect(daily([phone, laptop], unknown)).toEqual([120, 105, 40])
  })

  it('works for the archive too, which has no streak', () => {
    const points = [start('phone', { archivePlayed: 4, archiveWon: 3 }), start('laptop', { archivePlayed: 2, archiveWon: 1, streak: 5 })]
    const mode = { mode: 'archive' as const }
    const days = [
      win('phone', 10, { ...old, ...mode }), loss('laptop', 10, { ...old, ...mode }), // counted by both
      loss('laptop', 11, { ...mode, finishedAt: at(400) }), win('phone', 11, { ...mode, finishedAt: at(401) }),
    ]
    const { archive, daily } = combineProgress(facts(points, days))
    expect(archive).toEqual({ gamesPlayed: 6, gamesWon: 5, guessDistribution: { 3: 5 } })
    expect(daily).toMatchObject({ gamesPlayed: 0, currentStreak: 5, maxStreak: 5 })
  })

  it('counts games the starting point can’t have, when its stats were lost but its days weren’t', () => {
    const lostStats = start('laptop', { played: 1, won: 1 })
    expect(daily([lostStats], [win('laptop', 390, old), win('laptop', 391, old), loss('laptop', 392, old)])).toEqual([3, 2, 0])
    expect(daily([phone, lostStats], shared)).toEqual([100, 90, 40])
  })

  it('doesn’t count an unfinished game', () => {
    expect(daily([phone], [win('phone', 400, { finished: false, won: false, guessCount: 2 })])).toEqual([100, 90, 40])
  })
})

describe('the daily streak', () => {
  it('is ended by a loss after connecting, and never by a missed day', () => {
    expect(daily([phone, laptop], [loss('laptop', 400)])[2]).toBe(0)
    expect(daily([phone, laptop], [win('phone', 400), win('phone', 430)])[2]).toBe(42)
    const { daily: afterLoss } = combineProgress(facts([phone], [win('phone', 400), loss('phone', 401), win('phone', 402)]))
    expect([afterLoss.currentStreak, afterLoss.maxStreak]).toEqual([1, 41])
  })

  it('doesn’t count a day twice that a device had already played when it connected', () => {
    const playedToday = start('phone', { played: 100, won: 90, streak: 40, lastPlayedDay: CONNECTED })
    expect(daily([playedToday, laptop], [win('laptop', CONNECTED), win('phone', CONNECTED, old)])).toEqual([120, 105, 40])
  })

  it('goes by the clock only for games of the day a device connected', () => {
    // The laptop connects at 8 PM. The phone finished today's daily at 7 PM or at 9 PM
    const today = (hour: number) => daily([start('phone', { hour: 10 }), start('laptop', { streak: 9 })], [win('phone', CONNECTED, { finishedAt: at(CONNECTED, hour) })])[2]
    expect([today(19), today(21)]).toEqual([9, 10])

    // Clocks a year off change nothing for other days, or for the device's own games
    for (const wrong of [-365, 365]) {
      const clock = (day: number) => ({ finishedAt: at(day + wrong) })
      expect(daily([phone, laptop], [win('laptop', 400, clock(400)), win('laptop', 401, clock(401))])[2]).toBe(42)
      expect(daily([start('laptop', { day: 390 }), phone], [loss('laptop', 395, clock(395))])[2]).toBe(40)
      expect(daily([phone], [win('phone', CONNECTED, clock(CONNECTED))])).toEqual([101, 91, 41])
    }
  })

  it('counts a daily left open past midnight while the device was connecting', () => {
    expect(daily([start('phone', { hour: 0.1, streak: 4, lastPlayedDay: 397 })], [win('phone', 398, { finishedAt: at(399, 0.2) })])[2]).toBe(5)
  })

  it('still grows when recovered stats name a last played day that is to come', () => {
    expect(daily([start('phone', { streak: 4, lastPlayedDay: 900 })], [win('phone', 400), win('phone', 401)])[2]).toBe(6)
  })
})

describe('connecting more than once', () => {
  it('counts what was played while disconnected, and keeps the streak', () => {
    const again = start('phone', { day: 405, played: 104, won: 94, streak: 44, lastPlayedDay: 403 })
    const days = [win('phone', 398, old), win('phone', 400), win('phone', 401)]
    const meanwhile = [win('phone', 402, { beforeStart: true }), win('phone', 403, { beforeStart: true })]
    expect(daily([phone, again], [...days, ...meanwhile])).toEqual([104, 94, 44])
    expect(daily([phone, again], [...days, ...meanwhile, win('phone', 405)])).toEqual([105, 95, 45])
  })

  it('doesn’t let a loss while disconnected end the streak of another device', () => {
    const again = start('laptop', { day: 405, played: 21, won: 15, streak: 0, best: 3, lastPlayedDay: 402 })
    expect(daily([phone, laptop, again], [loss('laptop', 402, { beforeStart: true })])).toEqual([121, 105, 40])
  })

  describe('after “Use only my saved progress”', () => {
    const onlySaved = start('laptop', { lastPlayedDay: undefined })
    const meanwhile = [win('laptop', 400), win('laptop', 401), loss('laptop', 402)]
    const everything = start('laptop', { day: 405, played: 10 + 3, won: 9 + 2, streak: 0, best: 5, lastPlayedDay: 402 })
    const hundred = start('phone', { played: 100, won: 90, streak: 40 })

    it('adds nothing of what was left out', () => {
      expect(daily([hundred, onlySaved], meanwhile)).toEqual([103, 92, 0])
    })

    it('has all of it after “Combine them” the next time, however many of its games are known', () => {
      const earlier = Array.from({ length: 9 }, (_, i) => win('laptop', 380 + i, old))
      for (let known = 0; known <= 9; known++) {
        expect(daily([hundred, onlySaved, everything], [...meanwhile, ...earlier.slice(0, known)])).toEqual([113, 101, 0])
        // and what is played after that
        expect(daily([hundred, onlySaved, everything], [...meanwhile, ...earlier.slice(0, known), win('laptop', 406), win('phone', 406)])).toEqual([114, 102, 1])
      }
    })

    it('counts a day once that the phone had as well', () => {
      expect(daily([hundred, onlySaved, everything], [...meanwhile, win('laptop', 380, old), win('phone', 380, old), win('phone', 401)])).toEqual([112, 100, 0])
    })

    it('stays the same when it connects a third time', () => {
      const third = start('laptop', { day: 410, played: 14, won: 12, streak: 1, best: 5, lastPlayedDay: 408 })
      const days = [...meanwhile, win('laptop', 408, { beforeStart: true })]
      expect(daily([hundred, onlySaved, everything, third], days).slice(0, 2)).toEqual([114, 102])
      expect(daily([hundred, onlySaved, { ...onlySaved, connectedAt: at(403) }, everything, third], days).slice(0, 2)).toEqual([114, 102])
    })
  })

  it('counts a device that was new, cleared and recovered as before, although recovery takes archive games for dailies', () => {
    const fresh = start('tablet', { lastPlayedDay: undefined })
    const games = [win('tablet', 400), win('tablet', 401), win('tablet', 20, { mode: 'archive', finishedAt: at(401) }), win('tablet', 402, { beforeStart: true })]
    const recovered = start('tablet', { day: 405, played: 4, streak: 3, lastPlayedDay: 402 })
    const { daily, archive } = combineProgress(facts([fresh, recovered], games))
    expect([daily.gamesPlayed, daily.currentStreak, archive.gamesPlayed]).toEqual([3, 3, 1])
  })

  it('handles a Mac that has the site in Safari and in the Dock, which share a player hash', () => {
    // The Dock app starts with recovered stats and no game days, and then plays 3 dailies of its own
    const safariDays = Array.from({ length: 10 }, (_, i) => win('mac', 380 + i, { beforeStart: true, finishedAt: at(380 + i) }))
    const dockDays = [390, 391, 392].map((day) => win('mac', day, { beforeStart: true, finishedAt: at(day) }))
    const safari = { played: 10, streak: 10, lastPlayedDay: 389 }
    const dock = { played: 13, streak: 13, lastPlayedDay: 392 }
    const days = [...safariDays, ...dockDays]
    expect(daily([start('mac', { ...safari, day: 398 }), start('mac', { ...dock, day: 399 })], days)).toEqual([13, 13, 13])
    expect(daily([start('mac', { ...safari, day: 399 }), start('mac', { ...dock, day: 398 })], days)).toEqual([13, 13, 13])
  })
})

describe('guess time', () => {
  it('adds the devices, and keeps the higher when a cleared one reports less', () => {
    const { daily } = combineProgress(
      facts([
        start('phone', { guessTime: { seconds: 900, guesses: 90 } }),
        start('phone', { day: 401, guessTime: { seconds: 40, guesses: 2 } }),
        start('laptop', { guessTime: { seconds: 100, guesses: 10 } }),
      ])
    )
    expect([daily.totalGuessTime, daily.totalGuessCount]).toEqual([1000, 100])
  })
})

describe('the Featured Case', () => {
  const SUNDAY = 342 // the day case 1 comes out
  const release = (caseNumber: number) => SUNDAY + (caseNumber - 1) * 7
  const caseGame = (caseNumber: number, won: boolean, { guessCount = won ? 2 : 6, startedAfter = 0, finished = true } = {}): CaseGame => ({
    caseNumber, releaseDay: release(caseNumber), startedDay: release(caseNumber) + startedAfter, finished, won, guessCount,
  })
  const inWeek = (caseNumber: number, cases: CaseGame[]) => combineProgress(facts([], [], cases), release(caseNumber) + 3).featured

  it('is worked out from the cases of every device', () => {
    const cases = [caseGame(1, true), caseGame(2, true), caseGame(3, true, { guessCount: 4 }), caseGame(4, false, { finished: false, guessCount: 3 })]
    expect(inWeek(4, cases)).toEqual({
      played: 3, won: 3, distribution: [0, 2, 0, 1, 0, 0], weeklyStreak: 3, bestWeeklyStreak: 3, lastLiveSolvedRelease: release(3),
    })
    expect(inWeek(5, cases)).toMatchObject({ weeklyStreak: 0, bestWeeklyStreak: 3 })
  })

  it('counts a case once, with the better result', () => {
    expect(inWeek(2, [caseGame(1, false), caseGame(1, true, { guessCount: 5 }), caseGame(1, true, { guessCount: 3 }), caseGame(2, true)])).toMatchObject({
      played: 2, won: 2, distribution: [0, 1, 1, 0, 0, 0], weeklyStreak: 2,
    })
  })

  it('keeps a live win for the streak when another device did better from the archive', () => {
    const cases = [caseGame(1, true, { guessCount: 5 }), caseGame(1, true, { guessCount: 1, startedAfter: 9 }), caseGame(2, true)]
    expect(inWeek(2, cases)).toMatchObject({ played: 2, distribution: [1, 1, 0, 0, 0, 0], weeklyStreak: 2 })
    // A live loss stays one, even if the case is solved from the archive later
    expect(inWeek(3, [caseGame(1, true), caseGame(2, false), caseGame(2, true, { startedAfter: 9 })])).toMatchObject({ won: 2, weeklyStreak: 0, bestWeeklyStreak: 1 })
  })
})

describe('furthestGame', () => {
  const progress = (finished: boolean, won: boolean, guessCount: number) => ({ finished, won, guessCount })
  it('prefers finished, then won, then the fewest guesses, or the most when unfinished', () => {
    const inOrder = [progress(true, true, 2), progress(true, true, 5), progress(true, false, 5), progress(false, false, 4), progress(false, false, 1)]
    for (let i = 0; i < inOrder.length; i++) {
      expect(furthestGame(inOrder.slice(i))).toBe(inOrder[i])
      expect(furthestGame(inOrder.slice(i).reverse())).toBe(inOrder[i])
    }
  })
})

describe('findModes', () => {
  const played = (day: number, guesses: string[], won = true): OldDayGame => ({ day, won, guesses })
  const sent = (puzzle_number: number, finishedAt: number, guesses: string[], rest: Partial<OldResult> = {}): OldResult => ({
    puzzle_number, won: true, guess_count: guesses.length, guesses, played_at: new Date(finishedAt).toISOString(), ...rest,
  })
  /** Puzzle 5 ran on days 4 and 40. */
  const puzzles = { 4: 5, 40: 5, 50: 51, 51: 52 }
  const mode = (games: OldDayGame[], results: OldResult[]) => Object.fromEntries(findModes(games, results, puzzles))

  it('is the daily on its own Eastern day, and the archive later', () => {
    const games = [played(50, ['A']), played(51, ['B', 'C'])]
    expect(mode(games, [sent(51, at(50, 23.9), ['A']), sent(52, at(60), ['B', 'C'])])).toEqual({ 50: 'daily', 51: 'archive' })
  })

  it('is unknown without a result that matches the game', () => {
    const others = [
      sent(52, at(50), ['A']), sent(51, at(49), ['A']), sent(51, at(50), ['B']), sent(51, at(50), ['A', 'B']), sent(51, at(50), ['A'], { won: false }),
    ]
    expect(mode([played(50, ['A'])], others)).toEqual({ 50: 'unknown' })
  })

  it('goes by the number of guesses when the result has no list', () => {
    expect(mode([played(50, ['A', 'B'])], [sent(51, at(50), ['A', 'B'], { guesses: null })])).toEqual({ 50: 'daily' })
  })

  it('is unknown just after midnight, when it can be a daily from the evening before', () => {
    expect(mode([played(50, ['A'])], [sent(51, at(51, 0.5), ['A'])])).toEqual({ 50: 'unknown' })
    expect(mode([played(50, ['A'])], [sent(51, at(51, 1.5), ['A'])])).toEqual({ 50: 'archive' })
  })

  it('tells the two days of one puzzle apart, or says it can’t', () => {
    expect(mode([played(4, ['A']), played(40, ['B', 'A'])], [sent(5, at(4), ['A']), sent(5, at(40), ['B', 'A'])])).toEqual({ 4: 'daily', 40: 'daily' })
    expect(mode([played(40, ['A'])], [sent(5, at(40), ['A'])])).toEqual({ 40: 'daily' })
    // One of these was day 40's daily or day 4 from the archive, and nothing says which
    expect(mode([played(4, ['A']), played(40, ['A'])], [sent(5, at(40), ['A'])])).toEqual({ 4: 'unknown', 40: 'unknown' })
  })

  it('isn’t confused by a result that was sent twice', () => {
    expect(mode([played(50, ['A'])], [sent(51, at(50), ['A']), sent(51, at(50), ['A'])])).toEqual({ 50: 'daily' })
    expect(mode([played(50, ['A'])], [sent(51, at(50), ['A']), sent(51, at(70), ['A'])])).toEqual({ 50: 'unknown' })
  })
})
