import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc, range } = vi.hoisted(() => ({ rpc: vi.fn(), range: vi.fn() }))
vi.mock('@/lib/supabase', () => {
  const query = { order: () => query, range }
  return { supabase: { rpc: rpc.mockReturnValue(query) } }
})

import type { OrganSystem } from '@/lib/organSystems'

const TODAY = 1200
/** A fresh copy, as after a reload. */
const load = async () => {
  vi.resetModules()
  return import('@/lib/archiveSystems')
}

type Row = { day_number: number; system: OrganSystem }
/** Answers like Supabase: never more than 1,000 rows. */
const serve = (rows: Row[]) =>
  range.mockImplementation(async (from: number, to: number) => ({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null }))

beforeEach(() => vi.clearAllMocks())

describe('loadDaySystems', () => {
  it.each([999, 1000, 1001, 2345])('reads a list of %i rows whole', async (length) => {
    serve(Array.from({ length }, (_, day) => ({ day_number: day, system: 'GI' })))
    const { loadDaySystems } = await load()
    expect((await loadDaySystems(5000)).size).toBe(length)
  })

  it('only reads, once a day', async () => {
    serve([{ day_number: 1, system: 'GI' }])
    const { loadDaySystems } = await load()
    await loadDaySystems(TODAY)
    await loadDaySystems(TODAY)
    expect(rpc.mock.calls).toEqual([['archive_systems', {}, { get: true }]])
    await loadDaySystems(TODAY + 1)
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it("leaves out the player's today, which the database may already count as past", async () => {
    serve([{ day_number: TODAY - 1, system: 'GI' }, { day_number: TODAY, system: 'Chest' }])
    const { loadDaySystems } = await load()
    expect([...(await loadDaySystems(TODAY)).keys()]).toEqual([TODAY - 1])
  })

  it('keeps nothing of a list that breaks off, and tries again', async () => {
    range.mockResolvedValueOnce({ data: Array(1000).fill({ day_number: 1, system: 'GI' }), error: null })
    range.mockResolvedValueOnce({ data: null, error: new Error('broken') })
    const { getDaySystems, loadDaySystems } = await load()
    await expect(loadDaySystems(TODAY)).rejects.toThrow('broken')
    expect(getDaySystems()).toBeUndefined()
    serve([{ day_number: 1, system: 'GI' }])
    expect((await loadDaySystems(TODAY)).get(1)).toEqual(['GI'])
  })
})

describe('getUnfinishedDays', () => {
  const systems = new Map<number, OrganSystem[]>([[0, ['GI']], [1, ['Chest', 'Cardiovascular']], [2, ['Chest']], [5, ['GI']]])
  const days = async (today: number, finished: number[], system: OrganSystem | null = null) =>
    (await load()).getUnfinishedDays(today, new Set(finished), system, systems)

  it('has every past day that is not finished, and never today', async () => {
    expect(await days(6, [1, 4])).toEqual([0, 2, 3, 5])
    expect(await days(0, [])).toEqual([])
    expect(await days(3, [0, 1, 2])).toEqual([])
  })

  it('offers a puzzle with two systems under both, and only once without one', async () => {
    expect(await days(6, [], 'Chest')).toEqual([1, 2])
    expect(await days(6, [], 'Cardiovascular')).toEqual([1])
    expect(await days(6, [])).toEqual([0, 1, 2, 3, 4, 5])
    expect(await days(6, [], 'Breast')).toEqual([])
  })
})
