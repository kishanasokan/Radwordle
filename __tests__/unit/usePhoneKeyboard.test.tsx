// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { usePhoneKeyboard } from '@/hooks/usePhoneKeyboard'

/** Stands in for the browser's `visualViewport`, which jsdom doesn't have. */
const view = Object.assign(new EventTarget(), { height: 664, scale: 1, pageTop: 0 })

function show(changes: Partial<{ height: number; scale: number; pageTop: number }>) {
  Object.assign(view, changes)
  act(() => void view.dispatchEvent(new Event('resize')))
}

function Page({ isOver = false }) {
  const page = useRef<HTMLDivElement>(null)
  usePhoneKeyboard(page, isOver)
  return (
    <div ref={page} data-testid="page">
      {!isOver && <input />}
      <button>Submit</button>
    </div>
  )
}

const page = () => screen.getByTestId('page')
const visible = () => [page().style.getPropertyValue('--visible-height'), page().style.getPropertyValue('--visible-top')]
const isTyping = () => page().hasAttribute('data-typing')

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('visualViewport', view)
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('scrollTo', vi.fn())
  Object.assign(view, { height: 664, scale: 1, pageTop: 0 })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('usePhoneKeyboard', () => {
  it('fits the page to what the keyboard leaves, and puts it back afterwards', () => {
    render(<Page />)
    expect(visible()).toEqual(['', ''])

    act(() => screen.getByRole('textbox').focus())
    expect(isTyping()).toBe(false) // The keyboard isn't there yet
    show({ height: 380, pageTop: 284 })
    expect(visible()).toEqual(['380px', '284px'])
    expect(isTyping()).toBe(true)

    act(() => screen.getByRole('textbox').blur())
    show({ height: 664, pageTop: 24 }) // Some iPhones don't slide all the way back
    expect(visible()).toEqual(['', ''])
    expect(isTyping()).toBe(false)
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('keeps everything in place while a tap on Submit lands', () => {
    render(<Page />)
    act(() => screen.getByRole('textbox').focus())
    show({ height: 380 })
    act(() => screen.getByRole('button').focus())
    expect(isTyping()).toBe(true)
    act(() => void vi.advanceTimersByTime(300))
    expect(isTyping()).toBe(false)
  })

  it("puts the page back when the game ends, though the guess box didn't lose the focus first", () => {
    const { rerender } = render(<Page />)
    act(() => screen.getByRole('textbox').focus())
    show({ height: 380 })
    rerender(<Page isOver />)
    expect(visible()).toEqual(['', ''])
    expect(isTyping()).toBe(false)
  })

  it('does not take zooming in, or the browser bars, for a keyboard', () => {
    render(<Page />)
    act(() => screen.getByRole('textbox').focus())
    show({ height: 332, scale: 2, pageTop: 150 })
    expect(visible()).toEqual(['664px', '0px'])
    show({ height: 560, scale: 1, pageTop: 0 })
    expect(isTyping()).toBe(false)
  })

  it('leaves tablets and computers alone', () => {
    vi.stubGlobal('innerWidth', 768)
    render(<Page />)
    act(() => screen.getByRole('textbox').focus())
    show({ height: 380 })
    expect(visible()).toEqual(['', ''])
  })
})
