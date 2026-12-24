import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const { mockRpc } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
  return { mockRpc: vi.fn() }
})
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: mockRpc }) }))

import { GET } from '@/app/api/featured-stats/route'

const HASH = 'mjq8z4k1-7f3kq9x2vbn5t8w1rz6m4p'
const ROWS = [
  { case_number: 1, release_day: 342, won: true, guess_count: 2, played_live: true, played_at: '2026-12-07T10:00:00+00:00' },
  { case_number: 2, release_day: 349, won: false, guess_count: 6, played_live: false, played_at: '2026-12-22T10:00:00+00:00' },
]

let visitor = 0
/** Each request is from a new visitor unless an address is given. */
const get = (query: string, address = `10.0.0.${++visitor}`) =>
  GET(new NextRequest(`http://localhost:3000/api/featured-stats${query}`, { headers: { 'x-forwarded-for': `${address}, 172.16.0.1` } }))

beforeEach(() => {
  mockRpc.mockReset().mockResolvedValue({ data: ROWS, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GET /api/featured-stats', () => {
  it('gives the finished cases of this player, from the one function that may read them', async () => {
    const response = await get(`?hash=${HASH}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ results: ROWS })
    expect(mockRpc.mock.calls).toEqual([['featured_player_results', { p_hash: HASH }, { get: true }]])
  })

  it('answers a player without any with an empty list, which is not an error', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null })
    const response = await get(`?hash=${HASH}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ results: [] })
  })

  it.each([
    ['none', ''],
    ['an empty one', '?hash='],
    ['other characters', '?hash=abc!@%23$'],
    ['one that is too long', `?hash=${'a'.repeat(51)}`],
  ])('refuses a wrong ID without asking the database: %s', async (_, query) => {
    expect((await get(query)).status).toBe(400)
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('says so when the database fails, and never that there are no games', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'down' } })
    const response = await get(`?hash=${HASH}`)
    expect(response.status).toBe(500)
    expect(await response.json()).not.toHaveProperty('results')
  })

  it('takes 10 requests a minute from one visitor', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z') })
    for (let i = 0; i < 10; i++) expect((await get(`?hash=${HASH}`, '1.2.3.4')).status).toBe(200)
    vi.advanceTimersByTime(20_000)
    const refused = await get(`?hash=${HASH}`, '1.2.3.4')
    expect(refused.status).toBe(429)
    expect(refused.headers.get('Retry-After')).toBe('40')
    expect(mockRpc).toHaveBeenCalledTimes(10)

    expect((await get(`?hash=${HASH}`, '5.6.7.8')).status).toBe(200)
    vi.advanceTimersByTime(40_000)
    expect((await get(`?hash=${HASH}`, '1.2.3.4')).status).toBe(200)
  })
})
