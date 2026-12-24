// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ClueList from '@/components/featured/ClueList'
import { useFeaturedGame } from '@/hooks/useFeaturedGame'
import type { FeaturedCase } from '@/types/featured'
import { releasedCases } from '../fixtures/featured/cases'

// Case 3 has a stage of every kind. Its last stage is empty.
const [everyKind] = releasedCases(342)
const names = ['Wrong 1', 'Wrong 2', 'Wrong 3', 'Wrong 4', 'Wrong 5', 'Wrong 6', 'Invented diagnosis alpha']
const conditions = names.map((name) => ({ id: name, name, category: '', aliases: null }))

/** The clues after these guesses, newest first. */
function clues(featuredCase: FeaturedCase, guesses: string[]) {
  const { result } = renderHook(() => useFeaturedGame(featuredCase, conditions))
  guesses.forEach((name) => act(() => void result.current.submitGuess(name)))
  const { stages, over } = result.current
  render(<ClueList stages={stages} guessCount={guesses.length} over={over} />)
  return screen.getAllByRole('listitem').filter((item) => item.parentElement!.matches('ol'))
}

describe('ClueList', () => {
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
