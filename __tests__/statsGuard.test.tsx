// @vitest-environment jsdom
/**
 * The stats guard: no change may lose or alter what players already have.
 *
 * It runs the real pages and the real storage code on a long-time player's saved data, then compares
 * every existing key byte for byte. Only the network is faked. e2e/tests/stats-guard.spec.ts does the
 * same in a real browser. If this fails, the change is wrong, not the expected values: they are what
 * the live site does today.
 */
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import GamePage from '@/components/GamePage'
import FeaturedGame from '@/components/featured/FeaturedGame'
import ArchiveBrowser from '@/components/ArchiveBrowser'
import CookieConsent from '@/components/CookieConsent'
import StatsRecoveryProvider from '@/components/StatsRecoveryProvider'
import SyncProvider from '@/components/SyncProvider'
import AboutPage from '@/app/about/page'
import InstallPage from '@/app/install/page'
import PrivacyPage from '@/app/privacy/page'
import type { Puzzle } from '@/lib/supabase'
import { getHintsFromPuzzle } from '@/lib/supabase'
import { weekStart } from '@/lib/gameLogic'
import { releasedCases } from './fixtures/featured/cases'
import {
  ARCHIVE_LOST_DAY,
  ARCHIVE_UNFINISHED_DAY,
  ARCHIVE_WON_DAY,
  PLAYER_HASH,
  UNREADABLE_DAY,
  dayKey,
  longTimePlayer,
  readPlayerData,
  savePlayerData,
  type PlayerData,
} from './fixtures/playerData'

const { mockSubmitGameResult } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
  // On, but this player hasn't connected their devices. Then sync changes and sends nothing
  process.env.NEXT_PUBLIC_SYNC_ENABLED = 'true'
  return { mockSubmitGameResult: vi.fn() }
})

vi.mock('@/lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase')>()),
  submitGameResult: mockSubmitGameResult,
  getGlobalStats: vi.fn().mockResolvedValue(null),
  getPuzzleGuessDistribution: vi.fn().mockResolvedValue(null),
}))

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}))

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush, prefetch: vi.fn() }) }))

// Its canvas and downloads don't exist here
vi.mock('@/components/featured/PictureViewer', () => ({ default: () => null }))

const TODAY = 359
const NOW = new Date('2026-12-23T15:00:00-05:00') // day 359

const puzzle: Puzzle = {
  id: 'puzzle-1',
  puzzle_number: 360,
  image_url: '/invented.png',
  answer: 'Invented answer ',
  difficulty: 'Easy',
  is_active: true,
  status: 'active',
  last_shown_day: TODAY,
  hint_1: 'Hint 1',
  hint_2: 'Hint 2',
  hint_3: 'Hint 3',
  hint_4: 'Hint 4',
}

const archiveCases = releasedCases(TODAY).map((released) => ({ ...released, status: 'scheduled' as const }))

const conditions = ['Invented answer ', 'Fracture', 'Hernia', 'Edema', 'Abscess', 'Stenosis'].map((name, i) => ({
  id: String(i),
  name,
  category: '',
  aliases: null,
}))

const fetchMock = vi.fn()
const LOOKUP = `/api/featured-stats?hash=${PLAYER_HASH}`
const requests = () =>
  fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${new URL(url, 'http://localhost').pathname}`)
let seeded: PlayerData

beforeEach(async () => {
  // Only the clock is fixed, so timers and user-event run normally.
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  localStorage.clear()
  sessionStorage.clear()
  indexedDB = new IDBFactory()
  mockSubmitGameResult.mockReset().mockResolvedValue({ isFirstSolver: false })
  fetchMock.mockReset().mockImplementation(async (url) => Response.json(url === LOOKUP ? { results: [] } : { success: true }))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {}) // the unreadable day is reported on every read

  seeded = longTimePlayer(TODAY)
  await savePlayerData(seeded)
  expect(await readPlayerData()).toEqual(seeded)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Shows a page inside the parts that every page has, and waits for them to finish loading. */
async function visit(page: ReactElement) {
  cleanup()
  render(
    <>
      {page}
      <StatsRecoveryProvider />
      <SyncProvider />
      <CookieConsent />
    </>
  )
  // Covers the cookie banner's 100 ms delay and the reads of the identity database.
  await new Promise((resolve) => setTimeout(resolve, 150))
}

const newestCase = { case_number: 3, release_day: weekStart(TODAY) }
const caseIntro = { ...newestCase, strip: null }

const daily = (day = TODAY) => (
  <GamePage puzzle={puzzle} hints={getHintsFromPuzzle(puzzle)} conditions={conditions} dayNumber={day} isArchive={false} newestCase={newestCase} caseIntro={caseIntro} />
)
const archive = (day: number) => (
  <GamePage puzzle={puzzle} hints={getHintsFromPuzzle(puzzle)} conditions={conditions} dayNumber={day} isArchive={true} newestCase={newestCase} caseIntro={caseIntro} />
)

/** Makes one guess, `seconds` after the previous one. */
async function guess(name: string, seconds: number) {
  const user = userEvent.setup()
  vi.setSystemTime(Date.now() + seconds * 1000)
  await user.type(screen.getAllByPlaceholderText('Diagnosis...')[0], name)
  await user.keyboard('{Escape}{Enter}')
}

/** Every key that differs between two copies of the player's data, with its new value. */
function changes(before: PlayerData, after: PlayerData) {
  const { localStorage: oldValues, ...oldRest } = before
  const { localStorage: newValues, ...newRest } = after
  expect(newRest).toEqual(oldRest)
  expect(Object.keys(oldValues).filter((key) => !(key in newValues))).toEqual([])
  return Object.fromEntries(Object.entries(newValues).filter(([key, value]) => oldValues[key] !== value))
}

// The first test opens every page. That takes 3 to 6 seconds, depending on what else the computer does
describe('stats guard', { timeout: 20_000 }, () => {
  it('opening every page and popup changes nothing', async () => {
    const user = userEvent.setup()
    const openAndClose = async (open: HTMLElement, title: RegExp | string, close: string | RegExp) => {
      await user.click(open)
      const dialog = await screen.findByRole('dialog', { name: title })
      await user.click(within(dialog).getByRole('button', { name: close }))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull())
    }

    await visit(daily())
    await openAndClose(screen.getAllByRole('button', { name: 'Stats' })[0], 'Your statistics', 'Close')
    await openAndClose(screen.getAllByRole('button', { name: 'Feedback' })[0], 'Send feedback', 'Cancel')
    await openAndClose(screen.getByRole('button', { name: 'Click to zoom image' }), 'Zoomed image view', 'Close')
    await user.click(screen.getByRole('button', { name: 'Menu' }))

    await visit(archive(ARCHIVE_UNFINISHED_DAY))
    for (const finished of [archive(ARCHIVE_WON_DAY), archive(ARCHIVE_LOST_DAY), daily(TODAY - 1)]) {
      await visit(finished)
      await user.click(within(screen.getByRole('dialog', { name: 'Game results' })).getByRole('button', { name: 'Close' }))
      await openAndClose(screen.getAllByRole('button', { name: 'View Results' })[0], 'Game results', 'Close')
    }
    await visit(archive(UNREADABLE_DAY))
    await visit(<ArchiveBrowser cases={archiveCases} builtOn={TODAY} />)

    await visit(<AboutPage />)
    await openAndClose(screen.getByRole('button', { name: 'Send Feedback' }), 'Send feedback', 'Cancel')
    for (const name of [/Privacy Policy/, /Terms of Service/]) {
      await user.click(screen.getByRole('button', { name }))
      await user.click(screen.getByRole('button', { name: 'Close' }))
    }
    await visit(<PrivacyPage />)
    await visit(<InstallPage />)

    expect(await readPlayerData()).toEqual(seeded)
    expect(mockSubmitGameResult).not.toHaveBeenCalled()
    // Stats recovery must stay idle when there are stats. Featured Cases are looked up once, because the
    // device can't tell whether they were lost or never played. The archive reads its organ systems, once
    expect(requests()).toEqual(['GET /api/featured-stats', 'GET /rest/v1/rpc/archive_systems'])
  })

  it('a daily win changes only the daily stats and that day', async () => {
    await visit(daily())
    await guess('Fracture', 12.5)
    await guess('Hernia', 3)
    await guess('Invented answer', 4.25)
    await screen.findByRole('dialog', { name: 'Game results' })
    await waitFor(() => expect(localStorage.getItem(dayKey(TODAY))).toContain('isFirstSolver'))

    const afterWin = await readPlayerData()
    expect(changes(seeded, afterWin)).toEqual({
      radiordle_statistics:
        '{"gamesPlayed":41,"gamesWon":40,"currentStreak":18,"maxStreak":22,' +
        '"guessDistribution":{"1":10,"2":9,"3":11,"4":5,"5":5},' +
        '"lastPlayedDay":359,"totalGuessTime":3147.232,"totalGuessCount":120}',
      [dayKey(TODAY)]:
        '{"dayNumber":359,"guesses":["Fracture","Hernia","Invented answer "],' +
        '"guessResults":["incorrect","incorrect","correct"],"revealedHints":2,"isComplete":true,"isWon":true,' +
        '"hasPartialMatch":false,"isFirstSolver":false}',
    })
    expect(mockSubmitGameResult.mock.calls).toEqual([
      [
        {
          puzzle_number: 360,
          won: true,
          guess_count: 3,
          hints_used: 2,
          guesses: ['Fracture', 'Hernia', 'Invented answer '],
          player_hash: PLAYER_HASH,
          solve_time_seconds: 19.75,
        },
      ],
    ])

    await visit(daily())
    await visit(<ArchiveBrowser cases={archiveCases} builtOn={TODAY} />)
    expect(await readPlayerData()).toEqual(afterWin)
    expect(mockSubmitGameResult).toHaveBeenCalledTimes(1)
  })

  it('a daily loss resets the streak, keeps the best streak and changes nothing else', async () => {
    await visit(daily())
    for (const name of ['Fracture', 'Hernia', 'Edema', 'Abscess', 'Stenosis']) await guess(name, 2)
    await screen.findByRole('dialog', { name: 'Game results' })

    const afterLoss = await readPlayerData()
    expect(changes(seeded, afterLoss)).toEqual({
      radiordle_statistics:
        '{"gamesPlayed":41,"gamesWon":39,"currentStreak":0,"maxStreak":22,' +
        '"guessDistribution":{"1":10,"2":9,"3":10,"4":5,"5":5},' +
        '"lastPlayedDay":359,"totalGuessTime":3137.482,"totalGuessCount":122}',
      [dayKey(TODAY)]:
        '{"dayNumber":359,"guesses":["Fracture","Hernia","Edema","Abscess","Stenosis"],' +
        '"guessResults":["incorrect","incorrect","incorrect","incorrect","incorrect"],"revealedHints":4,' +
        '"isComplete":true,"isWon":false,"hasPartialMatch":false}',
    })
    expect(mockSubmitGameResult.mock.calls).toEqual([
      [
        {
          puzzle_number: 360,
          won: false,
          guess_count: 5,
          hints_used: 4,
          guesses: ['Fracture', 'Hernia', 'Edema', 'Abscess', 'Stenosis'],
          player_hash: PLAYER_HASH,
        },
      ],
    ])

    await visit(daily())
    expect(await readPlayerData()).toEqual(afterLoss)
  })

  it('an unfinished daily is saved after each guess and picked up after a reload', async () => {
    await visit(daily())
    await guess('Fracture', 6)
    const midGame = await readPlayerData()
    expect(changes(seeded, midGame)).toEqual({
      // Only the guess time moves until the game is finished.
      radiordle_statistics: seeded.localStorage.radiordle_statistics
        .replace('3127.482', '3133.482')
        .replace('"totalGuessCount":117', '"totalGuessCount":118'),
      [dayKey(TODAY)]:
        '{"dayNumber":359,"guesses":["Fracture"],"guessResults":["incorrect"],"revealedHints":1,' +
        '"isComplete":false,"isWon":false,"hasPartialMatch":false}',
    })

    await visit(daily())
    expect(screen.getAllByText('Guess 2 / 5').length).toBeGreaterThan(0)
    expect(await readPlayerData()).toEqual(midGame)
  })

  it('an archive win never touches the daily counts or streak', async () => {
    const day = 9
    await visit(archive(day))
    await guess('Invented answer', 8)
    await screen.findByRole('dialog', { name: 'Game results' })
    await waitFor(() => expect(localStorage.getItem(dayKey(day))).toContain('isFirstSolver'))

    expect(changes(seeded, await readPlayerData())).toEqual({
      radiordle_archive_statistics: '{"gamesPlayed":3,"gamesWon":2,"guessDistribution":{"1":1,"2":1}}',
      // The live site adds archive guesses to the average guess time. Nothing else here may move.
      radiordle_statistics: seeded.localStorage.radiordle_statistics
        .replace('3127.482', '3135.482')
        .replace('"totalGuessCount":117', '"totalGuessCount":118'),
      [dayKey(day)]:
        '{"dayNumber":9,"guesses":["Invented answer "],"guessResults":["correct"],"revealedHints":0,' +
        '"isComplete":true,"isWon":true,"hasPartialMatch":false,"isFirstSolver":false}',
    })
  })

  it('finishing a half-played archive game keeps its earlier guesses', async () => {
    await visit(archive(ARCHIVE_UNFINISHED_DAY))
    for (const name of ['Fracture', 'Hernia', 'Edema']) await guess(name, 1)
    await screen.findByRole('dialog', { name: 'Game results' })

    expect(changes(seeded, await readPlayerData())).toEqual({
      radiordle_archive_statistics: '{"gamesPlayed":3,"gamesWon":1,"guessDistribution":{"2":1}}',
      radiordle_statistics: seeded.localStorage.radiordle_statistics
        .replace('3127.482', '3130.482')
        .replace('"totalGuessCount":117', '"totalGuessCount":120'),
      [dayKey(ARCHIVE_UNFINISHED_DAY)]:
        '{"dayNumber":7,"guesses":["Earlier guess 1","Earlier guess 2","Fracture","Hernia","Edema"],' +
        '"guessResults":["incorrect","partial","incorrect","incorrect","incorrect"],"revealedHints":4,' +
        '"isComplete":true,"isWon":false,"hasPartialMatch":true}',
    })
  })

  it('going to the Featured Case, in the middle of a game or from the results card, and back changes nothing', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const user = userEvent.setup()
    await visit(daily())
    await guess('Fracture', 6)
    const midGame = await readPlayerData()
    await user.click(screen.getByRole('button', { name: 'Mode, new Featured Case' }))
    await user.click(screen.getAllByRole('link', { name: 'Featured Case, not played yet' })[0])
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/featured'))
    expect(await readPlayerData()).toEqual(midGame)

    mockPush.mockClear()
    await visit(archive(ARCHIVE_WON_DAY))
    await user.click(within(screen.getByRole('dialog', { name: 'Game results' })).getByRole('link', { name: 'Featured Case, not played yet' }))
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/featured'))
    expect(await readPlayerData()).toEqual(midGame)

    await visit(<FeaturedGame featuredCase={releasedCases(TODAY)[0]} conditions={conditions} />)
    await user.click(screen.getAllByRole('link', { name: 'Daily puzzle' })[0])
    await waitFor(() => expect(mockPush).toHaveBeenLastCalledWith('/'))
    expect(await readPlayerData()).toEqual(midGame)
    expect(mockSubmitGameResult).not.toHaveBeenCalled()
  })

  it('the popups about the Featured Case change nothing the daily has, and stay off archive days', async () => {
    const user = userEvent.setup()
    const closeResults = async () => user.click(within(screen.getByRole('dialog', { name: 'Game results' })).getByRole('button', { name: 'Close' }))
    const noPopup = async () => {
      await new Promise((resolve) => setTimeout(resolve, 700))
      expect(screen.queryByRole('dialog')).toBeNull()
    }
    await visit(archive(ARCHIVE_WON_DAY))
    await closeResults()
    await noPopup()

    await visit(daily())
    await guess('Invented answer', 6)
    await screen.findByRole('dialog', { name: 'Game results' })
    await waitFor(() => expect(localStorage.getItem(dayKey(TODAY))).toContain('isFirstSolver'))
    const finished = await readPlayerData()

    await closeResults()
    const feature = await screen.findByRole('dialog', { name: 'Radiopaedia Featured Case' })
    await user.click(within(feature).getByRole('button', { name: 'Not now' }))
    await noPopup()

    localStorage.setItem('radiordle_featured_prompts', '{"featureSeen":true,"lastReminderCase":2,"remindersOff":false}')
    await visit(daily())
    await closeResults()
    const reminder = await screen.findByRole('dialog', { name: 'This week’s Featured Case is here' })
    await user.click(within(reminder).getByRole('button', { name: 'Turn off weekly reminders' }))
    await user.click(within(reminder).getByRole('button', { name: 'Not now' }))
    expect(localStorage.getItem('radiordle_featured_prompts')).toBe('{"featureSeen":true,"lastReminderCase":3,"remindersOff":true}')
    expect(await readPlayerData()).toEqual(finished)
    expect(mockSubmitGameResult).toHaveBeenCalledOnce()
  })

  it('a Featured Case, won, lost, half played or reopened, changes nothing the daily has', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    fetchMock.mockImplementation(async (url, init) =>
      init?.method === 'POST' ? new Response(null, { status: 201 }) : Response.json(url === LOOKUP ? { results: [] } : [])
    )
    const [thisWeek, lastWeek, older] = releasedCases(TODAY)
    const listed = [...conditions, { ...conditions[0], id: 'featured', name: thisWeek.answer }, { ...conditions[0], id: 'sixth', name: 'Tumor' }]
    const featured = (featuredCase: typeof thisWeek) => <FeaturedGame featuredCase={featuredCase} conditions={listed} />
    const wrong = ['Fracture', 'Hernia', 'Edema', 'Abscess', 'Stenosis', 'Tumor']

    await visit(featured(thisWeek))
    await guess('Fracture', 5)
    await guess(thisWeek.answer, 5)
    await screen.findByRole('dialog', { name: 'Featured Case results' })
    await visit(featured(lastWeek))
    for (const name of wrong) await guess(name, 1)
    await screen.findByRole('dialog', { name: 'Featured Case results' })
    await visit(featured(older))
    await guess('Fracture', 5)
    for (const each of [thisWeek, lastWeek, older]) await visit(featured(each))

    expect(await readPlayerData()).toEqual(seeded)
    expect(Object.keys(localStorage).filter((key) => key.includes('featured')).sort()).toEqual([
      'radiordle_featured_case_1', 'radiordle_featured_case_2', 'radiordle_featured_case_3', 'radiordle_featured_looked_up',
      'radiordle_featured_statistics',
    ])

    // Only its own table is written, once per finished case, with the player's existing ID
    expect(mockSubmitGameResult).not.toHaveBeenCalled()
    const sent = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(sent.map(([url]) => new URL(url).pathname)).toEqual(['/rest/v1/featured_results', '/rest/v1/featured_results'])
    expect(sent.map(([, init]) => JSON.parse(init.body))).toMatchObject([
      { case_number: 3, won: true, played_live: true, player_hash: PLAYER_HASH },
      { case_number: 2, won: false, played_live: false, player_hash: PLAYER_HASH },
    ])
  })

  it('putting back lost Featured Cases, and looking at their stats, changes nothing the daily has', async () => {
    const results = releasedCases(TODAY).map(({ case_number, release_day }) => (
      { case_number, release_day, won: case_number > 1, guess_count: case_number > 1 ? 2 : 6, played_live: true, played_at: '2026-12-22T12:00:00Z' }
    ))
    fetchMock.mockImplementation(async (url) => Response.json(url === LOOKUP ? { results } : []))
    await visit(daily())
    expect(screen.getByText('Your Featured Case stats have been restored!')).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: 'Stats' })[0])
    const popup = within(await screen.findByRole('dialog', { name: 'Your statistics' }))
    expect(popup.getByText('Max Streak').previousElementSibling).toHaveTextContent('22')
    await user.click(popup.getByRole('button', { name: 'Featured Case' }))
    expect(popup.getByText('Weekly streak').previousElementSibling).toHaveTextContent('2')
    await user.click(popup.getByRole('button', { name: 'Close' }))
    await visit(<ArchiveBrowser cases={archiveCases} builtOn={TODAY} />)

    expect(await readPlayerData()).toEqual(seeded)
    expect(requests().filter((request) => request.includes('/api/'))).toEqual(['GET /api/featured-stats'])
    expect(mockSubmitGameResult).not.toHaveBeenCalled()
  })
})
