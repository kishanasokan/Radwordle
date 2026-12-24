// @vitest-environment jsdom
/**
 * A player whose browser lost its data gets the daily stats back, whichever page they open first and
 * whatever they do before the server answers. This runs the real recovery, player ID and storage code on
 * the real pages. Only the network is faked. featuredRecovery.test.tsx has the Featured Case's side.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import AboutPage from '@/app/about/page'
import ArchiveBrowser from '@/components/ArchiveBrowser'
import GamePage from '@/components/GamePage'
import StatsRecoveryProvider from '@/components/StatsRecoveryProvider'
import { getStatistics, saveStatistics, updateArchiveStatistics, updateGuessTimeStatistics, updateStatistics } from '@/lib/localStorage'
import type { Puzzle } from '@/lib/supabase'
import { addToPlayLog } from '@/lib/sync/playLog'
import { PLAYER_HASH } from '../fixtures/playerData'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
})
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}))
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }))

const TODAY = 359 // Wednesday, December 23, 2026
const TOAST = 'Your statistics have been restored!'

const onServer = (dayNumber: number, won = true) => ({ dayNumber, puzzleNumber: dayNumber + 1, won, guessCount: 2 })
const STATS = {
  gamesPlayed: 40, gamesWon: 39, currentStreak: 17, maxStreak: 22, guessDistribution: { 1: 10, 2: 29 }, lastPlayedDay: TODAY - 1,
}
const ANSWER = { ...STATS, gameStates: [onServer(TODAY - 2), onServer(TODAY - 1)] }

const puzzle: Puzzle = {
  id: 'puzzle-1', puzzle_number: 360, image_url: '/invented.png', answer: 'Invented answer', difficulty: 'Easy',
  is_active: true, status: 'active', last_shown_day: TODAY, hint_1: '1', hint_2: '2', hint_3: '3', hint_4: '4',
}
const game = (dayNumber: number, isArchive: boolean) => (
  <GamePage puzzle={puzzle} hints={[]} conditions={[]} dayNumber={dayNumber} isArchive={isArchive} newestCase={null} caseIntro={null} />
)

let answer: () => Response | Promise<Response>
let lookups: string[]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T15:00:00-05:00') })
  localStorage.clear()
  sessionStorage.clear()
  document.cookie = `radiordle_pid=${PLAYER_HASH}; path=/`
  indexedDB = new IDBFactory()
  lookups = []
  answer = () => Response.json(ANSWER)
  vi.stubGlobal('fetch', async (url: string) => {
    if (!String(url).startsWith('/api/player-stats')) return Response.json({ results: [] })
    lookups.push(url)
    return answer()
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

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 80)))
async function visit(page: ReactElement = game(TODAY, false)) {
  cleanup()
  // The page's effects run before the layout's, as on the site
  render(<>{page}<StatsRecoveryProvider /></>)
  await settle()
}
const savedId = () => localStorage.getItem('radiordle_player_hash')

/** What the game does when a daily is finished. */
function finishDaily(day: number, won: boolean, guessCount: number) {
  updateGuessTimeStatistics(10)
  updateStatistics(won, guessCount, day)
  addToPlayLog({ mode: 'daily', day, won, guessCount, finishedAt: Date.now(), seconds: 10 })
}

describe('a browser that kept only the backup of the ID', () => {
  it.each([
    ['the daily', game(TODAY, false)],
    ['an archive game', game(5, true)],
    ['the archive', <ArchiveBrowser key="archive" cases={[]} builtOn={TODAY} />],
    ['About', <AboutPage key="about" />],
  ])('gets the stats back when %s is opened first', async (_, page) => {
    await visit(page)
    expect(await screen.findByText(TOAST)).toBeInTheDocument()
    expect(getStatistics()).toEqual(STATS)
    expect(savedId()).toBe(PLAYER_HASH)

    sessionStorage.clear()
    await visit(page)
    expect(lookups).toEqual([`/api/player-stats?hash=${PLAYER_HASH}`])
  })

  it('gets them back when only IndexedDB still has the ID', async () => {
    localStorage.setItem('radiordle_player_hash', PLAYER_HASH)
    updateStatistics(true, 1, TODAY - 1)
    await visit(<p />)
    localStorage.clear()
    document.cookie = 'radiordle_pid=; max-age=0; path=/'
    await visit()
    expect(getStatistics()).toEqual(STATS)
    expect(savedId()).toBe(PLAYER_HASH)
  })
})

describe('what the player did since the loss', () => {
  /** Opens the daily, and lets the server answer only after `play`. */
  async function playBeforeTheAnswer(play: () => void, body: object = ANSWER) {
    let send = () => {}
    answer = () => new Promise((resolve) => (send = () => resolve(Response.json(body))))
    await visit()
    play()
    send()
    await settle()
  }

  it('a game that is not finished keeps its guess time', async () => {
    await playBeforeTheAnswer(() => updateGuessTimeStatistics(12.5))
    expect(getStatistics()).toEqual({ ...STATS, totalGuessTime: 12.5, totalGuessCount: 1 })
  })

  it('a win that the server didn’t have yet is added', async () => {
    await playBeforeTheAnswer(() => finishDaily(TODAY, true, 1))
    expect(getStatistics()).toEqual({
      gamesPlayed: 41, gamesWon: 40, currentStreak: 18, maxStreak: 22, guessDistribution: { 1: 11, 2: 29 },
      lastPlayedDay: TODAY, totalGuessTime: 10, totalGuessCount: 1,
    })
  })

  it('a loss that the server didn’t have yet ends the streak', async () => {
    await playBeforeTheAnswer(() => finishDaily(TODAY, false, 5))
    expect(getStatistics()).toMatchObject({ gamesPlayed: 41, gamesWon: 39, currentStreak: 0, maxStreak: 22 })
  })

  it('a win that the server already had counts once', async () => {
    const body = { ...ANSWER, gamesPlayed: 41, gamesWon: 40, currentStreak: 18, lastPlayedDay: TODAY, gameStates: [...ANSWER.gameStates, onServer(TODAY)] }
    await playBeforeTheAnswer(() => finishDaily(TODAY, true, 2), body)
    expect(getStatistics()).toMatchObject({ gamesPlayed: 41, gamesWon: 40, currentStreak: 18 })
  })

  it('an archive game stays out of the daily stats', async () => {
    await playBeforeTheAnswer(() => {
      updateArchiveStatistics(true, 1)
      addToPlayLog({ mode: 'archive', day: 5, won: true, guessCount: 1, finishedAt: Date.now(), seconds: 10 })
    })
    expect(getStatistics()).toEqual(STATS)
  })
})

describe('when the server can’t help', () => {
  it.each([429, 500])('answer %s: the next visit tries again, also after a new game', async (status) => {
    answer = () => new Response('{"error":""}', { status })
    await visit()
    await visit()
    expect(lookups).toHaveLength(1)
    expect(savedId()).toBeNull()

    finishDaily(TODAY, true, 1)
    sessionStorage.clear()
    answer = () => Response.json(ANSWER)
    await visit()
    expect(getStatistics()).toMatchObject({ gamesPlayed: 41, currentStreak: 18 })
    expect(savedId()).toBe(PLAYER_HASH)
  })

  it('offline: the next page tries again', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'))
    await visit()
    expect(savedId()).toBeNull()
    answer = () => Response.json(ANSWER)
    await visit()
    expect(getStatistics()).toEqual(STATS)
  })

  it('without results: the ID is put back, and it isn’t asked again', async () => {
    answer = () => new Response('{"error":""}', { status: 404 })
    await visit()
    expect(savedId()).toBe(PLAYER_HASH)
    expect(localStorage.getItem('radiordle_statistics')).toBeNull()
    sessionStorage.clear()
    await visit()
    expect(lookups).toHaveLength(1)
  })
})

it('stats that lost only their ID are never lowered', async () => {
  const own = { gamesPlayed: 60, gamesWon: 58, currentStreak: 41, maxStreak: 41, guessDistribution: { 2: 58 }, lastPlayedDay: TODAY - 1 }
  saveStatistics(own)
  await visit()
  expect(getStatistics()).toEqual(own)
  expect(savedId()).toBe(PLAYER_HASH)

  localStorage.removeItem('radiordle_player_hash')
  saveStatistics({ ...own, gamesPlayed: 38, gamesWon: 36 })
  await visit()
  expect(getStatistics()).toEqual({ ...STATS, currentStreak: 41, maxStreak: 41 })
})

it('a new player isn’t looked up on the daily, and gets an ID', async () => {
  document.cookie = 'radiordle_pid=; max-age=0; path=/'
  await visit()
  expect(lookups).toEqual([])
  expect(savedId()).toBeTruthy()
})
