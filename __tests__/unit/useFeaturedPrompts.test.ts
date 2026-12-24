// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useFeaturedPrompts, type Moment } from '@/hooks/useFeaturedPrompts'
import { saveConnection, type Connection } from '@/lib/sync/state'
import type { CaseIntro } from '@/types/featured'

const SUNDAY = 356 // December 20, 2026
const intro = (weeksLater = 0): CaseIntro => ({
  case_number: 12 + weeksLater,
  release_day: SUNDAY + 7 * weeksLater,
  strip: null,
})
const PROMPTS = 'radiordle_featured_prompts'

const save = (key: string, value: object) => localStorage.setItem(key, JSON.stringify(value))
const saved = () => JSON.parse(localStorage.getItem(PROMPTS) ?? 'null')
const featuredStats = (stats: object) =>
  save('radiordle_featured_statistics', { played: 0, won: 0, distribution: [0, 0, 0, 0, 0, 0], weeklyStreak: 0, bestWeeklyStreak: 0, lastLiveSolvedRelease: null, ...stats })

const openedCase = (caseNumber: number, releaseDay: number, finished = false) =>
  save(`radiordle_featured_case_${caseNumber}`, { releaseDay, guesses: [], slices: {}, startedAt: 0, startedDay: releaseDay, finished, won: false })

/** The daily page. `moment` is null while something else is open or the player is guessing. */
function open({ of = intro(), moment = 'results' }: { of?: CaseIntro | null; moment?: Moment | null } = {}) {
  const page = renderHook((props: { moment: Moment | null }) => useFeaturedPrompts(of, props.moment), { initialProps: { moment } })
  const wait = (ms = 1000) => act(() => void vi.advanceTimersByTime(ms))
  return { ...page, wait, prompt: () => page.result.current.prompt }
}

/** What this player gets on a visit. */
function promptFor(of?: CaseIntro | null, moment?: Moment) {
  const page = open({ of, moment })
  page.wait()
  const prompt = page.prompt()
  page.unmount()
  return prompt
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00-05:00') }) // day 359, a Wednesday
  localStorage.clear()
  // A player who has been here before and has finished today's daily
  localStorage.setItem('radiordle_cookie_consent', 'accepted')
  save('radiordle_statistics', { gamesPlayed: 2, gamesWon: 1, currentStreak: 1, maxStreak: 1, guessDistribution: {} })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('the popup about the Featured Case', () => {
  it('shows once per device', () => {
    expect(promptFor()).toBe('feature')
    expect(saved()).toEqual({ featureSeen: true, lastReminderCase: 12, remindersOff: false })
    expect(promptFor()).toBeNull()
  })

  it('counts as seen when it appears, so a reload doesn’t bring it back', () => {
    const page = open()
    page.wait(499)
    expect([page.prompt(), saved()]).toEqual([null, null])
    page.wait(1)
    expect([page.prompt(), saved().featureSeen]).toEqual(['feature', true])
  })

  it('takes the place of the reminder in its week', () => {
    expect(promptFor()).toBe('feature')
    expect(promptFor()).toBeNull()
    vi.setSystemTime(new Date('2026-12-27T12:00:00-05:00'))
    expect(promptFor(intro(1))).toBe('reminder')
  })

  it('isn’t for a player who has finished or opened a case before. They get the reminder', () => {
    featuredStats({ played: 1 })
    expect(promptFor()).toBe('reminder')
    expect(saved()).toEqual({ featureSeen: false, lastReminderCase: 12, remindersOff: false })

    localStorage.removeItem(PROMPTS)
    localStorage.removeItem('radiordle_featured_statistics')
    openedCase(11, SUNDAY - 7)
    expect(promptFor()).toBe('reminder')
  })

  it('waits for the daily’s results. Arriving isn’t enough', () => {
    expect(promptFor(intro(), 'arrival')).toBeNull()
    expect(saved()).toBeNull()
    expect(promptFor(intro(), 'results')).toBe('feature')
  })
})

describe('the weekly reminder', () => {
  beforeEach(() => save(PROMPTS, { featureSeen: true, lastReminderCase: 11, remindersOff: false }))

  it('shows once for each new case', () => {
    expect(promptFor()).toBe('reminder')
    expect(promptFor()).toBeNull()
    vi.setSystemTime(new Date('2026-12-27T12:00:00-05:00'))
    expect(promptFor(intro(1))).toBe('reminder')
    expect(promptFor(intro(1))).toBeNull()
  })

  it('comes when the player arrives, before the daily, and then not again after it', () => {
    expect(promptFor(intro(), 'arrival')).toBe('reminder')
    expect(promptFor(intro(), 'results')).toBeNull()
    vi.setSystemTime(new Date('2026-12-27T12:00:00-05:00'))
    expect(promptFor(intro(1), 'arrival')).toBe('reminder')
  })

  it('leaves a player alone who starts guessing right away, until the daily is done', () => {
    const page = open({ moment: 'arrival' })
    page.wait(300)
    page.rerender({ moment: null })
    page.wait(60_000)
    expect([page.prompt(), saved().lastReminderCase]).toEqual([null, 11])
    page.rerender({ moment: 'results' })
    page.wait()
    expect(page.prompt()).toBe('reminder')
  })

  it('doesn’t come once this week’s case has been opened, finished or not. Next week’s does', () => {
    openedCase(12, SUNDAY)
    expect([promptFor(intro(), 'arrival'), promptFor(intro(), 'results')]).toEqual([null, null])
    vi.setSystemTime(new Date('2026-12-27T12:00:00-05:00'))
    expect(promptFor(intro(1), 'arrival')).toBe('reminder')
  })

  it('on a connected device first waits to hear from the others', () => {
    vi.stubEnv('NEXT_PUBLIC_SYNC_ENABLED', 'true')
    const stats = { gamesPlayed: 40, gamesWon: 40, currentStreak: 5, maxStreak: 5, guessDistribution: {} }
    const start = { id: 's', playerHash: 'invented', connectedAt: 1, daily: stats, archive: stats, guessTime: { seconds: 0, guesses: 0 } }
    const connection = (syncedAt: number): Connection => ({
      connected: true,
      id: 'a',
      playerHash: 'invented',
      guessTimeLeftOut: { seconds: 0, guesses: 0 },
      settled: [],
      syncedAt,
      saved: { rev: 1, more: false, createdAt: 1, deletedAt: null, codeName: null, googleHint: null, devices: [], startingPoints: [start], games: [] },
    })
    saveConnection(connection(Date.now() - 86_400_000))
    const page = open({ moment: 'arrival' })
    page.wait(60_000)
    expect(page.prompt()).toBeNull()
    act(() => void saveConnection(connection(Date.now())))
    page.wait()
    expect(page.prompt()).toBe('reminder')
  })

  it('can be turned off, and on again before it is closed', () => {
    const page = open()
    page.wait()
    act(() => page.result.current.toggleReminders())
    expect([page.result.current.remindersOff, saved().remindersOff]).toEqual([true, true])
    act(() => page.result.current.toggleReminders())
    expect([page.result.current.remindersOff, saved().remindersOff]).toEqual([false, false])
    act(() => page.result.current.toggleReminders())
    page.unmount()

    vi.setSystemTime(new Date('2026-12-27T12:00:00-05:00'))
    expect(promptFor(intro(1))).toBeNull()
  })

  it('knows the weekly streak, and that a missed week ended it', () => {
    const streak = () => {
      const page = open()
      page.wait()
      return page.result.current.weeklyStreak
    }
    featuredStats({ played: 3, weeklyStreak: 3, lastLiveSolvedRelease: SUNDAY - 7 })
    expect(streak()).toBe(3)
    save(PROMPTS, { featureSeen: true, lastReminderCase: 11, remindersOff: false })
    featuredStats({ played: 3, weeklyStreak: 3, lastLiveSolvedRelease: SUNDAY - 14 })
    expect(streak()).toBe(0)
  })
})

describe('neither popup shows', () => {
  const expectNone = (of?: CaseIntro | null) => {
    for (const prompts of [null, { featureSeen: true, lastReminderCase: 11, remindersOff: false }]) {
      if (prompts) save(PROMPTS, prompts)
      else localStorage.removeItem(PROMPTS)
      expect(promptFor(of)).toBeNull()
      expect(saved()).toEqual(prompts)
    }
  }

  it('on a first visit, when only today’s daily has been finished', () => {
    save('radiordle_statistics', { gamesPlayed: 1, gamesWon: 1, currentStreak: 1, maxStreak: 1, guessDistribution: { 1: 1 } })
    expectNone()
    localStorage.removeItem('radiordle_statistics')
    expectNone()
  })

  it('while the cookie banner is open', () => {
    localStorage.removeItem('radiordle_cookie_consent')
    expectNone()
  })

  it('when no case is out this week, or the page is from before Sunday', () => {
    expectNone(null)
    expectNone(intro(-1))
    vi.setSystemTime(new Date('2026-12-27T00:00:00-05:00'))
    expectNone(intro())
  })

  it('once the case has been opened, finished or not', () => {
    for (const finished of [false, true]) {
      openedCase(12, SUNDAY, finished)
      expectNone()
    }
  })

  it('when it couldn’t be remembered, because storage is full', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    expect(promptFor()).toBeNull()
  })
})

describe('when it shows', () => {
  it('waits until the results are closed and nothing else is open', () => {
    const page = open({ moment: null })
    page.wait(60_000)
    expect(page.prompt()).toBeNull()

    // The player closes the results and opens Stats right away
    page.rerender({ moment: 'results' })
    page.wait(300)
    page.rerender({ moment: null })
    page.wait(60_000)
    expect([page.prompt(), saved()]).toEqual([null, null])

    page.rerender({ moment: 'results' })
    page.wait()
    expect(page.prompt()).toBe('feature')
  })

  it('stays away once it is closed, however often the results are opened', () => {
    const page = open()
    page.wait()
    act(() => page.result.current.close())
    for (const moment of ['results', null, 'results'] as const) {
      page.rerender({ moment })
      page.wait(60_000)
      expect(page.prompt()).toBeNull()
    }
  })

  it('also on a device whose clock runs behind', () => {
    vi.setSystemTime(new Date('2026-12-19T12:00:00-05:00'))
    expect(promptFor()).toBe('feature')
  })
})
