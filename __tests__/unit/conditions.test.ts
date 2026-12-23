import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
})

import { getAllConditions } from '@/lib/supabase'

const makeList = (length: number) =>
  Array.from({ length }, (_, i) => ({ id: `id-${i}`, name: `Name ${String(i).padStart(4, '0')}`, created_at: '2026-01-01' }))

/** Answers like Supabase: never more than 1,000 rows, and no error when it leaves some out. */
function serve(list: unknown[]) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const { searchParams } = new URL(String(input))
    const offset = Number(searchParams.get('offset') ?? 0)
    const limit = Math.min(Number(searchParams.get('limit') ?? Infinity), 1000)
    return Response.json(list.slice(offset, offset + limit))
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('getAllConditions', () => {
  it.each([0, 1, 955, 999])('reads a list of %i with one request', async (length) => {
    const list = makeList(length)
    const fetch = serve(list)

    expect(await getAllConditions()).toEqual(list)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([1000, 1001, 1500, 2000, 2345])('reads a list of %i whole and in order', async (length) => {
    const list = makeList(length)
    serve(list)

    expect(await getAllConditions()).toEqual(list)
  })

  it('asks for the names in alphabetical order on every page', async () => {
    const fetch = serve(makeList(1500))
    await getAllConditions()

    const orders = fetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('order'))
    expect(orders).toEqual(['name.asc', 'name.asc'])
  })

  it('fails instead of returning part of the list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const serveFirstPage = serve(makeList(1500))
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
      new URL(String(input)).searchParams.get('offset') === '1000'
        ? Response.json({ code: 'XX000', message: 'broken' }, { status: 400 })
        : serveFirstPage(input)
    )

    await expect(getAllConditions()).rejects.toMatchObject({ code: 'XX000' })
  })
})
