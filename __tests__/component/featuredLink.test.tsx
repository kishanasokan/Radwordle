// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render as renderPage, screen } from '@testing-library/react'
import ModeButton from '@/components/ModeButton'
import TopBar from '@/components/TopBar'
import TextLink from '@/components/ui/TextLink'
import { useFeaturedLink } from '@/hooks/useFeaturedLink'
import { isOpeningCovered, useWipeLink } from '@/hooks/useWipeLink'
import { restoreFeaturedGames } from '@/lib/featuredStorage'
import type { NewestCase } from '@/types/featured'

const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('next/link', () => ({
  default: ({ children, prefetch, ...props }: { children: React.ReactNode; prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch)} {...props}>{children}</a>
  ),
}))

const SUNDAY = 356 // December 20, 2026
const CASE: NewestCase = { case_number: 12, release_day: SUNDAY }
const KEY = 'radiordle_featured_case_12'

/** The daily's header and the link on its results card, as GamePage builds them. */
function Header({ newestCase }: { newestCase?: NewestCase | null }) {
  const featured = useFeaturedLink(newestCase)
  return (
    <>
      <TopBar onStats={() => {}} onFeedback={() => {}} mode={<ModeButton current="daily" featured={featured.link} dot={featured.dot} />} />
      {featured.cardLink && <TextLink tone="purple" {...featured.cardLink}>Featured Case</TextLink>}
      {featured.isLeaving && <p>Leaving</p>}
    </>
  )
}

/** The Featured Case's header, as FeaturedGame builds it. */
function BackHeader() {
  const { link } = useWipeLink('/', 'navy')
  return <TopBar onStats={() => {}} onFeedback={() => {}} action={{ ...link, variant: 'amber', label: 'Daily puzzle', shortLabel: 'Daily' }} />
}

/** Opens the Mode button's list too, when the page has one. */
function render(page: React.ReactElement) {
  const rendered = renderPage(page)
  const mode = screen.queryByRole('button', { name: /^Mode/ })
  if (mode) fireEvent.click(mode)
  return rendered
}

const buttons = () => screen.queryAllByRole('link', { name: /Featured|Daily puzzle/ })
const names = () => [...new Set(buttons().map((button) => button.getAttribute('aria-label') ?? button.textContent))]
const wipe = () => screen.queryByTestId('wipe')
const circle = () => wipe()?.firstElementChild as HTMLElement
const save = (game: object) =>
  localStorage.setItem(KEY, JSON.stringify({ releaseDay: SUNDAY, guesses: [], slices: {}, startedDay: SUNDAY, finished: false, won: false, ...game }))

/** Clicks the desktop button and says whether the browser was left to follow the link itself. */
function click(init?: MouseEventInit) {
  const event = createEvent.click(buttons()[1], init)
  // jsdom can't follow links and says so on the console
  document.addEventListener('click', (e) => { followed = !e.defaultPrevented; e.preventDefault() }, { once: true })
  let followed = false
  fireEvent(buttons()[1], event)
  return followed
}

let reducedMotion: boolean

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00-05:00') }) // day 359, a Wednesday
  localStorage.clear()
  reducedMotion = false
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('the Mode button', () => {
  const mode = () => screen.getByRole('button', { name: /^Mode/ })
  const rows = () => screen.queryAllByRole('link').filter((link) => link.closest('[role=group]'))

  it('lists the modes, and has the dot while this week’s case waits', () => {
    render(<Header newestCase={CASE} />)
    expect(mode()).toHaveAccessibleName('Mode, new Featured Case')
    expect(rows().map((row) => [row.getAttribute('aria-label'), row.getAttribute('href')])).toEqual([
      ['Daily', '/'],
      ['Featured Case, not played yet', '/featured'],
      ['Learn Anatomy', '/anatomy'],
    ])
    expect(rows()[2]).toHaveTextContent('Beta')
    cleanup()
    save({ finished: true })
    render(<Header newestCase={CASE} />)
    expect(mode()).toHaveAccessibleName('Mode')
  })

  it('opens and closes, and gives the focus back', () => {
    render(<Header newestCase={CASE} />)
    expect(mode()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(rows()[0], { key: 'Escape' })
    expect(rows()).toEqual([])
    expect(mode()).toHaveAttribute('aria-expanded', 'false')
    expect(mode()).toHaveFocus()
  })
})

describe('the Featured Case button', () => {
  it('has a dot until this week’s case is finished', () => {
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case, not played yet'])
    expect(buttons()[1]).toHaveTextContent('Featured Case')
    expect(buttons()[0]).toHaveAttribute('href', '/featured')
    cleanup()

    save({ guesses: [{ name: 'Fracture', result: 'incorrect' }] })
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case, not played yet'])
    cleanup()

    save({ finished: true })
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case'])
  })

  it('loses its dot when the case is finished in another tab, or before the page is brought back', () => {
    for (const event of ['storage', 'pageshow']) {
      localStorage.clear()
      render(<Header newestCase={CASE} />)
      save({ finished: true, won: true })
      act(() => void window.dispatchEvent(new Event(event)))
      expect(names(), event).toEqual(['Featured Case'])
      cleanup()
    }
  })

  it('loses its dot when the lost case is put back', () => {
    render(<Header newestCase={CASE} />)
    act(() => {
      restoreFeaturedGames([{ case_number: 12, release_day: SUNDAY, won: true, guess_count: 2, played_live: true, played_at: '2026-12-21T12:00:00Z' }])
    })
    expect(names()).toEqual(['Featured Case'])
  })

  it('has no dot for a case from an earlier week', () => {
    render(<Header newestCase={{ ...CASE, release_day: SUNDAY - 7 }} />)
    expect(names()).toEqual(['Featured Case'])
  })

  it('takes a case as this week’s when the device’s clock is behind', () => {
    vi.setSystemTime(new Date('2026-12-19T23:00:00-05:00'))
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case, not played yet'])
  })

  it('is not there while no case is out', () => {
    for (const newestCase of [null, undefined]) {
      render(<Header newestCase={newestCase} />)
      expect(buttons()).toEqual([])
      cleanup()
    }
  })
})

describe('on the way', () => {
  /** The circle has covered the page, which jsdom can't animate. */
  const covered = () => fireEvent.animationEnd(circle())
  const frames = () => act(() => void vi.advanceTimersByTime(40))

  it.each([
    { to: 'the Featured Case', Page: () => <Header newestCase={CASE} />, href: '/featured', color: 'bg-wipe' },
    { to: 'the daily', Page: BackHeader, href: '/', color: 'bg-wipe-back' },
  ])('to $to a circle covers the page, the next one opens under it, and then it fades', ({ Page, href, color }) => {
    const { unmount } = render(<Page />)
    vi.spyOn(buttons()[1], 'getBoundingClientRect').mockReturnValue({ left: 100, top: 10, width: 60, height: 40 } as DOMRect)
    expect(click()).toBe(false)
    const { left, top, width, height } = circle().style
    expect([left, top].map(parseFloat)).toEqual([130 - parseFloat(width) / 2, 30 - parseFloat(height) / 2])
    // Reaches the corner that is farthest away
    expect((Number(circle().style.getPropertyValue('--cover')) * parseFloat(width)) / 2).toBeGreaterThan(Math.hypot(innerWidth, innerHeight))
    expect(circle()).toHaveClass('animate-wipe', color)
    click() // a second tap doesn't start again
    expect(document.querySelectorAll('[data-testid=wipe]')).toHaveLength(1)
    expect(router.push).not.toHaveBeenCalled()

    covered()
    expect(wipe()).toHaveClass(color)
    expect(circle()).toBeNull()
    act(() => void vi.advanceTimersByTime(5000)) // a slow connection
    expect(router.push.mock.calls).toEqual([[href]])
    expect(wipe()).not.toHaveClass('animate-uncover')

    unmount() // the next page is there
    expect(isOpeningCovered()).toBe(true)
    expect(wipe()).not.toHaveClass('animate-uncover') // not before it has been drawn
    frames()
    expect(wipe()).toHaveClass('animate-uncover', 'pointer-events-none')
    fireEvent.animationEnd(wipe()!)
    expect(wipe()).toBeNull()
    expect(isOpeningCovered()).toBe(false)
  })

  it('opens the page even if the browser never says that the circle is done', () => {
    render(<Header newestCase={CASE} />)
    click()
    act(() => void vi.advanceTimersByTime(599))
    expect(router.push).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1))
    expect(router.push.mock.calls).toEqual([['/featured']])
  })

  it('tells the daily, so that no popup opens under it', () => {
    render(<Header newestCase={CASE} />)
    expect(screen.queryByText('Leaving')).toBeNull()
    click()
    expect(screen.getByText('Leaving')).toBeInTheDocument()
    act(() => void window.dispatchEvent(new Event('pageshow')))
    expect(screen.queryByText('Leaving')).toBeNull()
  })

  it('leaves the link to the browser for a new tab, and when motion is reduced', () => {
    for (const page of [<Header key="there" newestCase={CASE} />, <BackHeader key="back" />]) {
      reducedMotion = false
      render(page)
      for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) expect(click({ [key]: true }), key).toBe(true)
      reducedMotion = true
      expect(click()).toBe(true)
      expect(wipe()).toBeNull()
      cleanup()
    }
  })

  it('goes nowhere when the player leaves first, and leaves no page covered', () => {
    const { unmount } = render(<BackHeader />)
    click()
    unmount()
    vi.runAllTimers()
    expect(router.push).not.toHaveBeenCalled()
    expect(wipe()).toBeNull()

    for (const isCovered of [false, true]) {
      render(<BackHeader />)
      click()
      if (isCovered) covered()
      // The browser brings the page back as it was left
      act(() => void window.dispatchEvent(new Event('pageshow')))
      expect(wipe()).toBeNull()
      expect(click()).toBe(false) // and the link still works
      expect(wipe()).not.toBeNull()
      cleanup()
    }
  })

  it('can start again while the last one still fades', () => {
    const { unmount } = render(<Header newestCase={CASE} />)
    click()
    covered()
    unmount()
    render(<BackHeader />)
    click()
    frames()
    expect(document.querySelectorAll('[data-testid=wipe]')).toHaveLength(1)
    expect(circle()).toHaveClass('bg-wipe-back')
    expect(wipe()).not.toHaveClass('animate-uncover')
  })
})

describe('the way to the Featured Case', () => {
  it('downloads the page only once the button is pointed at or focused', () => {
    render(<Header newestCase={CASE} />)
    expect(buttons().map((button) => button.dataset.prefetch)).toEqual(['false', 'false'])
    expect(router.prefetch).not.toHaveBeenCalled()
    fireEvent.pointerEnter(buttons()[1])
    fireEvent.focus(buttons()[1])
    expect(router.prefetch.mock.calls).toEqual([['/featured'], ['/featured']])
  })
})
