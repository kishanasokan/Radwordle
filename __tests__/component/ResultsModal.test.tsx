// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ResultsModal from '@/components/ResultsModal'
import StatsModal from '@/components/StatsModal'
import { getDayNumber } from '@/lib/gameLogic'
import { loadDaySystems, setChosenSystem } from '@/lib/archiveSystems'
import { getStatistics } from '@/lib/localStorage'
import { longTimePlayer } from '../fixtures/playerData'

const { mockGetGlobalStats, mockGetPuzzleGuessDistribution } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
  return { mockGetGlobalStats: vi.fn(), mockGetPuzzleGuessDistribution: vi.fn() }
})

vi.mock('@/lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase')>()),
  getGlobalStats: mockGetGlobalStats,
  getPuzzleGuessDistribution: mockGetPuzzleGuessDistribution,
}))

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }))

const LEARN_LINK = 'https://example.com/articles/invented-answer?lang=us#images'

const props = {
  isWon: true,
  guessCount: 3,
  guesses: ['Fracture', 'Invented other thing', 'Invented answer '],
  correctAnswer: 'Invented answer ',
  citation: 'Case courtesy of Invented Author',
  learnLink: LEARN_LINK,
  description: 'An invented condition.',
  dayNumber: 359,
  puzzleNumber: 360,
  isArchive: false,
  onClose: vi.fn(),
  onCopied: vi.fn(),
}
const lost = { ...props, isWon: false, guessCount: 5, guesses: ['Fracture', 'Hernia', 'Edema', 'Abscess', 'Stenosis'] }

/** The number shown with a label, such as "Played". */
const number = (label: string) => screen.getByText(label).previousElementSibling?.textContent

const DISTRIBUTION = { 1: 20, 2: 30, 3: 15, 4: 7, 5: 3 }

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('radiordle_statistics', longTimePlayer(359).localStorage.radiordle_statistics)
  mockGetGlobalStats.mockResolvedValue({ guessDistribution: DISTRIBUTION })
  mockGetPuzzleGuessDistribution.mockResolvedValue({ distribution: DISTRIBUTION, totalAttempts: 100 })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('ResultsModal', () => {
  it('keeps the saved results of a game whose answer was renamed later', () => {
    const renamed = { ...props, guesses: ['Bone lesion', 'Invented answer on bone scan'], correctAnswer: 'Invented answer' }
    render(<ResultsModal {...renamed} guessResults={['partial', 'correct']} />)
    expect(screen.getByRole('img', { name: 'Your guesses: close, correct' })).toBeInTheDocument()
  })

  it("shows the player's numbers exactly as they are saved", async () => {
    render(<ResultsModal {...props} />)
    expect(number('Played')).toBe('40')
    expect(number('Win %')).toBe('98')
    expect(number('Streak')).toBe('17')
    expect(number('Max Streak')).toBe('22')
    expect(number('Win Rate')).toBe('98%')
    expect(number('Avg Guess #')).toBe('2.6')
    expect(number('Avg Time')).toBe('26.7s')
    await waitFor(() => expect(screen.getByText(/^You beat/)).toHaveTextContent('You beat 35% of players on this puzzle'))
    expect(screen.getByText('Top 65%')).toBeInTheDocument()
  })

  it('keeps the citation, and opens the text about the condition only when asked', async () => {
    render(<ResultsModal {...props} />)
    expect(screen.getByText('Case courtesy of Invented Author')).toBeInTheDocument()
    const about = screen.getByRole('button', { name: 'About this condition' })
    expect(about).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('An invented condition.')).toBeNull()
    await userEvent.click(about)
    expect(about).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('An invented condition.')).toBeInTheDocument()
  })

  it("Learn More leads to the puzzle's own link, unchanged, in a new tab", () => {
    render(<ResultsModal {...props} />)
    const link = screen.getByRole('link', { name: 'Learn More' })
    expect(link.getAttribute('href')).toBe(LEARN_LINK)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('leaves out what a puzzle does not have', () => {
    render(<ResultsModal {...props} citation={null} description={null} learnLink="not a link" />)
    expect(screen.queryByRole('link', { name: 'Learn More' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'About this condition' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
  })

  it("compares with this puzzle's players only, and never asks for the totals of all puzzles", async () => {
    render(<ResultsModal {...props} />)
    expect(await screen.findByText(/^You beat/)).toBeInTheDocument()
    cleanup()
    render(<ResultsModal {...lost} />)
    expect(mockGetGlobalStats).not.toHaveBeenCalled()
  })

  it('says it is loading until the comparison is answered, and stops when there is none', async () => {
    let answer: (result: null) => void = () => {}
    mockGetPuzzleGuessDistribution.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    render(<ResultsModal {...props} />)
    expect(screen.getByText('Loading stats...')).toBeInTheDocument()
    answer(null)
    expect(await screen.findByText('Not enough data yet')).toBeInTheDocument()
  })

  it('a loss has no comparison, as before', () => {
    render(<ResultsModal {...lost} />)
    expect(screen.getByRole('heading', { name: /Game Over/ })).toBeInTheDocument()
    expect(screen.queryByText('How You Compare')).toBeNull()
    expect(mockGetPuzzleGuessDistribution).not.toHaveBeenCalled()
  })

  it('says how each guess did to screen readers', () => {
    render(<ResultsModal {...props} />)
    expect(screen.getByRole('img', { name: 'Your guesses: incorrect, close, correct' })).toBeInTheDocument()
  })

  it.each([
    ['a daily win', props, '🩻 Radiordle Day 360 3/5\n🟥🟨🟩⬛⬛\nhttps://radiordle.org'],
    ['an archive loss', { ...lost, isArchive: true }, '🩻 Radiordle Archive Day 360 X/5\n🟥🟥🟥🟥🟥\nhttps://radiordle.org'],
  ])('copies and shares the same text as before for %s', async (_, game, text) => {
    const user = userEvent.setup()
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })

    render(<ResultsModal {...game} />)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith(text)
    expect(props.onCopied).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Share' }))
    expect(share).toHaveBeenCalledWith({ title: 'Radiordle', text })

    Reflect.deleteProperty(navigator, 'share')
  })

  it('ends with the way to the archive, and to the Featured Case once one is out', async () => {
    const onClick = vi.fn((event: React.MouseEvent) => event.preventDefault())
    render(<ResultsModal {...props} featuredLink={{ href: '/featured', prefetch: false, onClick }} />)
    const links = screen.getAllByRole('link').slice(-2)
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Featured Case', '/featured'],
      ['Archive', '/archive'],
    ])
    expect(links[0]).toHaveAccessibleName('Featured Case')
    await userEvent.click(links[0])
    expect(onClick).toHaveBeenCalledTimes(1)
    cleanup()

    render(<ResultsModal {...props} featuredLink={{ href: '/featured', onClick, dot: 'not played yet' }} />)
    expect(screen.getByRole('link', { name: 'Featured Case, not played yet' })).toHaveTextContent(/^Featured Case$/)
    cleanup()

    render(<ResultsModal {...props} />)
    expect(screen.queryByRole('link', { name: 'Featured Case' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Archive' })).toHaveAttribute('href', '/archive')
  })

  it('says that an archive game does not count', () => {
    render(<ResultsModal {...props} isArchive />)
    expect(screen.getByText('Archive puzzles are not included in your statistics.')).toBeInTheDocument()
  })
})

describe('Another random puzzle', () => {
  const saveDays = (days: number[]) => {
    for (const day of days) {
      localStorage.setItem(`radiordle_game_day_${day}`, JSON.stringify({ dayNumber: day, guesses: ['x'], isComplete: true, isWon: true }))
    }
  }
  const everyDayBut = (...left: number[]) => Array.from({ length: getDayNumber() }, (_, day) => day).filter((day) => !left.includes(day))

  afterEach(() => setChosenSystem(null))

  it('opens a past puzzle that is not finished', async () => {
    saveDays(everyDayBut(40))
    render(<ResultsModal {...props} isArchive />)
    await userEvent.click(screen.getByRole('button', { name: 'Another random puzzle' }))
    expect(mockPush.mock.calls).toEqual([['/archive/40']])
  })

  it('keeps the system chosen in the archive', async () => {
    vi.stubGlobal('fetch', async () => Response.json([{ day_number: 40, system: 'Chest' }, { day_number: 41, system: 'GI' }]))
    await loadDaySystems(getDayNumber())
    setChosenSystem('GI')
    render(<ResultsModal {...props} isArchive />)
    await userEvent.click(screen.getByRole('button', { name: 'Another GI puzzle' }))
    expect(mockPush.mock.calls).toEqual([['/archive/41']])
  })

  it('says so when every puzzle is finished', () => {
    saveDays(everyDayBut())
    render(<ResultsModal {...props} isArchive />)
    expect(screen.getByRole('button', { name: 'Another random puzzle' })).toBeDisabled()
    expect(screen.getByText('You’ve finished every puzzle here')).toBeInTheDocument()
  })

  it('is not on the daily card', () => {
    render(<ResultsModal {...props} />)
    expect(screen.queryByRole('button', { name: /^Another/ })).toBeNull()
  })
})

describe('StatsModal', () => {
  it('shows the same numbers as the results card', async () => {
    render(<StatsModal isOpen onClose={vi.fn()} stats={getStatistics()} />)
    expect(['Played', 'Win %', 'Streak', 'Max Streak', 'Win Rate', 'Avg Guess #', 'Avg Time'].map(number)).toEqual([
      '40', '98', '17', '22', '98%', '2.6', '26.7s',
    ])
    await waitFor(() => expect(screen.getByText(/^You beat/)).toHaveTextContent(/% of players based on guess count$/))
  })

  it('works before the first game', () => {
    localStorage.clear()
    render(<StatsModal isOpen onClose={vi.fn()} stats={getStatistics()} />)
    expect(number('Win %')).toBe('0')
    expect(screen.getByText('Play a game to see your distribution!')).toBeInTheDocument()
    expect(screen.queryByText('How You Compare')).toBeNull()
  })

  describe('with a Featured Case out', () => {
    const view = (name: string) => screen.getByRole('button', { name })
    const popup = (onClose = vi.fn()) => <StatsModal isOpen onClose={onClose} stats={getStatistics()} hasFeatured />
    const save = (stats: object) => localStorage.setItem('radiordle_featured_statistics', JSON.stringify(stats))

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T15:00:00-05:00') }) // day 359
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('opens on the daily, with the same numbers as without it', () => {
      const { container, rerender } = render(<StatsModal isOpen onClose={vi.fn()} stats={getStatistics()} />)
      expect(screen.queryByRole('group')).toBeNull()
      expect(container).not.toHaveTextContent('Featured')
      const text = container.textContent
      rerender(popup())
      expect(container.textContent).toBe(text!.replace('Your Statistics', 'Your StatisticsDailyFeatured Case'))
      expect(view('Daily')).toHaveAttribute('aria-pressed', 'true')
    })

    it('has its own numbers, for six guesses, and changes nothing', async () => {
      save({ played: 9, won: 8, distribution: [1, 2, 3, 1, 0, 1], weeklyStreak: 4, bestWeeklyStreak: 5, lastLiveSolvedRelease: 349 })
      const before = JSON.stringify(localStorage)
      const user = userEvent.setup()
      const { container } = render(popup())
      await user.click(view('Featured Case'))
      expect(view('Featured Case')).toHaveAttribute('aria-pressed', 'true')
      expect(['Played', 'Win %', 'Weekly streak', 'Best streak'].map(number)).toEqual(['9', '89', '4', '5'])
      expect(screen.getByText('Guess Distribution').nextElementSibling).toHaveTextContent(/^112233415061$/)
      expect(screen.queryByText('Max Streak')).toBeNull()
      expect(screen.queryByText('How You Compare')).toBeNull()
      expect(container.querySelector('[data-mode="featured"]')).toContainElement(screen.getByRole('dialog'))

      await user.click(view('Daily'))
      expect(number('Max Streak')).toBe('22')
      expect(container.querySelector('[data-mode]')).toBeNull()
      expect(JSON.stringify(localStorage)).toBe(before)
    })

    it('shows the weekly streak as it is today, after a missed week', async () => {
      save({ played: 3, won: 3, distribution: [3, 0, 0, 0, 0, 0], weeklyStreak: 3, bestWeeklyStreak: 3, lastLiveSolvedRelease: 342 })
      render(popup())
      await userEvent.click(view('Featured Case'))
      expect(['Weekly streak', 'Best streak'].map(number)).toEqual(['0', '3'])
    })

    it('works before the first case', async () => {
      render(popup())
      await userEvent.click(view('Featured Case'))
      expect(['Played', 'Win %', 'Weekly streak', 'Best streak'].map(number)).toEqual(['0', '0', '0', '0'])
      expect(screen.getByText('Finish a Featured Case to see your distribution!')).toBeInTheDocument()
    })

    it('turns the weekly reminders off and back on, and changes nothing else', async () => {
      const prompts = (remindersOff: boolean) => JSON.stringify({ featureSeen: true, lastReminderCase: 11, remindersOff })
      localStorage.setItem('radiordle_featured_prompts', prompts(false))
      const { unmount } = render(popup())
      expect(screen.queryByRole('switch')).toBeNull()
      await userEvent.click(view('Featured Case'))
      const reminders = () => screen.getByRole('switch', { name: 'Weekly reminders' })
      expect(reminders()).toBeChecked()
      await userEvent.click(reminders())
      expect(reminders()).not.toBeChecked()
      expect(localStorage.getItem('radiordle_featured_prompts')).toBe(prompts(true))

      unmount()
      render(popup())
      await userEvent.click(view('Featured Case'))
      expect(reminders()).not.toBeChecked()
      await userEvent.click(reminders())
      expect(localStorage.getItem('radiordle_featured_prompts')).toBe(prompts(false))
    })

    it('opens on the daily again the next time', async () => {
      const onClose = vi.fn()
      const { rerender } = render(popup(onClose))
      await userEvent.click(view('Featured Case'))
      await userEvent.click(screen.getByRole('button', { name: 'Close' }))
      expect(onClose).toHaveBeenCalledTimes(1)
      rerender(<StatsModal isOpen={false} onClose={onClose} stats={getStatistics()} hasFeatured />)
      rerender(popup(onClose))
      expect(view('Daily')).toHaveAttribute('aria-pressed', 'true')
    })
  })
})
