import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
})

import { getArchiveCases, getCaseByNumber, getCaseIntro, getCaseStats, getLatestCase, getLiveCase, getNewestCase, submitFeaturedResult } from '@/lib/featured'
import { describePictures } from '@/lib/featuredImages'
import type { FeaturedResultInput, FeaturedSeries } from '@/types/featured'

const SUNDAY = 342 // December 6, 2026

const row = (case_number: number, release_day: number, status = 'scheduled') => ({
  id: `id-${case_number}`,
  case_number,
  release_day,
  status,
  answer: 'Invented diagnosis',
  clue_vignette: 'narrow',
  vignette_broad: 'The broad one',
  vignette_narrow: 'The narrow one',
  series: [],
  hints: [],
  lab_panels: [],
})

type Row = Record<string, unknown>

/** What the fake database holds, and what it says to a new result. */
let tables: Record<string, Row[]>
let insertAnswer: () => Response
let requests: { method: string; url: URL; body: Row | null }[]

/** Applies the filters the code asks for, on the main table only. */
function matches(item: Row, params: URLSearchParams) {
  return [...params].every(([column, filter]) => {
    if (['select', 'order', 'limit'].includes(column) || column.includes('.')) return true
    const [, operator, value] = filter.match(/^(\w+)\.(.*)$/)!
    if (operator === 'eq') return String(item[column]) === value
    if (operator === 'lte') return Number(item[column]) <= Number(value)
    if (operator === 'in') return value.slice(1, -1).split(',').includes(String(item[column]))
    throw new Error(`Unknown filter ${column}=${filter}`)
  })
}

beforeEach(() => {
  tables = {
    featured_cases: [row(1, SUNDAY - 7), row(2, SUNDAY), row(3, SUNDAY + 7), row(4, SUNDAY - 14, 'draft')],
    featured_stats_by_case: [{ case_number: 1, times_played: 3, wins: 2 }],
    featured_guess_distribution_by_case: [
      { case_number: 1, guess_count: 2, wins: 1 },
      { case_number: 1, guess_count: 4, wins: 1 },
    ],
  }
  insertAnswer = () => new Response(null, { status: 201 })
  requests = []

  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null })
    if (method === 'POST') return insertAnswer()
    const table = tables[url.pathname.replace('/rest/v1/', '')]
    if (!table) return Response.json({ code: '42501', message: 'permission denied' }, { status: 401 })
    const found = table.filter((item) => matches(item, url.searchParams))
    if (url.searchParams.get('order') === 'release_day.desc') found.sort((a, b) => Number(b.release_day) - Number(a.release_day))
    return Response.json(found.slice(0, Number(url.searchParams.get('limit') ?? found.length)))
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('reading cases', () => {
  it('shows a case from its Sunday on, and not a day before', async () => {
    expect((await getLiveCase(SUNDAY - 1))?.case_number).toBe(1)
    expect(await getCaseByNumber(2, SUNDAY - 1)).toBeNull()

    expect((await getLiveCase(SUNDAY))?.case_number).toBe(2)
    expect((await getCaseByNumber(2, SUNDAY))?.case_number).toBe(2)
    expect((await getLiveCase(SUNDAY + 6))?.case_number).toBe(2)
  })

  it('has no live case when nothing came out on the latest Sunday', async () => {
    tables.featured_cases = [row(1, SUNDAY - 7)]
    expect(await getLiveCase(SUNDAY)).toBeNull()
    expect((await getCaseByNumber(1, SUNDAY))?.case_number).toBe(1)
  })

  it('falls back to the newest case that is out', async () => {
    expect((await getLatestCase(SUNDAY + 6))?.case_number).toBe(2)
    tables.featured_cases = [row(1, SUNDAY - 14), row(2, SUNDAY - 7), row(3, SUNDAY + 7), row(4, SUNDAY, 'draft')]
    expect((await getLatestCase(SUNDAY))?.case_number).toBe(2)
    expect(await getLatestCase(SUNDAY - 15)).toBeNull()
  })

  it('never shows a draft', async () => {
    expect(await getLiveCase(SUNDAY - 14)).toBeNull()
    expect(await getCaseByNumber(4, SUNDAY)).toBeNull()
  })

  it('returns the chosen vignette as the clue and not the other one', async () => {
    const found = await getCaseByNumber(1, SUNDAY)
    expect(found?.clue).toBe('The narrow one')
    expect(JSON.stringify(found)).not.toContain('The broad one')

    tables.featured_cases[0].clue_vignette = 'broad'
    expect((await getCaseByNumber(1, SUNDAY))?.clue).toBe('The broad one')
  })

  it('never asks for unused hints or the fields meant for the editor', async () => {
    await getLiveCase(SUNDAY)
    const { searchParams } = requests[0].url
    expect(searchParams.get('hints.stage_order')).toBe('not.is.null')
    expect(searchParams.get('select')).not.toMatch(/origin|editor_notes|radiopaedia_title|source_title|storage_token|reviewed_at|\*/)
  })

  it('lists released cases in the archive without their answers', async () => {
    const archive = await getArchiveCases(SUNDAY)
    expect(archive.map((c) => c.case_number)).toEqual([2, 1])
    expect(requests[0].url.searchParams.get('select')).toBe('case_number,release_day,status')
    expect(requests[0].url.searchParams.get('order')).toBe('release_day.desc')
  })

  it('tells the daily pages only the number and Sunday of the newest case that is out', async () => {
    expect(await getNewestCase(SUNDAY)).toEqual({ case_number: 2, release_day: SUNDAY })
    expect(await getNewestCase(SUNDAY - 1)).toEqual({ case_number: 1, release_day: SUNDAY - 7 })
    expect(await getNewestCase(SUNDAY - 20)).toBeNull()
  })

  it('never stops a daily page from opening', async () => {
    delete tables.featured_cases
    expect(await getNewestCase(SUNDAY)).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await getNewestCase(SUNDAY)).toBeNull()
  })

  it('reports a database problem instead of showing "no case"', async () => {
    delete tables.featured_cases
    await expect(getLiveCase(SUNDAY)).rejects.toMatchObject({ code: '42501' })
    await expect(getArchiveCases(SUNDAY)).rejects.toMatchObject({ code: '42501' })
  })
})

const picture = (label: string, kind: FeaturedSeries['kind'], stage_order = 0, slice_count = 1) => ({ label, kind, stage_order, slice_count })

describe('the introduction for the popups', () => {
  it('has the pictures open from the start and nothing about the rest', async () => {
    Object.assign(tables.featured_cases[1], {
      preview_path: 'featured/c002-abc123/preview-v1.webp',
      series: [picture('X-ray Frontal', 'single'), picture('CT Axial C+', 'stack', 0, 120), picture('MRI Axial T2', 'stack', 2, 30)],
    })
    expect(await getCaseIntro(SUNDAY + 6)).toEqual({
      case_number: 2,
      release_day: SUNDAY,
      pictures: 'an X-ray and a CT series',
      strip: { url: 'https://images.radiordle.org/featured/c002-abc123/preview-v1.webp', label: 'CT Axial C+', sliceCount: 120 },
    })
    expect(requests[0].url.searchParams.get('select')).not.toMatch(/answer|vignette|citation|author|\*/)
  })

  it('needs no strip', async () => {
    expect(await getCaseIntro(SUNDAY)).toMatchObject({ case_number: 2, strip: null })
  })

  it('is only there for a case of this week, and never stops the daily page from opening', async () => {
    tables.featured_cases = [row(1, SUNDAY - 7), row(2, SUNDAY, 'draft')]
    expect(await getCaseIntro(SUNDAY)).toBeNull()
    delete tables.featured_cases
    expect(await getCaseIntro(SUNDAY)).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await getCaseIntro(SUNDAY)).toBeNull()
  })
})

describe('describePictures', () => {
  it('counts the pictures of each kind', () => {
    const xray = picture('X-ray Frontal', 'single')
    const ct = picture('CT Axial C+ portal venous phase', 'stack')
    const mri = picture('MRI Axial T2', 'stack')
    expect(describePictures([xray])).toBe('an X-ray')
    expect(describePictures([xray, xray])).toBe('two X-rays')
    expect(describePictures([ct])).toBe('a CT series')
    expect(describePictures([xray, ct, ct])).toBe('an X-ray and two CT series')
    expect(describePictures([ct, mri, xray])).toBe('a CT series, an MRI series, and an X-ray')
    expect(describePictures([mri, mri, mri])).toBe('three MRI series')
    expect(describePictures([picture('Ultrasound Transverse', 'single'), picture('Fluoroscopy Frontal', 'single')])).toBe(
      'an ultrasound image and a fluoroscopy image'
    )
    expect(describePictures([picture('10x H&E', 'pathology'), picture('Laparotomy', 'gross')])).toBe('a pathology slide and a specimen photo')
  })

  it('gives nothing away: no locked picture, and no label that says what is in it', () => {
    expect(describePictures([picture('X-ray Frontal', 'single'), picture('CT Axial', 'stack', 1)])).toBe('an X-ray')
    expect(describePictures([picture('Ulcer on the duodenal wall', 'single'), picture('Something moving', 'stack')])).toBe(
      'an image and an image series'
    )
  })
})

describe('getCaseStats', () => {
  it('returns the counts for one case', async () => {
    expect(await getCaseStats(1)).toEqual({ timesPlayed: 3, wins: 2, guessDistribution: { 2: 1, 4: 1 } })
  })

  it('tells "nobody has played yet" apart from "can’t be read"', async () => {
    expect(await getCaseStats(2)).toEqual({ timesPlayed: 0, wins: 0, guessDistribution: {} })
    delete tables.featured_stats_by_case
    expect(await getCaseStats(2)).toBeNull()
  })
})

describe('submitFeaturedResult', () => {
  const result: FeaturedResultInput = {
    case_id: 'id-2',
    case_number: 2,
    won: true,
    guess_count: 2,
    stages_unlocked: 1,
    guesses: ['Wrong', 'Right'],
    player_hash: 'made-up-player-hash',
    played_live: true,
    time_to_complete_seconds: 61.6,
  }
  const sent = () => requests.filter((r) => r.method !== 'GET')

  it.each([true, false])('saves the result with played_live = %s', async (played_live) => {
    expect(await submitFeaturedResult({ ...result, played_live })).toEqual({ saved: true, isFirstSolver: true })
    expect(sent()).toHaveLength(1)
    expect(sent()[0].url.pathname).toBe('/rest/v1/featured_results')
    expect(sent()[0].body).toEqual({ ...result, played_live, time_to_complete_seconds: 62, is_first_solver: true })
  })

  it('doesn’t ask for the saved row back, because results can’t be read', async () => {
    await submitFeaturedResult(result)
    expect(sent()[0].url.searchParams.has('select')).toBe(false)
  })

  it('counts a result that is already saved as saved', async () => {
    insertAnswer = () => Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 })
    expect(await submitFeaturedResult(result)).toEqual({ saved: true, isFirstSolver: false })
    expect(console.error).not.toHaveBeenCalled()
  })

  it('says when a result wasn’t saved, without throwing', async () => {
    insertAnswer = () => Response.json({ code: '42501', message: 'not released' }, { status: 401 })
    expect(await submitFeaturedResult(result)).toEqual({ saved: false, isFirstSolver: false })

    insertAnswer = () => { throw new TypeError('offline') }
    expect(await submitFeaturedResult(result)).toEqual({ saved: false, isFirstSolver: false })
  })

  it('is the first solver only for a win, when nobody has won yet', async () => {
    expect((await submitFeaturedResult({ ...result, won: false })).isFirstSolver).toBe(false)
    expect((await submitFeaturedResult({ ...result, case_number: 1 })).isFirstSolver).toBe(false)

    delete tables.featured_stats_by_case // can't tell, so don't claim it
    expect((await submitFeaturedResult(result)).isFirstSolver).toBe(false)
  })

  it('uses only the featured tables', async () => {
    await submitFeaturedResult(result)
    await getLiveCase(SUNDAY)
    await getArchiveCases(SUNDAY)
    expect(requests.filter((r) => !r.url.pathname.startsWith('/rest/v1/featured_'))).toEqual([])
  })
})

describe('invented cases (FEATURED_FIXTURES=1)', () => {
  beforeEach(() => vi.stubEnv('FEATURED_FIXTURES', '1'))

  it('answers without a database, for any day', async () => {
    for (const today of [SUNDAY - 1, SUNDAY, SUNDAY + 1, SUNDAY + 100]) {
      expect((await getLiveCase(today))?.case_number).toBe(3)
      expect((await getCaseByNumber(1, today))?.case_number).toBe(1)
      expect(await getCaseByNumber(4, today)).toBeNull() // next Sunday's
      expect((await getArchiveCases(today)).map((c) => c.case_number)).toEqual([3, 2, 1])
    }
    expect((await getCaseStats(3))?.timesPlayed).toBe(100)
    expect(requests).toEqual([])
  })

  it('is ignored in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect((await getLiveCase(SUNDAY))?.case_number).toBe(2)
    expect(requests).toHaveLength(1)
  })
})
