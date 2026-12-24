// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FeaturedResultsModal from '@/components/featured/FeaturedResultsModal'
import type { FeaturedStage } from '@/hooks/useFeaturedGame'
import { weekStart } from '@/lib/gameLogic'
import type { FeaturedCaseStats, FeaturedGuess, FeaturedSeries } from '@/types/featured'
import { releasedCases } from '../fixtures/featured/cases'

const { mockGetCaseStats } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
  return { mockGetCaseStats: vi.fn() }
})
vi.mock('@/lib/featured', () => ({ getCaseStats: mockGetCaseStats }))

const TODAY = 370
const SUNDAY = weekStart(TODAY)
const CASE = releasedCases(TODAY)[0] // case 3
const STATS: FeaturedCaseStats = { timesPlayed: 100, wins: 80, guessDistribution: { 1: 5, 2: 15, 3: 25, 4: 20, 5: 10, 6: 5 } }

const guess = (result: FeaturedGuess['result']): FeaturedGuess => ({ name: `Invented ${result}`, result })
const WON = [guess('incorrect'), guess('partial'), guess('correct')]
const LOST = Array.from({ length: 6 }, () => guess('incorrect'))

/** The case's stages once it is over, as useFeaturedGame hands them out. */
const stagesOf = ({ clue, series, hints, lab_panels } = CASE): FeaturedStage[] =>
  Array.from({ length: 6 }, (_, order) => ({
    order,
    clue: order === 0 ? clue : null,
    hint: hints.find((hint) => hint.stage_order === order)?.text ?? null,
    pictures: series.filter((picture) => picture.stage_order === order),
    captions: series.flatMap(({ label, caption, caption_stage_order }) => (caption && caption_stage_order === order ? [{ label, text: caption }] : [])),
    labPanels: lab_panels.filter((panel) => panel.stage_order === order),
    guess: null,
  }))

const dailyLink = { href: '/', onClick: vi.fn((event: React.MouseEvent) => event.preventDefault()) }
const props = { featuredCase: CASE, guesses: WON, won: true, stages: stagesOf(), animate: true, today: TODAY, dailyLink, onClose: vi.fn() }
const lost = { ...props, guesses: LOST, won: false }

const number = (label: string) => screen.getByText(label).previousElementSibling?.textContent
const path = () => screen.getByRole('img', { name: /^Stages you saw/ })

beforeEach(() => {
  localStorage.clear()
  mockGetCaseStats.mockReturnValue(new Promise(() => {})) // still loading
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'share')
})

describe('FeaturedResultsModal', () => {
  it('names the case, the result, the answer and its credit', () => {
    render(<FeaturedResultsModal {...props} />)
    expect(screen.getByText('Radiopaedia Featured Case · #3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Congratulations!' })).toBeInTheDocument()
    expect(screen.getByText(CASE.answer)).toBeInTheDocument()
    expect(screen.getByText(CASE.citation)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Your guesses: incorrect, close, correct' }).children).toHaveLength(6)
    cleanup()
    render(<FeaturedResultsModal {...lost} />)
    expect(screen.getByRole('heading', { name: 'Game Over' })).toBeInTheDocument()
  })

  it('reads the weekly stats, and shows this game in green', () => {
    const saved = { played: 12, won: 9, distribution: [1, 2, 4, 1, 1, 0], weeklyStreak: 4, bestWeeklyStreak: 6, lastLiveSolvedRelease: SUNDAY }
    localStorage.setItem('radiordle_featured_statistics', JSON.stringify(saved))
    const before = JSON.stringify(localStorage)
    const { container } = render(<FeaturedResultsModal {...props} />)
    expect(['Played', 'Win %', 'Weekly streak', 'Best streak'].map(number)).toEqual(['12', '75', '4', '6'])
    expect(container.querySelectorAll('.bg-graph')).toHaveLength(4)
    const green = container.querySelectorAll<HTMLElement>('.bg-graph-won')
    expect(green).toHaveLength(1)
    expect(green[0].closest('.flex')).toHaveTextContent('34') // row 3, 4 wins
    cleanup()

    // Two weeks later the streak is over
    render(<FeaturedResultsModal {...lost} today={TODAY + 14} />)
    expect(number('Weekly streak')).toBe('0')
    expect(number('Best streak')).toBe('6')
    expect(document.querySelector('.bg-graph-won')).toBeNull()
    expect(JSON.stringify(localStorage)).toBe(before)
  })

  describe('compared with other players', () => {
    it.each([
      ['a win in 3', props, STATS, 'You beat 55% of players on this case'],
      ['a loss', lost, STATS, '80% of players solved this case'],
      ['nobody else yet', props, { timesPlayed: 1, wins: 1, guessDistribution: { 3: 1 } }, 'Not enough data yet'],
      ['no numbers', props, null, 'Not enough data yet'],
    ])('%s', async (_, game, stats, text) => {
      mockGetCaseStats.mockResolvedValue(stats)
      render(<FeaturedResultsModal {...game} />)
      const box = screen.getByText('Loading stats...')
      await vi.waitFor(() => expect(box).toHaveTextContent(text))
      expect(mockGetCaseStats).toHaveBeenCalledWith(3)
    })

    it('a failed request', async () => {
      mockGetCaseStats.mockRejectedValue(new Error('offline'))
      render(<FeaturedResultsModal {...props} />)
      expect(await screen.findByText('Not enough data yet')).toBeInTheDocument()
    })
  })

  describe('the path of stages', () => {
    it('has one node for each stage the player reached, and none for an empty one', () => {
      render(<FeaturedResultsModal {...props} />)
      expect(path()).toHaveAccessibleName('Stages you saw: CT, Clue, XR')
      expect(path().querySelectorAll('.bg-ring-success')).toHaveLength(1)
      cleanup()
      // Stage 5 is empty, so the caption's stage is the last one
      render(<FeaturedResultsModal {...lost} />)
      expect(path()).toHaveAccessibleName('Stages you saw: CT, Clue, XR, Slide, Clue')
      expect(path().lastElementChild!.querySelector('.bg-ring-error')).not.toBeNull()
      expect(path().querySelectorAll('.bg-bar')).toHaveLength(4)
    })

    it('a stage with only labs', () => {
      const [first, ...rest] = stagesOf()
      const labs = { ...rest[2], pictures: [], order: 1 }
      render(<FeaturedResultsModal {...props} guesses={WON.slice(1)} stages={[first, labs, ...rest.slice(1)]} />)
      expect(path()).toHaveAccessibleName('Stages you saw: CT, Labs')
    })

    it.each<[string, FeaturedSeries['kind'], string]>([
      ['CT Axial C+ arterial phase', 'stack', 'CT'],
      ['X-ray Frontal', 'single', 'X-ray'],
      ['PET-CT', 'stack', 'PET-CT'],
      ['SPECT/CT, axial', 'stack', 'SPECT/CT'],
      ['Fluoroscopy Frontal', 'stack', 'Fluoro'],
      ['Nuclear medicine Blood Pool', 'single', 'Nuclear'],
      ['20x H&E', 'pathology', 'Slide'],
      ['Gross specimen', 'gross', 'Specimen'],
      ['Intraoperative photo', 'single', 'Photo'],
    ])('%s is short enough to fit', (label, kind, short) => {
      const [first, ...rest] = stagesOf()
      const pictures = [{ ...CASE.series[0], label, kind }]
      render(<FeaturedResultsModal {...props} guesses={[guess('correct')]} stages={[{ ...first, pictures }, ...rest]} />)
      expect(path()).toHaveAccessibleName(`Stages you saw: ${short}`)
    })
  })

  describe('sharing', () => {
    const WIN_TEXT = 'Radiordle · Radiopaedia Featured Case #3\n🟥🟨🟩 3/6\nradiordle.org/featured'

    it.each([
      ['a win', props, WIN_TEXT],
      ['a loss', lost, 'Radiordle · Radiopaedia Featured Case #3\n🟥🟥🟥🟥🟥🟥 X/6\nradiordle.org/featured'],
    ])('copies and shares the exact text of %s', async (_, game, text) => {
      const user = userEvent.setup()
      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
      const share = vi.fn().mockResolvedValue(undefined)
      Object.defineProperty(navigator, 'share', { value: share, configurable: true })
      render(<FeaturedResultsModal {...game} />)
      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(share).toHaveBeenCalledWith({ title: 'Radiordle', text })
      expect(writeText).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Copy' }))
      expect(writeText).toHaveBeenCalledWith(text)
      expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument()
    })

    it('Share copies where there is no share sheet, but not when the player closes the sheet', async () => {
      const user = userEvent.setup()
      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
      render(<FeaturedResultsModal {...props} />)
      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(writeText).toHaveBeenCalledExactlyOnceWith(WIN_TEXT)

      Object.defineProperty(navigator, 'share', { value: vi.fn().mockRejectedValue(new DOMException('', 'AbortError')), configurable: true })
      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(writeText).toHaveBeenCalledTimes(1)
    })

    it('says so when copying fails', async () => {
      const user = userEvent.setup()
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'))
      render(<FeaturedResultsModal {...props} />)
      await user.click(screen.getByRole('button', { name: 'Copy' }))
      expect(await screen.findByRole('button', { name: 'Couldn’t copy' })).toBeInTheDocument()
      expect(document.querySelector('textarea')).toBeNull()
    })
  })

  it('leads to the full case in a new tab, the daily puzzle and the archive', () => {
    render(<FeaturedResultsModal {...props} />)
    const fullCase = screen.getByRole('link', { name: 'Full case' })
    expect(fullCase).toHaveAttribute('href', CASE.radiopaedia_url)
    expect(fullCase).toHaveAttribute('target', '_blank')
    const daily = screen.getByRole('link', { name: 'Daily puzzle' })
    expect(daily).toHaveAttribute('href', '/')
    fireEvent.click(daily)
    expect(dailyLink.onClick).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Archive' })).toHaveAttribute('href', '/archive')
  })

  describe('picture credits', () => {
    const [ct, , slide] = CASE.series
    const show = (series: FeaturedSeries[]) => render(<FeaturedResultsModal {...props} featuredCase={{ ...CASE, series }} />)

    it('credits every picture from elsewhere, whether or not the player reached it', () => {
      show([ct, slide, { ...slide, picture_no: 4, label: 'Gross specimen', source_credit: 'Doe J et al, Invented Journal, Figure 2. CC BY-SA 4.0. Cropped.' }])
      const [first, second, ...others] = within(screen.getByRole('list', { name: 'Picture credits' })).getAllByRole('listitem')
      expect(others).toEqual([])
      expect(first).toHaveTextContent('Pathology slide: Invented slide by Invented Pathologist, CC BY-SA 4.0')
      expect(second).toHaveTextContent('Gross specimen: Doe J et al, Invented Journal, Figure 2. CC BY-SA 4.0. Cropped.')
      expect(within(second).getByRole('link', { name: 'Doe J et al, Invented Journal, Figure 2.' })).toHaveAttribute('href', slide.source_url)
      expect(within(second).getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute('href', slide.source_license_url)
    })

    it('adds the license when the credit does not name it', () => {
      show([{ ...slide, source_credit: 'Invented slide' }])
      expect(screen.getByRole('listitem')).toHaveTextContent('Pathology slide: Invented slide CC BY-SA 4.0')
    })

    it('has no list when every picture is from the case', () => {
      show([ct])
      expect(screen.queryByRole('list', { name: 'Picture credits' })).toBeNull()
    })
  })

  describe('the countdown', () => {
    const deviceZone = process.env.TZ
    afterEach(() => {
      if (deviceZone === undefined) delete process.env.TZ
      else process.env.TZ = deviceZone
    })

    it.each(['Pacific/Auckland', 'America/Los_Angeles', 'Asia/Kolkata'])('goes by Eastern time on a device in %s', (zone) => {
      process.env.TZ = zone
      vi.useFakeTimers({ now: new Date('2027-01-16T23:59:58-05:00') }) // a Saturday
      expect(new Date().getHours()).not.toBe(23)
      render(<FeaturedResultsModal {...props} />)
      const timer = screen.getByRole('timer')
      expect(timer).toHaveTextContent('Next case in 00 days 00 hours 00 min 02 sec')
      act(() => vi.advanceTimersByTime(1000)) // 23:59:59
      expect(timer).toHaveTextContent('Next case in 00 days 00 hours 00 min 01 sec')
      act(() => vi.advanceTimersByTime(1000)) // Sunday
      expect(timer).toHaveTextContent('Next case in 07 days 00 hours 00 min 00 sec')
    })

    it('counts every second, also when the card opens in the middle of one', () => {
      vi.useFakeTimers({ now: new Date('2027-01-13T12:30:15.700-05:00') }) // a Wednesday
      render(<FeaturedResultsModal {...props} />)
      const timer = screen.getByRole('timer')
      expect(timer).toHaveTextContent('03 days 11 hours 29 min 45 sec')
      act(() => vi.advanceTimersByTime(300))
      expect(timer).toHaveTextContent('44 sec')
      for (const left of ['43', '42', '41']) {
        act(() => vi.advanceTimersByTime(1000))
        expect(timer).toHaveTextContent(`${left} sec`)
      }
    })
  })
})
