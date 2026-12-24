import { describe, it, expect } from 'vitest'
import {
  caseStatus,
  firstDayOf,
  formatDay,
  formatMonth,
  formatWeek,
  getMonthShortcuts,
  getMonthWeeks,
  getWeeks,
  monthOf,
} from '@/lib/archive'

const DECEMBER_2025 = 0
const DECEMBER_2026 = 12
const JANUARY_2027 = 13

describe('dates', () => {
  it('names the right date in summer and winter, whatever the time zone of the device', () => {
    expect(formatDay(0)).toBe('Dec 29')
    expect(formatDay(200)).toBe('Jul 17')
    expect(formatDay(341)).toBe('Dec 5')
  })

  it('starts the first week on the day of the first puzzle', () => {
    expect(formatWeek(-1)).toBe('Dec 29 – Jan 3')
    expect(formatWeek(335)).toBe('Nov 29 – Dec 5')
  })
})

describe('getWeeks', () => {
  it('goes back from this week to the week of the first puzzle', () => {
    expect(getWeeks(0)).toEqual([-1])
    expect(getWeeks(13)).toEqual([13, 6, -1])
    expect(getWeeks(12)).toEqual([6, -1])
  })
})

describe('months', () => {
  it('knows the month of a day', () => {
    expect([0, 2, 3, 340, 367, 368].map(monthOf)).toEqual([0, 0, 1, DECEMBER_2026, DECEMBER_2026, JANUARY_2027])
  })

  it('knows the first day of a month', () => {
    expect(firstDayOf(DECEMBER_2025)).toBe(-28)
    expect(firstDayOf(DECEMBER_2025 + 1)).toBe(3)
    expect(firstDayOf(JANUARY_2027)).toBe(368)
    expect(formatMonth(JANUARY_2027)).toBe('January 2027')
  })

  it('has every week with a day in the month', () => {
    // December 2025 began on a Monday, so its first Sunday is November 30
    expect(getMonthWeeks(DECEMBER_2025)).toEqual([-29, -22, -15, -8, -1])
    // November 2026 begins on a Sunday and runs into the week of November 29
    expect(getMonthWeeks(11)).toEqual([307, 314, 321, 328, 335])
    // February 2026 fits exactly in four weeks
    expect(getMonthWeeks(2)).toHaveLength(4)
  })
})

describe('getMonthShortcuts', () => {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

  it('offers the year, and the way to the years beside it', () => {
    expect(getMonthShortcuts(DECEMBER_2026, DECEMBER_2026)).toEqual(range(0, 12))
    expect(getMonthShortcuts(JANUARY_2027, JANUARY_2027)).toEqual([DECEMBER_2026, JANUARY_2027])
    expect(getMonthShortcuts(DECEMBER_2026, JANUARY_2027)).toEqual(range(0, 13))
    expect(getMonthShortcuts(20, 30)).toEqual(range(12, 25))
  })

  it('works in the first month', () => {
    expect(getMonthShortcuts(DECEMBER_2025, DECEMBER_2025)).toEqual([0])
  })
})

it('caseStatus says how a case went', () => {
  expect(caseStatus({ won: true, guesses: 3 })).toBe('3/6')
  expect(caseStatus({ won: false, guesses: 6 })).toBe('Missed')
  expect(caseStatus(undefined)).toBe('Play')
})
