// @vitest-environment jsdom
/**
 * Lost Featured Cases come back, and the daily's own recovery does what it did before. This runs the real
 * recovery of both on every page load. Only the server's answers are made up.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import StatsRecoveryProvider from '@/components/StatsRecoveryProvider'
import { getFeaturedGame, getFeaturedStatistics, saveFeaturedGame } from '@/lib/featuredStorage'
import { subscribeToSync } from '@/lib/sync/state'
import type { FeaturedPlayerResult } from '@/types/featured'
import { PLAYER_HASH, longTimePlayer, readPlayerData, savePlayerData, type PlayerData } from '../fixtures/playerData'

const TODAY = 359 // Wednesday, December 23, 2026
const DAILY_TOAST = 'Your statistics have been restored!'
const FEATURED_TOAST = 'Your Featured Case stats have been restored!'

/** Cases 1 to 3 came out on days 342, 349 and 356. */
const played = (case_number: number, won: boolean, guess_count: number, played_live = true): FeaturedPlayerResult => ({
  case_number,
  release_day: 342 + (case_number - 1) * 7,
  won,
  guess_count,
  played_live,
  played_at: '2026-12-23T12:00:00+00:00',
})
const RESULTS = [played(1, false, 6, false), played(2, true, 4), played(3, true, 2)]
const STATS = { played: 3, won: 2, distribution: [0, 1, 0, 1, 0, 0], weeklyStreak: 2, bestWeeklyStreak: 2, lastLiveSolvedRelease: 356 }

const DAILY_ANSWER = {
  gamesPlayed: 40, gamesWon: 39, currentStreak: 17, maxStreak: 22,
  guessDistribution: { 1: 10, 2: 9, 3: 10, 4: 5, 5: 5 }, lastPlayedDay: 358, gameStates: [],
}

/** What the server says, and what it was asked. */
let featuredAnswer: () => Response | Promise<Response>
let dailyAnswer: () => Response
let asked: string[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T15:00:00-05:00') })
  localStorage.clear()
  sessionStorage.clear()
  document.cookie = 'radiordle_pid=; max-age=0; path=/'
  indexedDB = new IDBFactory()
  asked = []
  featuredAnswer = () => Response.json({ results: RESULTS })
  dailyAnswer = () => Response.json(DAILY_ANSWER)
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    if (url.startsWith('/api/featured-stats')) return featuredAnswer()
    if (url.startsWith('/api/player-stats')) return dailyAnswer()
    return Response.json({ success: true })
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Loads a page. The recovery is on all of them. */
async function load() {
  cleanup()
  render(<StatsRecoveryProvider />)
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)))
}

const requests = (path: string) => asked.filter((url) => url.startsWith(path))
const featuredKeys = () => Object.keys(localStorage).filter((key) => key.startsWith('radiordle_featured')).sort()
function clearFeatured() {
  for (const key of featuredKeys()) localStorage.removeItem(key)
}

describe('a player who lost only the Featured Case data', () => {
  let daily: PlayerData
  beforeEach(async () => {
    daily = longTimePlayer(TODAY)
    await savePlayerData(daily)
  })

  it('gets the stats and the cases back, and keeps the daily data byte for byte', async () => {
    await load()
    expect(screen.getByRole('status')).toHaveTextContent(FEATURED_TOAST)
    expect(getFeaturedStatistics()).toEqual(STATS)
    expect(getFeaturedGame(1)).toMatchObject({ finished: true, won: false, releaseDay: 342 })
    expect(getFeaturedGame(3)?.guesses).toHaveLength(2)
    expect(await readPlayerData()).toEqual(daily)
    expect(asked).toEqual([`/api/featured-stats?hash=${PLAYER_HASH}`])
  })

  it('tells an open page, such as Save progress, only when cases came back', async () => {
    const onChange = vi.fn()
    const stop = subscribeToSync(onChange)
    await load()
    expect(onChange).toHaveBeenCalledTimes(1)
    clearFeatured()
    featuredAnswer = () => Response.json({ results: [] })
    await load()
    expect(onChange).toHaveBeenCalledTimes(1)
    stop()
  })

  it('gets them back again after another loss in the same visit', async () => {
    await load()
    clearFeatured()
    await load()
    expect(getFeaturedStatistics()).toEqual(STATS)

    // Also when some of the keys stayed behind
    localStorage.removeItem('radiordle_featured_statistics')
    localStorage.removeItem('radiordle_featured_case_2')
    await load()
    expect(getFeaturedStatistics()).toEqual(STATS)
  })

  it('is looked up once, whether there was something to restore or not', async () => {
    await load()
    await load()
    expect(asked).toHaveLength(1)

    clearFeatured()
    featuredAnswer = () => Response.json({ results: [] })
    await load()
    expect(screen.queryByRole('status')).toBeNull()
    expect(getFeaturedStatistics().played).toBe(0)
    sessionStorage.clear()
    await load()
    expect(asked).toHaveLength(2)
  })

  it('is asked for again on the next visit when the server refuses, and right away when offline', async () => {
    for (const status of [429, 500]) {
      asked = []
      sessionStorage.clear()
      featuredAnswer = () => new Response('{"error":""}', { status })
      await load()
      await load()
      expect(asked, String(status)).toHaveLength(1)
    }
    sessionStorage.clear()
    featuredAnswer = () => Promise.reject(new TypeError('Failed to fetch'))
    await load()
    expect(featuredKeys()).toEqual([])
    featuredAnswer = () => Response.json({ results: RESULTS })
    await load()
    expect(getFeaturedStatistics()).toEqual(STATS)
  })

  it('still gets the old cases when a new one was finished before the server could answer', async () => {
    featuredAnswer = () => new Response('', { status: 500 })
    await load()
    const right = { name: 'Right', result: 'correct' as const }
    saveFeaturedGame(3, { releaseDay: 356, guesses: [right], startedAt: 1, startedDay: 357, finished: true, won: true, slices: {} })
    expect(getFeaturedStatistics().played).toBe(1)

    sessionStorage.clear()
    featuredAnswer = () => Response.json({ results: RESULTS.slice(0, 2) })
    await load()
    expect(getFeaturedStatistics()).toEqual({ ...STATS, distribution: [1, 0, 0, 1, 0, 0] })
    expect(getFeaturedGame(3)?.guesses).toEqual([right])
  })

  it('an answer that makes no sense changes nothing', async () => {
    featuredAnswer = () => Response.json({ success: true })
    await load()
    expect(featuredKeys()).toEqual([])
  })
})

describe('a player whose browser cleared everything but the cookie', () => {
  /** What the daily's recovery leaves behind when the Featured Case has nothing to restore. */
  const DAILY_KEYS = { radiordle_player_hash: PLAYER_HASH, radiordle_statistics: expect.stringContaining('"currentStreak":17') }
  const dailyData = async () => (await readPlayerData()).localStorage

  beforeEach(() => {
    document.cookie = `radiordle_pid=${PLAYER_HASH}; path=/`
  })

  it('gets both back, with the one message the daily always showed', async () => {
    await load()
    expect(requests('/api/player-stats')).toEqual([`/api/player-stats?hash=${PLAYER_HASH}`])
    expect(await dailyData()).toEqual(DAILY_KEYS)
    expect(getFeaturedStatistics()).toEqual(STATS)
    expect(screen.getAllByRole('status').map((toast) => toast.textContent)).toEqual([DAILY_TOAST])
  })

  it.each<[string, () => Response | Promise<Response>]>([
    ['refuses', () => new Response('', { status: 500 })],
    ['can’t be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['never answers', () => new Promise(() => {})],
    ['has nothing', () => Response.json({ results: [] })],
  ])('gets the daily back as before when the Featured lookup %s', async (_, answer) => {
    featuredAnswer = answer
    await load()
    expect(await dailyData()).toEqual(DAILY_KEYS)
    expect(screen.getByRole('status')).toHaveTextContent(DAILY_TOAST)
  })

  it('gets the Featured Cases back when there were no dailies', async () => {
    dailyAnswer = () => new Response('{"error":""}', { status: 404 })
    await load()
    expect(localStorage.getItem('radiordle_statistics')).toBeNull()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(FEATURED_TOAST))
    expect(getFeaturedStatistics()).toEqual(STATS)
  })
})

it('a new player is not looked up, and gets no ID from it', async () => {
  await load()
  expect(asked).toEqual([])
  expect(Object.keys(localStorage)).toEqual([])
  expect(document.cookie).toBe('')
})
