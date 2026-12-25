// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ClueList from '@/components/featured/ClueList'
import { useFeaturedGame } from '@/hooks/useFeaturedGame'
import type { FeaturedCase } from '@/types/featured'
import { releasedCases } from '../fixtures/featured/cases'

vi.mock('@/lib/featured', () => ({}))

// Case 3 has a stage of every kind. Its last stage is empty.
const [everyKind] = releasedCases(342)
const names = ['Wrong 1', 'Wrong 2', 'Wrong 3', 'Wrong 4', 'Wrong 5', 'Wrong 6', 'Invented diagnosis alpha']
const conditions = names.map((name) => ({ id: name, name, category: '', aliases: null }))

const PHONE = 'Clues and guesses, newest first'
const DESKTOP = 'Clues and guesses'

/** The clues after these guesses. Both lists are there, because only the browser hides one. */
function clues(featuredCase: FeaturedCase, guesses: string[], list = PHONE, resumedGuesses = 0) {
  const { result } = renderHook(() => useFeaturedGame(featuredCase, conditions, { preview: true }))
  guesses.forEach((name) => act(() => void result.current.submitGuess(name)))
  const { stages, over } = result.current
  render(<ClueList stages={stages} guessCount={guesses.length} resumedGuesses={resumedGuesses} over={over} />)
  return [...screen.getByRole('list', { name: list }).children]
}

describe('ClueList under 1024px', () => {
  it('starts with the clue alone, and no blank bubbles', () => {
    const items = clues(everyKind, [])
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('1Clue 1:An invented patient has invented symptoms.')
    expect(items[0]).toHaveClass('border-amber')
  })

  it('puts the newest stage first, and each guess in the bubble it was made after', () => {
    const items = clues(everyKind, names.slice(0, 2))
    expect(items.map((item) => item.textContent)).toEqual([
      '3Clue 3:Invented hint for stage 2',
      '2Clue 2:Invented hint for stage 1You guessed Wrong 2Incorrect',
      '1Clue 1:An invented patient has invented symptoms.You guessed Wrong 1Incorrect',
    ])
  })

  it('names the new pictures only when the stage has nothing else', () => {
    const [first, second] = everyKind.series
    const picturesOnly = { ...everyKind, hints: [], series: [first, { ...second, stage_order: 1 }, { ...second, picture_no: 3, label: 'CT', stage_order: 1 }] }
    expect(clues(picturesOnly, names.slice(0, 1))[0]).toHaveTextContent('New images: XR, CT')
  })

  it('leaves out an empty stage until it holds a guess', () => {
    expect(clues(everyKind, names.slice(0, 5))).toHaveLength(5)
  })

  it('shows the guess made on an empty stage', () => {
    expect(clues(everyKind, names.slice(0, 6))[0]).toHaveTextContent('6Clue 6:You guessed Wrong 6Incorrect')
  })

  it('opens the rest of the case after a win, without an amber border', () => {
    const items = clues(everyKind, ['Wrong 1', 'Invented diagnosis alpha'])
    expect(items).toHaveLength(5)
    expect(items[3]).toHaveTextContent('You guessed Invented diagnosis alphaCorrect')
    items.forEach((item) => expect(item).not.toHaveClass('border-amber'))
  })
})

describe('ClueList from 1024px', () => {
  it('shows all six stages from the start, oldest first, the locked ones blank', () => {
    const items = clues(everyKind, ['Wrong 1'], DESKTOP)
    expect(items.map((item) => item.textContent)).toEqual([
      '1Clue 1:An invented patient has invented symptoms.You guessed Wrong 1Incorrect',
      '2Clue 2:Invented hint for stage 1',
      '3Clue 3, not reached yet',
      '4Clue 4, not reached yet',
      '5Clue 5, not reached yet',
      '6Clue 6, not reached yet',
    ])
    expect(items[1]).toHaveClass('border-amber')
  })

  it('makes an empty stage the current one, without words', () => {
    const last = clues(everyKind, names.slice(0, 5), DESKTOP)[5]
    expect(last).toHaveTextContent(/^6Clue 6:$/)
    expect(last).toHaveClass('border-amber')
  })

  it('opens the rest of the case after a win, and leaves an empty stage blank', () => {
    const items = clues(everyKind, ['Invented diagnosis alpha'], DESKTOP)
    expect(items[0]).toHaveTextContent('You guessed Invented diagnosis alphaCorrect')
    expect(items[2]).toHaveTextContent('Invented hint for stage 2')
    expect(items[5]).toHaveClass('border-dashed')
    items.forEach((item) => expect(item).not.toHaveClass('border-amber'))
  })
})

describe('a resumed game', () => {
  const animated = (items: Element[]) => items.map((item) => /animate-\w+/.exec(item.className)?.[0] ?? '')

  it.each([
    [PHONE, 'unfinished', names.slice(0, 2)],
    [PHONE, 'finished', ['Wrong 1', 'Invented diagnosis alpha']],
    [DESKTOP, 'unfinished', names.slice(0, 2)],
    [DESKTOP, 'finished', ['Wrong 1', 'Invented diagnosis alpha']],
  ])('stays still, and is not read out again: %s, %s', (list, _, guesses) => {
    expect(animated(clues(everyKind, guesses, list, 2)).join('')).toBe('')
    expect(document.querySelector('[aria-live]')).toBeEmptyDOMElement()
  })

  it('animates only what the next guess changes', () => {
    const items = clues(everyKind, names.slice(0, 3), DESKTOP, 2)
    expect(animated(items)).toEqual(['', '', 'animate-nudge', 'animate-fill', '', ''])
    expect(document.querySelector('[aria-live]')).toHaveTextContent('Clue 4: New image: Pathology slide. New lab results')
  })
})
