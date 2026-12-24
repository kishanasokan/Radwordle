// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import ArchiveBrowser from '@/components/ArchiveBrowser'
import { restoreFeaturedGames } from '@/lib/featuredStorage'
import type { FeaturedArchiveCase } from '@/types/featured'

vi.mock('next/link', () => ({
  default: ({ children, prefetch, ...props }: { children: React.ReactNode; href: string; prefetch?: boolean }) => (
    <a data-prefetch={prefetch} {...props}>{children}</a>
  ),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

// The organ systems never arrive here. ArchiveSystems.test.tsx is about them
vi.mock('@/lib/archiveSystems', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/archiveSystems')>()),
  loadDaySystems: () => new Promise(() => {}),
}))

vi.mock('next/image', () => ({ default: () => null }))

const TODAY = 340 // Friday, December 4, 2026
const cases: FeaturedArchiveCase[] = [12, 11, 10, 9].map((case_number) => ({
  case_number,
  release_day: 335 - (12 - case_number) * 7,
  status: 'scheduled',
}))

function saveDay(day: number, isWon: boolean, guesses: number, isComplete = true) {
  localStorage.setItem(
    `radiordle_game_day_${day}`,
    JSON.stringify({ dayNumber: day, guesses: Array(guesses).fill('x'), guessResults: [], revealedHints: 0, isComplete, isWon })
  )
}

function saveCase(caseNumber: number, won: boolean, guesses: number, finished = true) {
  localStorage.setItem(
    `radiordle_featured_case_${caseNumber}`,
    JSON.stringify({ guesses: Array(guesses).fill({ name: 'x', result: 'incorrect' }), slices: {}, finished, won })
  )
}

/** The two layouts. CSS shows one of them, which doesn't exist here. */
const phone = () => within(screen.getByTestId('archive-weeks'))
const desktop = () => within(screen.getAllByRole('main')[1])
const sidebar = () => within(screen.getByRole('complementary'))

const show = (props: Partial<React.ComponentProps<typeof ArchiveBrowser>> = {}) =>
  render(<ArchiveBrowser cases={cases} builtOn={TODAY} {...props} />)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-04T15:00:00-05:00') })
  localStorage.clear()
  saveDay(0, true, 1)
  saveDay(338, true, 3)
  saveDay(339, false, 5)
  saveDay(337, false, 2, false)
  localStorage.setItem('radiordle_statistics', '{"gamesPlayed":2,"gamesWon":1,"currentStreak":17,"maxStreak":20,"guessDistribution":{}}')
  saveCase(11, true, 3)
  saveCase(10, false, 6)
  saveCase(9, false, 2, false)
  localStorage.setItem(
    'radiordle_featured_statistics',
    '{"played":2,"won":1,"distribution":[0,0,1,0,0,0],"weeklyStreak":1,"bestWeeklyStreak":1,"lastLiveSolvedRelease":328}'
  )
})

afterEach(async () => {
  // The page remembers its filter and months while the site is open
  await userEvent.click(phoneFilter('All'))
  cleanup()
  vi.useRealTimers()
})

function phoneFilter(name: string) {
  return screen.queryAllByRole('button', { name })[0] ?? document.body
}

describe('the list of weeks', () => {
  it('has a link for every day so far, newest week first', () => {
    show()
    const days = phone().getAllByRole('link', { name: /^Day / })
    expect(days).toHaveLength(TODAY + 1)
    expect(days[0]).toHaveAccessibleName('Day 336, November 29, 2026, not played')
    const weeks = phone().getAllByRole('heading').map((heading) => heading.textContent)
    expect(weeks.slice(0, 2)).toEqual(['Nov 29 – Dec 5', 'Nov 22 – Nov 28'])
    expect(weeks.at(-1)).toBe('Dec 29 – Jan 3')
  })

  it('says how each day went. An unfinished one counts as not played', () => {
    show()
    expect(phone().getByRole('link', { name: 'Day 339, December 2, 2026, won' })).toHaveTextContent('339Won')
    expect(phone().getByRole('link', { name: 'Day 340, December 3, 2026, lost' })).toHaveTextContent('340Lost')
    expect(phone().getByRole('link', { name: 'Day 338, December 1, 2026, not played' })).toHaveTextContent(/^338$/)
  })

  it('leads past days to their puzzle and today to the daily page', () => {
    show()
    expect(phone().getByRole('link', { name: /^Day 340,/ })).toHaveAttribute('href', '/archive/339')
    const today = phone().getByRole('link', { name: 'Day 341, today, not played' })
    expect(today).toHaveAttribute('href', '/')
    expect(today).toHaveTextContent('341Today')
  })

  it('shows tomorrow as a plain number', () => {
    show()
    expect(phone().getByText('342').closest('a')).toBeNull()
    expect(phone().queryByText('343')).toBeNull()
  })

  it('has a banner for the case of each week, with how it went', () => {
    show()
    const banners = phone().getAllByRole('link', { name: /Radiopaedia Featured Case/ })
    expect(banners.map((banner) => [banner.getAttribute('href'), banner.textContent])).toEqual([
      ['/featured/12', 'Radiopaedia Featured Case · #12Play'],
      ['/featured/11', 'Radiopaedia Featured Case · #113/6'],
      ['/featured/10', 'Radiopaedia Featured Case · #10Missed'],
      ['/featured/9', 'Radiopaedia Featured Case · #9Play'],
    ])
  })

  it('gives an unplayed case the dark middle of an unplayed daily, and fills a finished one', () => {
    show()
    const links = (caseNumber: number) => {
      const found = screen.getAllByRole('link', { name: new RegExp(`Radiopaedia Featured Case (· )?#${caseNumber}`) })
      expect(found.length).toBeGreaterThanOrEqual(2) // the list of weeks and the calendar
      return found
    }
    const [unplayed, won, missed] = [12, 11, 10]
    for (const link of links(unplayed)) expect(link).toHaveClass('border-purple', 'bg-panel')
    for (const link of [...links(won), ...links(missed)]) expect(link).toHaveClass('border-purple', 'bg-case-bar')
  })
})

describe('the sidebar', () => {
  it('has the totals of finished games and both streaks', () => {
    show()
    expect(sidebar().getByText('Daily', { selector: 'p' }).parentElement).toHaveTextContent('Daily3/34167% won · streak 17')
    expect(sidebar().getByText('Featured Case', { selector: 'p' }).parentElement).toHaveTextContent(
      'Featured Case2/41 solved · weekly streak 1'
    )
  })

  it("offers today's daily and this week's case", () => {
    show()
    expect(sidebar().getByRole('link', { name: 'Play Day 341' })).toHaveAttribute('href', '/')
    expect(sidebar().getByText('Friday, December 4, 2026')).toBeInTheDocument()
    expect(sidebar().getByRole('link', { name: 'Play Case #12' })).toHaveAttribute('href', '/featured/12')
    expect(sidebar().getByText('Nov 29 – Dec 5, 2026')).toBeInTheDocument()
  })

  it('offers to review them once they are finished', () => {
    saveDay(TODAY, true, 1)
    saveCase(12, false, 6)
    show()
    expect(sidebar().getByRole('link', { name: 'Review Day 341' })).toBeInTheDocument()
    expect(sidebar().getByText('Solved in 1 guess')).toBeInTheDocument()
    expect(sidebar().getByRole('link', { name: 'Review Case #12' })).toBeInTheDocument()
    expect(sidebar().getByText('Not solved')).toBeInTheDocument()
  })
})

describe('the months', () => {
  const monthNames = () => desktop().getAllByRole('heading').map((heading) => heading.textContent)

  it('shows this month and the one before', () => {
    show()
    expect(monthNames()).toEqual(['November 2026', 'December 2026'])
    expect(desktop().getByText('Daily 0/30 · Cases 2/4')).toBeInTheDocument()
    expect(desktop().getByText('Daily 2/4')).toBeInTheDocument()
    expect(desktop().getByRole('button', { name: 'Later months' })).toBeDisabled()
  })

  it('shows the case of a week that runs into the next month in both', () => {
    show()
    expect(desktop().getAllByRole('link', { name: 'Radiopaedia Featured Case #12, Nov 29 – Dec 5, Play' })).toHaveLength(2)
    expect(desktop().getByRole('link', { name: 'Radiopaedia Featured Case #11, Nov 22 – Nov 28, 3/6' })).toBeInTheDocument()
  })

  it('goes back to the first puzzle and no further', async () => {
    show()
    await userEvent.click(desktop().getByRole('button', { name: 'December 2025' }))
    expect(monthNames()).toEqual(['December 2025', 'January 2026'])
    expect(desktop().getByRole('button', { name: 'Earlier months' })).toBeDisabled()
    // Three puzzles came out in December 2025, and the days before them can't be opened
    expect(desktop().getAllByRole('link', { name: /December \d+, 2025/ })).toHaveLength(3)
    expect(desktop().getByRole('link', { name: 'Day 1, December 29, 2025, won' })).toHaveAttribute('href', '/archive/0')

    await userEvent.click(desktop().getByRole('button', { name: 'Later months' }))
    expect(monthNames()).toEqual(['January 2026', 'February 2026'])
    await userEvent.click(desktop().getByRole('button', { name: 'December 2026' }))
  })

  it('stays on the chosen months and filter after playing a puzzle', async () => {
    show()
    await userEvent.click(desktop().getByRole('button', { name: 'March 2026' }))
    await userEvent.click(sidebar().getByRole('button', { name: 'Daily' }))
    cleanup()
    show()
    expect(monthNames()).toEqual(['February 2026', 'March 2026'])
    expect(sidebar().getByRole('button', { name: 'Daily' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(desktop().getByRole('button', { name: 'December 2026' }))
  })
})

describe('the filter', () => {
  it('Daily hides the cases', async () => {
    show()
    await userEvent.click(phoneFilter('Daily'))
    for (const layout of [phone(), desktop()]) {
      expect(layout.queryByRole('link', { name: /Featured Case/ })).toBeNull()
      expect(layout.getAllByRole('link', { name: /^Day / }).length).toBeGreaterThan(30)
    }
    expect(sidebar().queryByRole('link', { name: 'Play Case #12' })).toBeNull()
  })

  it('Featured Case hides the days, and the weeks without a case', async () => {
    show()
    await userEvent.click(phoneFilter('Featured Case'))
    for (const layout of [phone(), desktop()]) {
      expect(layout.queryByRole('link', { name: /^Day / })).toBeNull()
      expect(layout.getAllByRole('link', { name: /Featured Case/ }).length).toBeGreaterThanOrEqual(4)
    }
    expect(phone().getAllByRole('heading')).toHaveLength(4)
    expect(sidebar().queryByRole('link', { name: 'Play Day 341' })).toBeNull()
  })
})

describe('without cases', () => {
  it('is only about the dailies before the first case', () => {
    show({ cases: [] })
    expect(document.body).not.toHaveTextContent(/Case|missed/)
    expect(phone().getAllByRole('link')).toHaveLength(TODAY + 1)
  })

  it('says so when they could not be loaded', () => {
    show({ cases: null })
    expect(screen.getAllByText('The Featured Cases didn’t load. Please try again in a minute.')).toHaveLength(2)
    expect(phone().getAllByRole('link')).toHaveLength(TODAY + 1)
  })
})

describe('keeping up', () => {
  it('shows lost Featured Cases as soon as they are put back', () => {
    show()
    act(() => {
      restoreFeaturedGames([{ case_number: 12, release_day: 335, won: true, guess_count: 4, played_live: true, played_at: '2026-12-01T12:00:00Z' }])
    })
    expect(phone().getByRole('link', { name: /#12/ })).toHaveTextContent('4/6')
    expect(sidebar().getByRole('link', { name: 'Review Case #12' })).toBeInTheDocument()
  })

  it('starts with the day the page was made, and no progress, until it runs on the device', () => {
    const page = renderToString(<ArchiveBrowser cases={cases} builtOn={TODAY - 1} />)
    expect(page).toContain('Day 340, today, not played')
    expect(page).not.toContain(', won')
  })

  it('shows a puzzle finished in another tab, and a new day, when the player comes back', () => {
    show()
    saveDay(TODAY, true, 2)
    vi.setSystemTime(new Date('2026-12-05T08:00:00-05:00'))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(phone().getByRole('link', { name: 'Day 341, December 4, 2026, won' })).toHaveAttribute('href', '/archive/340')
    expect(phone().getByRole('link', { name: 'Day 342, today, not played' })).toHaveAttribute('href', '/')
  })

  it('writes nothing', async () => {
    const before = { ...localStorage }
    show()
    await userEvent.click(phoneFilter('Featured Case'))
    await userEvent.click(desktop().getByRole('button', { name: 'Earlier months' }))
    await userEvent.click(desktop().getByRole('button', { name: 'Later months' }))
    expect({ ...localStorage }).toEqual(before)
    expect(sessionStorage).toHaveLength(0)
  })
})
