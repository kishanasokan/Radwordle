import { describe, it, expect } from 'vitest'
import { prettyUnit, readLabValue } from '@/lib/labs'
import type { FeaturedLabValue } from '@/types/featured'

const read = (rest: Partial<FeaturedLabValue>) =>
  readLabValue({ id: 'x', test: 'Test', value: null, value_text: null, unit: null, ref_low: null, ref_high: null, ref_text: null, flag: null, ...rest })

describe('readLabValue', () => {
  it('compares a number with its range, and both ends of the range are normal', () => {
    const status = (value: number) => read({ value, ref_low: 4, ref_high: 11 }).status
    expect([3.9, 4, 9.6, 11, 11.1].map(status)).toEqual(['low', 'normal', 'normal', 'normal', 'high'])
  })

  it('puts the dot inside the zone, outside it, or at the end of the track', () => {
    const dot = (value: number) => read({ value, ref_low: 100, ref_high: 200 }).track!.dot
    expect([100, 150, 200].map(dot)).toEqual([30, 50, 70])
    expect(dot(95)).toBeLessThan(30)
    expect(dot(210)).toBeGreaterThan(70)
    expect([-5000, 5000].map(dot)).toEqual([2, 98])
  })

  it.each([
    [{ ref_low: 12, ref_high: 15.5 }, '12.0–15.5'],
    [{ ref_low: 0.4, ref_high: 4 }, '0.4–4.0'],
    [{ ref_low: 0, ref_high: 0.5 }, '0–0.5'],
    [{ ref_low: 4, ref_high: 11 }, '4–11'],
    [{ ref_low: 0, ref_high: 5, ref_text: '< 5' }, '< 5'],
    [{ ref_text: '<200' }, '< 200'],
    [{ ref_high: 5 }, '≤ 5'],
    [{ ref_low: 60 }, '≥ 60'],
  ])('writes the range %o as %s', (range, text) => {
    expect(read({ value: 1, ...range })).toMatchObject({ range: text, note: null })
  })

  it('reads a range given only in words such as "< 10"', () => {
    const status = (value: number, ref_text: string) => read({ value, ref_text }).status
    expect([9, 10, 14].map((value) => status(value, '< 10'))).toEqual(['normal', 'high', 'high'])
    expect(status(10, '≤10')).toBe('normal')
    expect([59, 60, 72].map((value) => status(value, '>60'))).toEqual(['low', 'low', 'normal'])
    expect(read({ value: 72, ref_text: '> 60' }).track).toMatchObject({ from: 30, to: 100 })
  })

  it('keeps other words as a note and never guesses from them', () => {
    expect(read({ value: 420, ref_text: '>110 supports chyle' })).toMatchObject({
      status: null, range: null, track: null, note: '>110 supports chyle',
    })
    expect(read({ value: 0.2, ref_low: 0.4, ref_high: 4, ref_text: 'On suppression therapy' })).toMatchObject({
      status: 'low', range: '0.4–4.0', note: 'On suppression therapy',
    })
  })

  it('reads a result with a limit sign, and leaves it open when it could be either', () => {
    const status = (value_text: string, ref_low: number, ref_high: number) => read({ value_text, ref_low, ref_high }).status
    expect(status('<2', 2, 20)).toBe('low')
    expect(status('<2', 0, 5)).toBe('normal')
    expect(status('<5', 2, 20)).toBeNull()
    expect(status('>1000', 0, 5)).toBe('high')
    expect(status('>3', 0, 5)).toBeNull()
    expect(read({ value_text: '<2', ref_low: 2, ref_high: 20 }).track!.dot).toBeLessThan(30)
  })

  it('shows words as they are, with no track or status', () => {
    expect(read({ value_text: 'Pending' })).toMatchObject({ result: 'Pending', status: null, range: null, note: null, track: null })
    expect(read({ value_text: 'Trace', ref_low: 0, ref_high: 5 })).toMatchObject({ status: null, range: '0–5', track: null })
  })

  it('shows a number without a range, and lets a flag in the database win', () => {
    expect(read({ value: 7 })).toMatchObject({ result: '7', status: null, track: null })
    expect(read({ value: 7, flag: 'HH' }).status).toBe('high')
    expect(read({ value: 5, ref_low: 4, ref_high: 11, flag: 'L' }).status).toBe('low')
  })
})

describe('prettyUnit', () => {
  it.each([
    ['x10^3/uL', '×10³/µL'], ['x10^12/L', '×10¹²/L'], ['ug/mL FEU', 'µg/mL FEU'], ['uIU/mL', 'µIU/mL'], ['umol/L', 'µmol/L'],
    ['U/L', 'U/L'], ['mU/L', 'mU/L'], ['mg/dL', 'mg/dL'], ['×10⁹/L', '×10⁹/L'], ['/HPF', '/HPF'], ['%', '%'],
  ])('%s becomes %s', (unit, pretty) => expect(prettyUnit(unit)).toBe(pretty))
})
