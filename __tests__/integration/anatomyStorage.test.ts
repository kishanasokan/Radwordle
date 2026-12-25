// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countAnswer, getBest, getCounts, getSettings, saveBest, saveSettings } from '@/lib/anatomy/storage'
import { START_FILTERS } from '@/lib/anatomy/systems'

/** ANATOMY_PLAN.md §7, On the device. */
describe('what the device keeps', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('counts every answer for its structure', () => {
    countAnswer('liver', true)
    countAnswer('liver', false)
    countAnswer('femur', true)
    expect(getCounts()).toEqual({ liver: [2, 1], femur: [1, 1] })
    expect(Object.keys(localStorage)).toEqual(['radiordle_anatomy_counts'])
  })

  it('keeps the best for each combination of filters', () => {
    expect(saveBest('streak', START_FILTERS, 5)).toBe(5)
    expect(saveBest('streak', START_FILTERS, 3)).toBe(5)
    expect(getBest('streak', START_FILTERS)).toBe(5)
    expect(getBest('blitz', START_FILTERS)).toBe(0)
    expect(getBest('streak', { ...START_FILTERS, scan: 'ct' })).toBe(0)
  })

  it('keeps the settings, each by itself', () => {
    expect(getSettings()).toEqual({})
    saveSettings({ showHighlight: false })
    saveSettings({ shown: ['a', 'b'], filters: { ...START_FILTERS, system: 'gi' } })
    expect(getSettings()).toEqual({ showHighlight: false, shown: ['a', 'b'], filters: { system: 'gi', scan: 'any', level: 1 } })
  })

  it.each(['not json', '[]', 'null', '{"liver":"many","femur":[1,-2]}'])('a damaged value counts as empty: %s', (value) => {
    for (const key of ['counts', 'bests', 'settings']) localStorage.setItem(`radiordle_anatomy_${key}`, value)
    expect([getCounts(), getSettings(), getBest('streak', START_FILTERS)]).toEqual([{}, {}, 0])
  })

  it('a visit still adds up when the browser blocks storage', () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    countAnswer('liver', true)
    expect(countAnswer('liver', true)).toEqual({ liver: [2, 2] })
    blocked.mockRestore()
    countAnswer('liver', true)
    expect(JSON.parse(localStorage.getItem('radiordle_anatomy_counts')!)).toEqual({ liver: [3, 3] })
  })
})
