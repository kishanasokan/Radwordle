// @vitest-environment jsdom
/** The skeleton on the page: he follows the score, and is quiet in a match. */
import { act, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HeightChart, { type Book } from '@/components/anatomy/pet/HeightChart'
import { booksFor } from '@/components/anatomy/pet/books'
import { useAnatomyPet, type Pet } from '@/hooks/useAnatomyPet'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const still: Pet = { mood: 'calm', beat: 0, poke: () => {} }
const books: Book[] = ['Liver', 'Spleen', 'Aorta', 'Pons'].map((name) => ({ name }))
const titles = (container: HTMLElement) => Array.from(container.querySelectorAll('[class*="item"] text')).map((text) => text.textContent)

describe('the height chart', () => {
  it('stands on the answers, and a lost point takes only the top one off', () => {
    const { container, rerender } = render(<HeightChart pet={still} books={booksFor(books, 4)} />)
    // The third place is the coffee
    expect(titles(container)).toEqual(['LIVER', 'SPLEEN', 'HELP', 'PONS'])
    rerender(<HeightChart pet={still} books={booksFor(books, 3)} />)
    expect(titles(container)).toEqual(['LIVER', 'SPLEEN', 'HELP'])
    rerender(<HeightChart pet={still} books={booksFor(books, -1)} />)
    expect(titles(container)).toEqual([])
  })
  it('keeps only the last few things on the page', () => {
    const { container } = render(<HeightChart pet={still} books={Array.from({ length: 300 }, () => ({ name: 'Liver' }))} />)
    expect(container.querySelectorAll('[class*="item"]')).toHaveLength(12)
  })
  it('falls apart when the run is over', () => {
    const { container } = render(<HeightChart pet={still} books={books} isLost />)
    expect(container.querySelector('[data-apart]')).toBeNull()
    act(() => void vi.advanceTimersByTime(700))
    expect(container.querySelector('[data-apart]')).not.toBeNull()
  })
})

describe('the pet', () => {
  it('reacts once to each answer and then calms down', () => {
    const { result, rerender } = renderHook((props) => useAnatomyPet(props), { initialProps: { answers: 0, points: 0, isRight: false } })
    expect(result.current.says).toBeTruthy()
    rerender({ answers: 1, points: 1, isRight: true })
    expect(result.current).toMatchObject({ mood: 'glad', act: 'climb', beat: 1 })
    act(() => void vi.advanceTimersByTime(1500))
    expect(result.current).toMatchObject({ mood: 'calm', beat: 1 })
  })
  it('says something in a match only when the lead changes, and the friend’s never does', () => {
    const start = { answers: 0, points: 0, isRight: false, rival: 0 }
    const mine = renderHook((props) => useAnatomyPet(props), { initialProps: start })
    const friends = renderHook((props) => useAnatomyPet(props), { initialProps: { ...start, isMute: true } })
    expect(friends.result.current.says).toBeUndefined()
    let words = 0
    for (let points = 1; points <= 13; points++) {
      mine.rerender({ ...start, points })
      friends.rerender({ ...start, rival: points, isMute: true })
      if (mine.result.current.says) words++
      expect(friends.result.current.says).toBeUndefined()
    }
    expect(words).toBeLessThanOrEqual(1)
  })
  it('a lost point makes him sad', () => {
    const { result, rerender } = renderHook((props) => useAnatomyPet(props), { initialProps: { answers: 0, points: 0, isRight: false, rival: 0 } })
    rerender({ answers: 1, points: -1, isRight: false, rival: 0 })
    expect(result.current).toMatchObject({ mood: 'sad', act: 'slip' })
  })
})
