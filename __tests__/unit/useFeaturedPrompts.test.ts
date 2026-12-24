// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useFeaturedPrompts } from '@/hooks/useFeaturedPrompts'
import type { CaseIntro } from '@/types/featured'

const SUNDAY = 356 // December 20, 2026
const intro = (weeksLater = 0): CaseIntro => ({
  case_number: 12 + weeksLater,
  release_day: SUNDAY + 7 * weeksLater,
  pictures: 'an X-ray',
  strip: null,
})
const PROMPTS = 'radiordle_featured_prompts'

const save = (key: string, value: object) => localStorage.setItem(key, JSON.stringify(value))
const saved = () => JSON.parse(localStorage.getItem(PROMPTS) ?? 'null')
const featuredStats = (stats: object) =>
  save('radiordle_featured_statistics', { played: 0, won: 0, distribution: [0, 0, 0, 0, 0, 0], weeklyStreak: 0, bestWeeklyStreak: 0, lastLiveSolvedRelease: null, ...stats })

/** The daily page: `isMoment` is true once the results are closed and nothing else is open. */
function open({ of = intro(), isMoment = true }: { of?: CaseIntro | null; isMoment?: boolean } = {}) {
  const page = renderHook((props: { isMoment: boolean }) => useFeaturedPrompts(of, props.isMoment), { initialProps: { isMoment } })
  const wait = (ms = 1000) => act(() => void vi.advanceTimersByTime(ms))
  return { ...page, wait, prompt: () => page.result.current.prompt }
}

/** What this player gets on a visit. */
function promptFor(of?: CaseIntro | null) {
  const page = open({ of })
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

  it('isn’t for a player who has finished a case before. They get the reminder', () => {
    featuredStats({ played: 1 })
    expect(promptFor()).toBe('reminder')
    expect(saved()).toEqual({ featureSeen: false, lastReminderCase: 12, remindersOff: false })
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
      save('radiordle_featured_case_12', { releaseDay: SUNDAY, guesses: [], slices: {}, startedAt: 0, startedDay: SUNDAY, finished, won: false })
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
    const page = open({ isMoment: false })
    page.wait(60_000)
    expect(page.prompt()).toBeNull()

    // The player closes the results and opens Stats right away
    page.rerender({ isMoment: true })
    page.wait(300)
    page.rerender({ isMoment: false })
    page.wait(60_000)
    expect([page.prompt(), saved()]).toEqual([null, null])

    page.rerender({ isMoment: true })
    page.wait()
    expect(page.prompt()).toBe('feature')
  })

  it('stays away once it is closed, however often the results are opened', () => {
    const page = open()
    page.wait()
    act(() => page.result.current.close())
    for (const isMoment of [true, false, true]) {
      page.rerender({ isMoment })
      page.wait(60_000)
      expect(page.prompt()).toBeNull()
    }
  })

  it('also on a device whose clock runs behind', () => {
    vi.setSystemTime(new Date('2026-12-19T12:00:00-05:00'))
    expect(promptFor()).toBe('feature')
  })
})
