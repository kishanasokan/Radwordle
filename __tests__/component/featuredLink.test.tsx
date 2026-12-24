// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import TopBar from '@/components/TopBar'
import { useFeaturedLink } from '@/hooks/useFeaturedLink'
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

/** The daily's header, as GamePage builds it. */
function Header({ newestCase }: { newestCase?: NewestCase | null }) {
  const featured = useFeaturedLink(newestCase)
  return (
    <>
      <TopBar onStats={() => {}} onFeedback={() => {}} action={featured.action} />
      {featured.wipe}
    </>
  )
}

const buttons = () => screen.queryAllByRole('link', { name: /Featured/ })
const names = () => [...new Set(buttons().map((button) => button.getAttribute('aria-label')))]
const wipe = () => screen.queryByTestId('featured-wipe')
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

describe('the Featured Case button', () => {
  it('names this week’s case and has a dot until it is finished', () => {
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case #12, not played yet'])
    expect(buttons()[1]).toHaveTextContent('Featured Case #12')
    expect(buttons()[0]).toHaveAttribute('href', '/featured')
    cleanup()

    save({ guesses: [{ name: 'Fracture', result: 'incorrect' }] })
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case #12, not played yet'])
    cleanup()

    save({ finished: true })
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case #12'])
  })

  it('loses its dot when the case is finished in another tab, or before the page is brought back', () => {
    for (const event of ['storage', 'pageshow']) {
      localStorage.clear()
      render(<Header newestCase={CASE} />)
      save({ finished: true, won: true })
      act(() => void window.dispatchEvent(new Event(event)))
      expect(names(), event).toEqual(['Featured Case #12'])
      cleanup()
    }
  })

  it('loses its dot when the lost case is put back', () => {
    render(<Header newestCase={CASE} />)
    act(() => {
      restoreFeaturedGames([{ case_number: 12, release_day: SUNDAY, won: true, guess_count: 2, played_live: true, played_at: '2026-12-21T12:00:00Z' }])
    })
    expect(names()).toEqual(['Featured Case #12'])
  })

  it('has no number and no dot for a case from an earlier week', () => {
    render(<Header newestCase={{ ...CASE, release_day: SUNDAY - 7 }} />)
    expect(names()).toEqual(['Featured Case'])
  })

  it('takes a case as this week’s when the device’s clock is behind', () => {
    vi.setSystemTime(new Date('2026-12-19T23:00:00-05:00'))
    render(<Header newestCase={CASE} />)
    expect(names()).toEqual(['Featured Case #12, not played yet'])
  })

  it('is not there while no case is out', () => {
    for (const newestCase of [null, undefined]) {
      render(<Header newestCase={newestCase} />)
      expect(buttons()).toEqual([])
      cleanup()
    }
  })
})

describe('on the way to the Featured Case', () => {
  it('covers the page in purple from the button, then opens /featured once', () => {
    render(<Header newestCase={CASE} />)
    vi.spyOn(buttons()[1], 'getBoundingClientRect').mockReturnValue({ left: 100, top: 10, width: 60, height: 40 } as DOMRect)
    expect(click()).toBe(false)
    expect(wipe()!.style.getPropertyValue('--x')).toBe('130px')
    expect(wipe()!.style.getPropertyValue('--y')).toBe('30px')
    act(() => void vi.advanceTimersByTime(300))
    click() // a second tap doesn't start again
    act(() => void vi.advanceTimersByTime(259))
    expect(router.push).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1))
    expect(router.push.mock.calls).toEqual([['/featured']])
    // The purple stays until the new page takes over
    expect(wipe()).not.toBeNull()
  })

  it('leaves the link to the browser for a new tab, and when motion is reduced', () => {
    render(<Header newestCase={CASE} />)
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) expect(click({ [key]: true }), key).toBe(true)
    reducedMotion = true
    expect(click()).toBe(true)
    expect(wipe()).toBeNull()
  })

  it('goes nowhere when the player leaves first, and never leaves a page covered', () => {
    const { unmount } = render(<Header newestCase={CASE} />)
    click()
    unmount()
    vi.runAllTimers()
    expect(router.push).not.toHaveBeenCalled()

    render(<Header newestCase={CASE} />)
    click()
    act(() => void window.dispatchEvent(new Event('pageshow')))
    expect(wipe()).toBeNull()
  })

  it('downloads the page only once the button is pointed at or focused', () => {
    render(<Header newestCase={CASE} />)
    expect(buttons().map((button) => button.dataset.prefetch)).toEqual(['false', 'false'])
    expect(router.prefetch).not.toHaveBeenCalled()
    fireEvent.pointerEnter(buttons()[1])
    fireEvent.focus(buttons()[1])
    expect(router.prefetch.mock.calls).toEqual([['/featured'], ['/featured']])
  })
})
