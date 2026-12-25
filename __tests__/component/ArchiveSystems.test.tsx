// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import type { FeaturedArchiveCase } from '@/types/featured'

/** The random puzzle button and the organ systems of the archive (plan §10). */

const { push, listSystems } = vi.hoisted(() => ({ push: vi.fn(), listSystems: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({
  default: ({ children, prefetch, ...props }: { children: React.ReactNode; href: string; prefetch?: boolean }) => (
    <a data-prefetch={prefetch} {...props}>{children}</a>
  ),
}))
vi.mock('@/lib/supabase', () => {
  const query = { order: () => query, range: () => listSystems() }
  return { supabase: { rpc: () => query } }
})

const TODAY = 10 // Thursday, January 8, 2026
const cases: FeaturedArchiveCase[] = [{ case_number: 1, release_day: 6, status: 'scheduled' }]

// Day 5 has none
const SYSTEMS: [number, string][] = [
  [0, 'GI'], [1, 'Chest'], [2, 'Cardiovascular'], [2, 'Chest'], [3, 'GI'], [4, 'Head and neck'], [6, 'Neuro'], [7, 'Neuro'], [8, 'Neuro'], [9, 'GI'], [9, 'Endocrine'],
]

const finish = (...days: number[]) => {
  for (const day of days) {
    localStorage.setItem(`radiordle_game_day_${day}`, JSON.stringify({ dayNumber: day, guesses: ['x'], isComplete: true, isWon: day !== 3 }))
  }
}

/** Opens the archive as after a reload, when nothing is chosen or loaded. */
async function show() {
  cleanup()
  vi.resetModules()
  const { default: ArchiveBrowser } = await import('@/components/ArchiveBrowser')
  const page = <ArchiveBrowser cases={cases} builtOn={TODAY} />
  render(page)
  return page
}
const loaded = () => waitFor(() => expect(chip('GI')).toBeEnabled())

const phone = () => within(screen.getByTestId('archive-weeks'))
const desktop = () => within(screen.getAllByRole('main')[1])
const sidebar = () => within(screen.getByRole('complementary'))
const chip = (name: string) => desktop().getByRole('button', { name: new RegExp(`^${name}(,|$)`) })
const days = (layout = phone()) =>
  layout.getAllByRole('link', { name: /^Day / }).map((link) => Number(link.getAttribute('aria-label')!.match(/\d+/)![0]) - 1).sort((a, b) => a - b)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-08T15:00:00-05:00') })
  localStorage.clear()
  finish(2, 3)
  push.mockReset()
  listSystems.mockReset().mockResolvedValue({ data: SYSTEMS.map(([day_number, system]) => ({ day_number, system })), error: null })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('organ systems', () => {
  it('shows how many days of each are finished. A puzzle with two counts in both', async () => {
    await show()
    await loaded()
    expect(chip('GI')).toHaveAccessibleName('GI, 1 of 3 finished')
    expect(chip('GI')).toHaveTextContent('GI1/3')
    expect(chip('Chest')).toHaveTextContent('Chest1/2')
    expect(chip('Cardiovascular')).toHaveTextContent('Cardiovascular1/1')
    // The overall progress counts it once
    expect(sidebar().getByText('Daily', { selector: 'p' }).parentElement).toHaveTextContent('Daily2/11')
  })

  it('choosing one shows only its days, on Daily. Choosing it again shows them all', async () => {
    await show()
    await loaded()
    await userEvent.click(chip('GI'))
    expect(days()).toEqual([0, 3, 9])
    expect(phone().getAllByRole('heading')).toHaveLength(2) // the week of December 28 and the one of January 4
    // Day 0 is in December, which stands beside January
    expect(days(desktop())).toEqual([0, 3, 9])
    expect(desktop().getByText('Daily 1/2')).toBeInTheDocument()
    expect(sidebar().getByRole('button', { name: 'Daily' })).toHaveAttribute('aria-pressed', 'true')
    expect(desktop().getByText(/Knowing the organ system is a small hint/)).toBeInTheDocument()

    await userEvent.click(chip('GI'))
    expect(days()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(screen.queryByText(/small hint/)).toBeNull()
  })

  it.each(['All', 'Featured Case'])('going to %s lets go of the system', async (tab) => {
    await show()
    await loaded()
    await userEvent.click(chip('GI'))
    await userEvent.click(sidebar().getByRole('button', { name: tab }))
    expect(chip('GI')).toHaveAttribute('aria-pressed', 'false')
    expect(sidebar().getByRole('button', { name: 'Random puzzle' })).toBeInTheDocument()
  })

  it('names no system on the calendar, finished or not, chosen or not', async () => {
    await show()
    await loaded()
    for (const chosen of [null, 'GI']) {
      if (chosen) await userEvent.click(chip(chosen))
      for (const layout of [phone(), desktop()]) {
        const tiles = layout.getAllByRole('link', { name: /^Day / })
        expect(tiles).toHaveLength(chosen ? 3 : 11)
        for (const tile of tiles) {
          expect(tile).toHaveAccessibleName(/^Day \d+, (today|\w+ \d+, \d+), (won|lost|not played)$/)
          expect(tile.outerHTML).not.toMatch(/GI|Chest|Cardio|Head|Neuro|Endo/)
        }
      }
    }
  })

  it("isn't in the page that the server sends", async () => {
    const page = await show()
    await loaded()
    listSystems.mockClear()
    cleanup()
    vi.resetModules()
    const { default: ArchiveBrowser } = await import('@/components/ArchiveBrowser')
    const html = renderToString(<ArchiveBrowser {...page.props} />)
    expect(html).toContain('Endocrine') // the ten names to choose from, without a day or a number
    expect(html).not.toMatch(/finished"|title="(GI|Chest|Neuro)/)
    expect(listSystems).not.toHaveBeenCalled()
  })

  it('leaves them out when the list is empty', async () => {
    listSystems.mockResolvedValue({ data: [], error: null })
    await show()
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Organ system' })).toBeNull())
    expect(screen.queryByText(/didn’t load/)).toBeNull()
    expect(days()).toHaveLength(TODAY + 1)
  })

  it('says so when the list can’t be read, and the rest still works', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    listSystems.mockResolvedValue({ data: null, error: { message: 'broken' } })
    await show()
    expect(await screen.findAllByText('The organ systems didn’t load. Please try again in a minute.')).toHaveLength(2)
    expect(screen.queryByRole('group', { name: 'Organ system' })).toBeNull()
    expect(sidebar().getByRole('button', { name: 'Random puzzle' })).toBeEnabled()
  })
})

describe('the list on phones', () => {
  const field = () => screen.getByRole('button', { name: /^Organ system / })
  const list = () => within(document.getElementById(field().getAttribute('aria-controls')!)!)
  const open = async () => {
    await show()
    await loaded()
    await userEvent.click(field())
  }

  it('opens on a tap, and choosing one closes it and shows only its days', async () => {
    await show()
    await loaded()
    expect(field()).toHaveAccessibleName('Organ system All')
    expect(field()).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(field())
    expect(field()).toHaveAttribute('aria-expanded', 'true')
    expect(list().getAllByRole('button')).toHaveLength(11)
    expect(list().getByRole('button', { name: 'All systems' })).toHaveAttribute('aria-pressed', 'true')
    expect(list().getByRole('button', { name: 'GU' })).toBeDisabled() // no puzzles yet

    await userEvent.click(list().getByRole('button', { name: 'GI, 1 of 3 finished' }))
    expect(field()).toHaveAccessibleName('Organ system GI')
    expect(field()).toHaveAttribute('aria-expanded', 'false')
    expect(field()).toHaveFocus()
    expect(days()).toEqual([0, 3, 9])

    await userEvent.click(field())
    expect(list().getByRole('button', { name: /^GI/ })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(list().getByRole('button', { name: 'All systems' }))
    expect(days()).toHaveLength(11)
  })

  it('closes without choosing on Escape, on a tap beside it and when the focus leaves', async () => {
    await open()
    await userEvent.tab()
    await userEvent.keyboard('{Escape}')
    expect(field()).toHaveAttribute('aria-expanded', 'false')
    expect(field()).toHaveFocus()

    await userEvent.click(field())
    await userEvent.click(field().previousElementSibling!)
    expect(field()).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(field())
    await userEvent.tab({ shift: true })
    expect(field()).toHaveAttribute('aria-expanded', 'false')
    expect(field()).toHaveAccessibleName('Organ system All')
  })
})

describe('the random puzzle button', () => {
  const pick = async (name: string, random: number) => {
    vi.spyOn(Math, 'random').mockReturnValue(random)
    await userEvent.click(sidebar().getByRole('button', { name }))
    return push.mock.calls.at(-1)?.[0]
  }

  it('opens a past day that is not finished', async () => {
    await show()
    expect(await pick('Random puzzle', 0)).toBe('/archive/0')
    expect(await pick('Random puzzle', 0.9999)).toBe('/archive/9')
  })

  it('stays within the chosen system, and says which', async () => {
    await show()
    await loaded()
    await userEvent.click(chip('GI'))
    expect(await pick('Random GI puzzle', 0)).toBe('/archive/0')
    expect(await pick('Random GI puzzle', 0.9999)).toBe('/archive/9')
    await userEvent.click(chip('Head and neck'))
    expect(await pick('Random head and neck puzzle', 0.5)).toBe('/archive/4')
  })

  it('leaves out a puzzle finished in another tab since', async () => {
    await show()
    finish(0)
    expect(await pick('Random puzzle', 0)).toBe('/archive/1')
  })

  it('says so when none are left', async () => {
    finish(1)
    await show()
    await loaded()
    await userEvent.click(chip('Chest'))
    expect(sidebar().getByRole('button', { name: 'Random chest puzzle' })).toBeDisabled()
    expect(sidebar().getByText('You’ve finished every puzzle here')).toBeInTheDocument()
    await userEvent.click(chip('Chest'))
    expect(sidebar().getByRole('button', { name: 'Random puzzle' })).toBeEnabled()
  })
})
