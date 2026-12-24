// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import GuessBubbles from '@/components/GuessBubbles'
import type { GameState } from '@/lib/localStorage'
import type { Hint } from '@/lib/supabase'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key'
})

const ANSWER = 'Septal defect'
const hints = [1, 2, 3, 4].map((n) => ({ id: `h${n}`, hint_order: n, hint_text: `Hint text ${n}` }) as unknown as Hint)

const game = (guesses: string[], rest: Partial<GameState> = {}): GameState => ({
  dayNumber: 5,
  guesses,
  guessResults: guesses.map(() => 'incorrect'),
  revealedHints: guesses.length,
  isComplete: false,
  isWon: false,
  hasPartialMatch: false,
  ...rest,
})

function show(state: GameState | null, shownHints = hints, restoredGuesses = state?.guesses.length ?? 0) {
  render(<GuessBubbles game={state} hints={shownHints} answer={ANSWER} restoredGuesses={restoredGuesses} />)
  return screen.getAllByRole('listitem')
}

describe('GuessBubbles', () => {
  it('starts with the image and four empty bubbles, also before the saved game is read', () => {
    for (const state of [null, game([])]) {
      const bubbles = show(state)
      expect(bubbles.slice(-5)[0]).toHaveTextContent('Make your first guess from the image')
      expect(bubbles.slice(-4).every((b) => b.textContent!.includes('not reached yet'))).toBe(true)
    }
    expect(screen.queryByText(/Hint text/)).toBeNull()
  })

  it('puts each guess with the hint it was made from, and never shows a later hint', () => {
    const bubbles = show(game(['Fracture', 'Septal tear'], { guessResults: ['incorrect', 'partial'] }))
    expect(bubbles[0]).toHaveTextContent(/First guess, from the image.*You guessed Fracture.*Incorrect/)
    expect(bubbles[1]).toHaveTextContent(/Hint text 1.*You guessed Septal tear.*Close/)
    expect(bubbles[2]).toHaveTextContent('Hint text 2')
    expect(bubbles[2]).not.toHaveTextContent('You guessed')
    expect(screen.queryByText('Hint text 3')).toBeNull()
  })

  it('shows the hints that were not needed once the game is over', () => {
    const bubbles = show(game([ANSWER], { guessResults: ['correct'], isComplete: true, isWon: true }))
    expect(bubbles[0]).toHaveTextContent(/You guessed Septal defect.*Correct/)
    expect(bubbles[4]).toHaveTextContent('Hint text 4')
  })

  it('works out the results of games saved before results were kept', () => {
    const old = game(['Fracture', 'Septal tear', ANSWER], { isComplete: true, isWon: true })
    // getGameState fills in an empty list for these
    const bubbles = show({ ...old, guessResults: [] })
    expect(bubbles.slice(0, 3).map((b) => b.textContent!.match(/Incorrect|Correct|Close/)![0])).toEqual([
      'Incorrect',
      'Close',
      'Correct',
    ])
  })

  it('shows a bubble without text when a puzzle has too few hints', () => {
    const bubbles = show(game(['A', 'B', 'C']), hints.slice(0, 2))
    expect(bubbles).toHaveLength(5)
    expect(bubbles[3]).toHaveTextContent(/^3Hint 3:$/)
  })

  it('animates the new guess and the hint it unlocked, but nothing in a restored game', () => {
    const animated = (bubbles: HTMLElement[]) => bubbles.slice(-5).map((b) => /animate-/.test(b.className))
    expect(animated(show(game(['A', 'B']), hints, 1))).toEqual([false, true, true, false, false])
    expect(animated(show(game(['A', 'B']), hints, 2))).toEqual([false, false, false, false, false])
  })
})
