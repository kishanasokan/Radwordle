import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockSelect } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
  return { mockSelect: vi.fn() }
})
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => ({ select: mockSelect }) }) }))

import { GET } from '@/app/api/global-stats/route'
import { getGlobalStats } from '@/lib/supabase'

const STATS = { guessDistribution: { 1: 20, 2: 30 } }

beforeEach(() => {
  mockSelect.mockReset().mockResolvedValue({ data: [{ guess_count: 1, wins: 20 }, { guess_count: 2, wins: 30 }], error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // The popup's request goes to the route
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    expect(path).toBe('/api/global-stats')
    return GET()
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /api/global-stats', () => {
  it('gives the totals, and lets Vercel keep them for an hour', async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(STATS)
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=3600')
  })

  it('never lets a failure be kept', async () => {
    mockSelect.mockResolvedValue({ data: null, error: { message: 'canceling statement due to statement timeout' } })
    const response = await GET()
    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('gives the Stats popup the same totals, or nothing when they are not there', async () => {
    expect(await getGlobalStats()).toEqual(STATS)
    mockSelect.mockResolvedValue({ data: null, error: { message: 'down' } })
    expect(await getGlobalStats()).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await getGlobalStats()).toBeNull()
  })
})
