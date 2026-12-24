// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getFeaturedGame,
  getFeaturedPrompts,
  getFeaturedStatistics,
  isPlayedLive,
  restoreFeaturedGames,
  saveFeaturedGame,
  saveFeaturedPrompts,
  subscribeToFeaturedRestores,
  type FeaturedGame,
} from '@/lib/featuredStorage'
import type { FeaturedPlayerResult } from '@/types/featured'

const SUNDAY = 342 // December 6, 2026: the day case 1 comes out
const release = (caseNumber: number) => SUNDAY + (caseNumber - 1) * 7

function game(caseNumber: number, rest: Partial<FeaturedGame> = {}): FeaturedGame {
  return {
    releaseDay: release(caseNumber),
    guesses: [],
    startedAt: 1_780_000_000_000,
    startedDay: release(caseNumber),
    finished: false,
    won: false,
    lastPictureNo: 1,
    slices: {},
    ...rest,
  }
}

const wrong = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `Wrong ${i + 1}`, result: 'incorrect' as const }))
const right = { name: 'Right', result: 'correct' as const }

/** Finishes a case that was started `startedAfter` days after its Sunday. */
const win = (caseNumber: number, { guesses = 1, startedAfter = 0 } = {}) =>
  saveFeaturedGame(
    caseNumber,
    game(caseNumber, { guesses: [...wrong(guesses - 1), right], finished: true, won: true, startedDay: release(caseNumber) + startedAfter })
  )
const lose = (caseNumber: number, { startedAfter = 0 } = {}) =>
  saveFeaturedGame(caseNumber, game(caseNumber, { guesses: wrong(6), finished: true, startedDay: release(caseNumber) + startedAfter }))

/** The stats as they show in the week of this case. */
const statsInWeek = (caseNumber: number) => getFeaturedStatistics(release(caseNumber) + 3)
const streaks = (caseNumber: number) => {
  const { weeklyStreak, bestWeeklyStreak } = statsInWeek(caseNumber)
  return [weeklyStreak, bestWeeklyStreak]
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('a saved game', () => {
  it('comes back as it was, for its own case only', () => {
    const half = game(12, { guesses: wrong(2), lastPictureNo: 3, slices: { 1: 40, 3: 7 } })
    saveFeaturedGame(12, half)
    expect(getFeaturedGame(12)).toEqual(half)
    expect(getFeaturedGame(1)).toBeNull()
    expect(Object.keys(localStorage)).toEqual(['radiordle_featured_case_12'])
  })

  it.each(['{"guesses":[{"name":"Wro', '[]', '7', 'null', '{"guesses":"none"}'])('counts as none when it can’t be read: %s', (text) => {
    localStorage.setItem('radiordle_featured_case_1', text)
    expect(getFeaturedGame(1)).toBeNull()
    win(2)
    expect(statsInWeek(2)).toMatchObject({ played: 1, weeklyStreak: 1 })
  })

  it('doesn’t lose guesses to another tab that is behind', () => {
    saveFeaturedGame(1, game(1, { guesses: wrong(3) }))
    saveFeaturedGame(1, game(1, { guesses: wrong(1), slices: { 1: 9 } }))
    expect(getFeaturedGame(1)?.guesses).toHaveLength(3)
  })

  it('keeps its first result, and only the picture and image can still change', () => {
    expect(win(1, { guesses: 2 })).toBe(true)
    const stats = localStorage.getItem('radiordle_featured_statistics')

    expect(lose(1)).toBe(false)
    expect(saveFeaturedGame(1, game(1, { guesses: wrong(1), lastPictureNo: 2, slices: { 2: 5 } }))).toBe(false)
    expect(getFeaturedGame(1)).toMatchObject({ finished: true, won: true, guesses: [...wrong(1), right], lastPictureNo: 2, slices: { 2: 5 } })
    expect(localStorage.getItem('radiordle_featured_statistics')).toBe(stats)
  })

  it('doesn’t break the game when the browser refuses to save', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    expect(win(1)).toBe(true)
    expect(saveFeaturedPrompts(getFeaturedPrompts())).toBe(false)
    expect(statsInWeek(1).played).toBe(0)
  })
})

describe('stats', () => {
  it('start at zero', () => {
    expect(getFeaturedStatistics()).toEqual({
      played: 0, won: 0, distribution: [0, 0, 0, 0, 0, 0], weeklyStreak: 0, bestWeeklyStreak: 0, lastLiveSolvedRelease: null,
    })
  })

  it('count every finished game, and the guesses of each win', () => {
    win(1, { guesses: 3 })
    win(2, { guesses: 6 })
    lose(3)
    win(4, { guesses: 3 })
    saveFeaturedGame(5, game(5, { guesses: wrong(2) }))
    expect(JSON.parse(localStorage.getItem('radiordle_featured_statistics')!)).toEqual({
      played: 4, won: 3, distribution: [0, 0, 2, 0, 0, 1], weeklyStreak: 1, bestWeeklyStreak: 2, lastLiveSolvedRelease: release(4),
    })
  })
})

describe('the weekly streak', () => {
  it('grows with each week solved live, on any of its days', () => {
    win(1)
    win(2, { startedAfter: 6 })
    win(3, { startedAfter: 2 })
    expect(streaks(3)).toEqual([3, 3])
  })

  it('ends with a live loss, and starts again at 1', () => {
    win(1)
    win(2)
    lose(3)
    expect(streaks(3)).toEqual([0, 2])
    win(4)
    expect(streaks(4)).toEqual([1, 2])
  })

  it('lasts through the next week, and ends once that one is missed', () => {
    win(1)
    win(2)
    expect(streaks(2)).toEqual([2, 2])
    expect(getFeaturedStatistics(release(4) - 1).weeklyStreak).toBe(2) // the last evening of week 3
    expect(getFeaturedStatistics(release(4)).weeklyStreak).toBe(0)
    win(4)
    expect(streaks(4)).toEqual([1, 2])
  })

  it('is left alone by archive games, won or lost', () => {
    win(3)
    win(4)
    win(1, { startedAfter: 30 })
    lose(2, { startedAfter: 7 })
    expect(statsInWeek(4)).toMatchObject({ played: 4, won: 3, weeklyStreak: 2, bestWeeklyStreak: 2 })

    // Solving a missed week later doesn't repair it
    win(6)
    win(5, { startedAfter: 8 })
    expect(streaks(6)).toEqual([1, 2])
  })

  it('counts a game started on Saturday and finished on Sunday, also after the next case', () => {
    win(1)
    saveFeaturedGame(2, game(2, { guesses: wrong(1), startedDay: release(2) + 6 }))
    win(3)
    expect(streaks(3)).toEqual([1, 1])
    win(2, { startedAfter: 6 })
    expect(streaks(3)).toEqual([3, 3])
  })

  it('isn’t ended by losing an older live game after a newer win', () => {
    win(3)
    lose(2, { startedAfter: 6 })
    expect(streaks(3)).toEqual([1, 1])
  })
})

describe('isPlayedLive', () => {
  it.each([
    [0, true],
    [6, true],
    [7, false],
    [400, false],
    [-1, true], // a clock that runs a little behind, just after midnight
  ])('a game started %i days after the Sunday: %s', (days, live) => {
    expect(isPlayedLive({ releaseDay: SUNDAY, startedDay: SUNDAY + days })).toBe(live)
  })
})

describe('putting back lost games', () => {
  /** What the database keeps of the finished games on this device. */
  const sentResults = (): FeaturedPlayerResult[] =>
    Object.keys(localStorage).filter((key) => key.includes('_case_')).flatMap((key) => {
      const case_number = Number(key.split('_').at(-1))
      const saved = getFeaturedGame(case_number)!
      if (!saved.finished) return []
      return [{
        case_number, release_day: saved.releaseDay, won: saved.won, guess_count: saved.guesses.length,
        played_live: isPlayedLive(saved), played_at: '2026-12-23T12:00:00.123456+00:00',
      }]
    })

  it('gives the same stats as before, and they go on from there', () => {
    win(1, { guesses: 3 })
    win(2, { startedAfter: 6 })
    lose(3)
    win(4, { guesses: 6 })
    win(5)
    win(3 + 3, { startedAfter: 9 }) // from the archive
    saveFeaturedGame(7, game(7, { guesses: wrong(2) }))
    const before = localStorage.getItem('radiordle_featured_statistics')
    const results = sentResults()
    expect(results).toHaveLength(6)

    localStorage.clear()
    expect(restoreFeaturedGames(results)).toBe(true)
    expect(localStorage.getItem('radiordle_featured_statistics')).toBe(before)
    expect(streaks(5)).toEqual([2, 2])
    expect(sentResults()).toEqual(results)

    win(7)
    expect(statsInWeek(7)).toMatchObject({ played: 7, won: 6, weeklyStreak: 1, bestWeeklyStreak: 2 })
  })

  it('leaves the names out, because only the number of guesses is known', () => {
    win(1, { guesses: 3 })
    const results = sentResults()
    localStorage.clear()
    restoreFeaturedGames(results)
    expect(getFeaturedGame(1)).toEqual({
      releaseDay: SUNDAY,
      guesses: [{ name: '', result: 'incorrect' }, { name: '', result: 'incorrect' }, { name: '', result: 'correct' }],
      startedAt: Date.parse('2026-12-23T12:00:00.123Z'),
      startedDay: SUNDAY,
      finished: true,
      won: true,
      slices: {},
    })
  })

  it('never changes a case that has a guess on this device', () => {
    win(1)
    win(2, { guesses: 2 })
    const results = sentResults()
    localStorage.clear()
    lose(1)
    saveFeaturedGame(2, game(2, { guesses: wrong(1) }))
    const saved = JSON.stringify(localStorage)
    expect(restoreFeaturedGames(results)).toBe(false)
    expect(JSON.stringify(localStorage)).toBe(saved)
  })

  it('keeps the stats on this device when nothing came back', () => {
    const stats = '{"played":3,"won":3,"distribution":[0,3,0,0,0,0],"weeklyStreak":3,"bestWeeklyStreak":3,"lastLiveSolvedRelease":349}'
    localStorage.setItem('radiordle_featured_statistics', stats)
    expect(restoreFeaturedGames([])).toBe(false)
    expect(localStorage.getItem('radiordle_featured_statistics')).toBe(stats)
  })

  it('fills a case that was only looked at, and keeps the picture that was open', () => {
    win(1)
    const results = sentResults()
    localStorage.clear()
    saveFeaturedGame(1, game(1, { lastPictureNo: 2, slices: { 2: 9 } }))
    expect(restoreFeaturedGames(results)).toBe(true)
    expect(getFeaturedGame(1)).toMatchObject({ finished: true, won: true, lastPictureNo: 2, slices: { 2: 9 } })
  })

  it('tells open pages only when something came back', () => {
    const update = vi.fn()
    const unsubscribe = subscribeToFeaturedRestores(update)
    win(1)
    const results = sentResults()
    restoreFeaturedGames(results)
    restoreFeaturedGames([])
    expect(update).not.toHaveBeenCalled()
    localStorage.clear()
    restoreFeaturedGames(results)
    expect(update).toHaveBeenCalledTimes(1)
    unsubscribe()
    localStorage.clear()
    restoreFeaturedGames(results)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('doesn’t say that games came back when the browser refuses to save', () => {
    win(1)
    const results = sentResults()
    localStorage.clear()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    expect(restoreFeaturedGames(results)).toBe(false)
  })
})

describe('popup settings', () => {
  it('start with nothing seen, and are kept', () => {
    expect(getFeaturedPrompts()).toEqual({ featureSeen: false, lastReminderCase: 0, remindersOff: false })
    saveFeaturedPrompts({ featureSeen: true, lastReminderCase: 4, remindersOff: true })
    expect(getFeaturedPrompts()).toEqual({ featureSeen: true, lastReminderCase: 4, remindersOff: true })
    expect(Object.keys(localStorage)).toEqual(['radiordle_featured_prompts'])
  })
})
