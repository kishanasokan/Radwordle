// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSyncedGame } from '@/hooks/useSyncedGame'
import { saveGameState, type GameState } from '@/lib/localStorage'
import { placeGames } from '@/lib/sync/deviceGames'
import { getPlayLog } from '@/lib/sync/playLog'
import type { SavedGame } from '@/lib/sync/saved'
import { notify } from '@/lib/sync/state'

const DAY = 60

const makeState = (guessCount: number, isWon = false): GameState => ({
  dayNumber: DAY,
  guesses: Array.from({ length: guessCount }, (_, i) => `Guess ${i + 1}`),
  guessResults: Array.from({ length: guessCount }, (_, i) => (isWon && i === guessCount - 1 ? 'correct' : 'incorrect')),
  revealedHints: isWon ? guessCount - 1 : guessCount,
  isComplete: isWon || guessCount === 5,
  isWon,
  hasPartialMatch: false,
})

/** The game as another device has it. */
const elsewhere = (guessCount: number, isWon = false): SavedGame => {
  const { guesses, guessResults, revealedHints, isComplete } = makeState(guessCount, isWon)
  return {
    mode: 'daily', day: DAY, playerHash: 'other', beforeStart: false, finished: isComplete, won: isWon, guessCount,
    guesses, results: guessResults, hintsShown: revealedHints, seconds: 30, finishedAt: isComplete ? Date.now() : null,
  }
}
const arrive = (game: SavedGame) =>
  act(() => {
    placeGames([game], 'this one')
    notify()
  })

function open(mode: 'daily' | 'archive' = 'daily') {
  const { result, unmount } = renderHook(() => useSyncedGame(DAY, mode === 'archive'))
  return {
    leave: unmount,
    get reloads() { return result.current.reloads },
    /** What GameClient does: it saves, and then reports. */
    report(state: GameState) {
      if (state.guesses.length > 0) saveGameState(state)
      act(() => result.current.onChange(state))
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.useRealTimers()
})

describe('a game that arrives from another device', () => {
  it('starts over with it when nothing was guessed here', () => {
    const page = open()
    page.report(makeState(0))
    arrive(elsewhere(2))
    expect(page.reloads).toBe(1)
    // It reports itself once more, and that is where it goes on from
    page.report(makeState(2))
    expect(page.reloads).toBe(1)
    arrive(elsewhere(3, true))
    expect(page.reloads).toBe(2)
    expect(getPlayLog()).toEqual([])
  })

  it('starts over when it came in while the page was starting', () => {
    const page = open()
    arrive(elsewhere(2))
    page.report(makeState(0))
    expect(page.reloads).toBe(1)
  })

  it('is left out while the player is in the middle of it, until the next visit', () => {
    const page = open()
    page.report(makeState(0))
    page.report(makeState(1))
    arrive(elsewhere(3, true))
    expect(page.reloads).toBe(0)
    expect(localStorage.getItem(`radiordle_game_day_${DAY}`)).toBe(JSON.stringify(makeState(1)))
    page.leave()
    arrive(elsewhere(3, true))
    expect(JSON.parse(localStorage.getItem(`radiordle_game_day_${DAY}`)!)).toMatchObject({ isWon: true, fromOtherDevice: true })
  })
})

describe('the play log', () => {
  it('has a game once, when its last guess is made here', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 2, 1) })
    const page = open('archive')
    page.report(makeState(0))
    vi.setSystemTime(Date.now() + 90_000)
    page.report(makeState(1))
    page.report(makeState(2, true))
    // Reported once more, as when the page is drawn twice
    page.report(makeState(2, true))
    expect(getPlayLog()).toEqual([{ mode: 'archive', day: DAY, won: true, guessCount: 2, finishedAt: Date.now(), seconds: 90 }])
  })

  it('doesn’t know how long a game took that was begun on an earlier visit', () => {
    const page = open()
    page.report(makeState(2))
    page.report(makeState(3, true))
    expect(getPlayLog()).toMatchObject([{ guessCount: 3, seconds: null }])
  })

  it('has nothing of an old result that is opened', () => {
    open().report(makeState(4, true))
    expect(getPlayLog()).toEqual([])
  })
})
