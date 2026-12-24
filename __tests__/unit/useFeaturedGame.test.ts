// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFeaturedGame } from '@/hooks/useFeaturedGame'
import { getFeaturedGame, getFeaturedStatistics, restoreFeaturedGames } from '@/lib/featuredStorage'
import type { FeaturedCase } from '@/types/featured'
import { releasedCases } from '../fixtures/featured/cases'

const { submitFeaturedResult } = vi.hoisted(() => ({ submitFeaturedResult: vi.fn() }))
vi.mock('@/lib/featured', () => ({ submitFeaturedResult }))
vi.mock('@/lib/playerIdentity', () => ({ getOrCreatePlayerHash: async () => 'made-up-player-hash' }))

// Case 1: one X-ray and nothing else. Case 2: every picture open from the start. Case 3: a stage of every kind.
const [everyKind, allOpen, oneImage] = releasedCases(342)

const WRONG = ['Wrong one', 'Wrong two', 'Wrong three', 'Wrong four', 'Wrong five', 'Wrong six']
const ANSWER = 'Invented diagnosis alpha'
const CLOSE = 'Invented fracture'

const conditions = [...WRONG, ANSWER, CLOSE, 'Invented diagnosis beta'].map((name) => ({
  id: name,
  name,
  category: '',
  aliases: null,
}))

beforeEach(() => {
  localStorage.clear()
  submitFeaturedResult.mockReset().mockResolvedValue({ saved: true, isFirstSolver: false })
})

/** Opens the page of a case, as a visit does. */
function play(featuredCase: FeaturedCase, list = conditions, options?: Parameters<typeof useFeaturedGame>[2]) {
  const { result, unmount } = renderHook(() => useFeaturedGame(featuredCase, list, options))
  return {
    leave: unmount,
    get game() {
      return result.current
    },
    guess(name: string) {
      let outcome: ReturnType<typeof result.current.submitGuess> = null
      act(() => {
        outcome = result.current.submitGuess(name)
      })
      return outcome
    },
    show(pictureNo: number) {
      act(() => result.current.showPicture(featuredCase.series.find((p) => p.picture_no === pictureNo)!))
    },
    scroll(slice: number) {
      act(() => result.current.showSlice(slice))
    },
  }
}

describe('winning and losing', () => {
  it.each([1, 2, 3, 4, 5, 6])('wins on guess %i', (n) => {
    const player = play(everyKind)
    WRONG.slice(0, n - 1).forEach((name) => expect(player.guess(name)).toBe('incorrect'))
    expect(player.game).toMatchObject({ over: false, won: false, stage: n - 1 })

    expect(player.guess(ANSWER)).toBe('correct')
    // The winning guess opens no stage of its own
    expect(player.game).toMatchObject({ over: true, won: true, stage: n - 1 })
    expect(player.game.guesses).toHaveLength(n)
  })

  it('is lost after six wrong guesses, not five', () => {
    const player = play(everyKind)
    WRONG.slice(0, 5).forEach(player.guess)
    expect(player.game).toMatchObject({ over: false, stage: 5 })
    player.guess(WRONG[5])
    expect(player.game).toMatchObject({ over: true, won: false, stage: 5 })
  })

  it('takes no guess once it is over', () => {
    const won = play(everyKind)
    won.guess(ANSWER)
    expect(won.guess(WRONG[0])).toBeNull()
    expect(won.game.guesses).toEqual([{ name: ANSWER, result: 'correct' }])

    localStorage.clear()
    const lost = play(everyKind)
    WRONG.forEach(lost.guess)
    expect(lost.guess(ANSWER)).toBeNull()
    expect(lost.game).toMatchObject({ won: false, stage: 5 })
    expect(lost.game.guesses).toHaveLength(6)
  })
})

describe('judging a guess', () => {
  it('counts a close guess as wrong, and opens the next stage', () => {
    const player = play(everyKind)
    expect(player.guess(CLOSE)).toBe('partial')
    expect(player.game).toMatchObject({ over: false, stage: 1, guesses: [{ name: CLOSE, result: 'partial' }] })

    // Also on the last guess
    WRONG.slice(0, 4).forEach(player.guess)
    expect(player.guess('Invented diagnosis beta')).toBe('partial')
    expect(player.game).toMatchObject({ over: true, won: false })
  })

  it('refuses a repeat without using a guess', () => {
    const player = play(everyKind)
    player.guess(WRONG[0])
    expect(player.guess(WRONG[0])).toBe('repeat')
    expect(player.guess(' wrong ONE ')).toBe('repeat')
    expect(player.game).toMatchObject({ stage: 1, guesses: [{ name: WRONG[0] }] })
    expect(player.game.guesses).toHaveLength(1)
    expect(player.game.isGuessed('wrong one')).toBe(true)
    expect(player.game.isGuessed('Wrong')).toBe(false)
  })

  it('refuses a name that is not on the list, and an empty box, without using a guess', () => {
    const player = play(everyKind)
    expect(player.guess('Invented')).toBe('unlisted')
    expect(player.guess('  ')).toBeNull()
    expect(player.game).toMatchObject({ stage: 0, guesses: [] })
  })

  it('accepts the answer whether the space at the end is in the case, the list or what was typed', () => {
    const spaced = conditions.map((c) => ({ ...c, name: `${c.name} ` }))
    for (const [answer, list, typed] of [
      [`${ANSWER} `, conditions, ANSWER],
      [ANSWER, spaced, ANSWER],
      [`${ANSWER} `, spaced, ANSWER.toUpperCase()],
      [ANSWER, conditions, ` ${ANSWER} `],
    ] as const) {
      localStorage.clear()
      const player = play({ ...everyKind, answer }, [...list])
      expect(player.guess(typed)).toBe('correct')
      expect(player.game.won).toBe(true)
    }
  })
})

describe('stages', () => {
  it('opens one stage per wrong guess, whatever is in it', () => {
    const player = play(everyKind)
    const seen = () => {
      const { stages, picture } = player.game
      const { clue, hint, pictures, captions, labPanels, order } = stages.at(-1)!
      return {
        order,
        clue,
        hint,
        pictures: pictures.map((p) => p.label),
        captions: captions.map((c) => c.text),
        labs: labPanels.map((p) => p.name),
        onScreen: picture?.label,
      }
    }
    const nothing = { clue: null, hint: null, pictures: [], captions: [], labs: [] }

    expect(seen()).toEqual({ ...nothing, order: 0, clue: everyKind.clue, pictures: ['CT Axial'], onScreen: 'CT Axial' })
    player.guess(WRONG[0])
    expect(seen()).toEqual({ ...nothing, order: 1, hint: 'Invented hint for stage 1', onScreen: 'CT Axial' })
    player.guess(WRONG[1])
    expect(seen()).toEqual({ ...nothing, order: 2, hint: 'Invented hint for stage 2', pictures: ['XR'], onScreen: 'XR' })
    player.guess(WRONG[2])
    expect(seen()).toEqual({ ...nothing, order: 3, pictures: ['Pathology slide'], labs: ['CBC'], onScreen: 'Pathology slide' })
    player.guess(WRONG[3])
    expect(seen()).toEqual({ ...nothing, order: 4, captions: ['Invented study description'], onScreen: 'Pathology slide' })
    // An empty stage still uses the guess
    player.guess(WRONG[4])
    expect(seen()).toEqual({ ...nothing, order: 5, onScreen: 'Pathology slide' })
    expect(player.game.guesses).toHaveLength(5)
  })

  it('hands out only open stages, and all six once the game is over', () => {
    const player = play(everyKind)
    player.guess(WRONG[0])
    expect(player.game.stages.map((s) => s.order)).toEqual([0, 1])
    expect([0, 1, 2, 5].map(player.game.isOpen)).toEqual([true, true, false, false])
    expect(JSON.stringify(player.game.stages)).not.toContain('Invented hint for stage 2')

    player.guess(ANSWER)
    expect(player.game.stages.map((s) => s.order)).toEqual([0, 1, 2, 3, 4, 5])
    expect(player.game.isOpen(5)).toBe(true)
  })

  it('gives each stage the guess that was made while it was the newest', () => {
    const player = play(everyKind)
    player.guess(WRONG[0])
    player.guess(CLOSE)
    expect(player.game.stages.map((s) => s.guess?.result)).toEqual(['incorrect', 'partial', undefined])
    player.guess(ANSWER)
    expect(player.game.stages.map((s) => s.guess?.result)).toEqual([
      'incorrect', 'partial', 'correct', undefined, undefined, undefined,
    ])
  })
})

describe('the picture on screen', () => {
  it('stays where the player left it when a stage adds no picture', () => {
    const player = play(everyKind)
    WRONG.slice(0, 3).forEach(player.guess)
    player.show(1)
    player.guess(WRONG[3])
    expect(player.game.picture?.picture_no).toBe(1)
  })

  it('does not change when the game ends', () => {
    const player = play(everyKind)
    player.guess(WRONG[0])
    player.guess(ANSWER)
    expect(player.game.picture?.picture_no).toBe(1)
  })

  it('goes to a locked picture only once it is open', () => {
    const player = play(everyKind)
    player.show(2)
    expect(player.game.picture?.picture_no).toBe(1)
    player.guess(ANSWER)
    player.show(2)
    expect(player.game.picture?.picture_no).toBe(2)
  })

  it('goes to the first one when a stage adds several', () => {
    const series = everyKind.series.map((p) => (p.picture_no === 1 ? p : { ...p, stage_order: 1 }))
    const player = play({ ...everyKind, series })
    player.guess(WRONG[0])
    expect(player.game.stages[1].pictures.map((p) => p.picture_no)).toEqual([2, 3])
    expect(player.game.picture?.picture_no).toBe(2)
  })

  it('counts the others as new until the player looks at them, but none that was open from the start', () => {
    const newOnes = ({ game }: ReturnType<typeof play>) => series.filter(game.isNew).map((p) => p.picture_no)
    const series = everyKind.series.map((p) => (p.picture_no === 1 ? p : { ...p, stage_order: 1 }))
    const player = play({ ...everyKind, series })
    expect(newOnes(player)).toEqual([])
    player.guess(WRONG[0])
    expect(newOnes(player)).toEqual([3])
    player.show(3)
    expect(newOnes(player)).toEqual([])
    expect(allOpen.series.some(play(allOpen).game.isNew)).toBe(false)
  })

  it('is free to choose from the start when every picture is open', () => {
    const player = play(allOpen)
    player.show(3)
    player.guess(WRONG[0])
    expect(player.game.picture?.picture_no).toBe(3)
  })

  it('is always there in a case with one image and no hints', () => {
    const player = play(oneImage)
    WRONG.forEach(player.guess)
    expect(player.game).toMatchObject({ over: true, picture: { picture_no: 1 } })
  })
})

describe('coming back to a case', () => {
  it('finds the guesses, the picture and the image of every stack', () => {
    const first = play(everyKind)
    expect(first.game.slice).toBe(40)
    first.scroll(75)
    WRONG.slice(0, 2).forEach(first.guess)
    first.show(1)
    first.scroll(76)
    const { stages, guesses } = first.game
    first.leave()

    const second = play(everyKind)
    expect(second.game).toMatchObject({ guesses, stages, stage: 2, over: false, resumedGuesses: 2, slice: 76, picture: { picture_no: 1 } })
    second.guess(WRONG[2])
    expect(second.game).toMatchObject({ stage: 3, resumedGuesses: 2, picture: { picture_no: 3 } })
    second.leave()
    expect(play(everyKind).game.guesses).toHaveLength(3)
    expect(play(allOpen).game.guesses).toEqual([])
  })

  it('saves each guess at once, and the image when the page closes', () => {
    const player = play(everyKind)
    expect(getFeaturedGame(3)).toBeNull() // opening the page saves nothing
    player.guess(CLOSE)
    expect(getFeaturedGame(3)).toMatchObject({ guesses: [{ name: CLOSE, result: 'partial' }], finished: false, lastPictureNo: 1 })
    player.scroll(90)
    expect(getFeaturedGame(3)?.slices).toEqual({})
    window.dispatchEvent(new Event('pagehide'))
    expect(getFeaturedGame(3)?.slices).toEqual({ 1: 90 })
  })

  it('still marks the pictures the player hasn’t looked at', () => {
    const newOnes = ({ game }: ReturnType<typeof play>) => everyKind.series.filter(game.isNew).map((p) => p.picture_no)
    const player = play(everyKind)
    player.guess(ANSWER)
    player.show(2)
    player.leave()
    expect(newOnes(play(everyKind))).toEqual([3])
  })

  it('shows a finished game with the whole case open, and takes no more guesses', () => {
    WRONG.forEach(play(everyKind).guess)
    const again = play(everyKind)
    expect(again.game).toMatchObject({ over: true, won: false, stage: 5, resumedGuesses: 6 })
    expect(again.guess(ANSWER)).toBeNull()
  })

  it('survives a case that was uploaded again with fewer images or pictures', () => {
    const player = play(everyKind)
    WRONG.slice(0, 2).forEach(player.guess)
    player.scroll(0)
    player.show(1)
    player.scroll(119)
    player.leave()

    const [stack] = everyKind.series
    expect(play({ ...everyKind, series: [{ ...stack, slice_count: 60 }] }).game).toMatchObject({ slice: 59, picture: { picture_no: 1 } })
    const later = [{ ...stack, picture_no: 9 }, { ...stack, stage_order: 5 }]
    expect(play({ ...everyKind, series: later }).game).toMatchObject({ slice: 40, picture: { picture_no: 9 } })
  })

  describe('that the device had lost, while the page is open', () => {
    const { case_number, release_day } = everyKind
    const restore = (won: boolean, guess_count: number) =>
      act(() => {
        restoreFeaturedGames([{ case_number, release_day, won, guess_count, played_live: true, played_at: '2026-12-07T12:00:00Z' }])
      })

    it.each([[true, 1], [true, 3], [false, 6]])('shows how it went, and takes no more guesses (won: %s, guesses: %i)', (won, count) => {
      const player = play(everyKind)
      player.scroll(75)
      restore(won, count)
      expect(player.game).toMatchObject({ over: true, won, stage: count - 1, resumedGuesses: count })
      expect(player.game.stages).toHaveLength(6)
      expect(player.guess(WRONG[0])).toBeNull()
      player.show(2)
      player.leave()
      expect(getFeaturedGame(case_number)).toMatchObject({ finished: true, won, lastPictureNo: 2 })
      expect(submitFeaturedResult).not.toHaveBeenCalled()
    })

    it('goes on with the game on screen once a guess was made', () => {
      const player = play(everyKind)
      player.guess(WRONG[0])
      restore(true, 3)
      expect(player.game).toMatchObject({ over: false, guesses: [{ name: WRONG[0] }] })
      player.guess(ANSWER)
      expect(getFeaturedGame(case_number)).toMatchObject({ finished: true, guesses: [{ name: WRONG[0] }, { name: ANSWER }] })
    })
  })

  it('keeps nothing of a preview', () => {
    const player = play(everyKind, conditions, { preview: true })
    player.scroll(3)
    player.guess(ANSWER)
    player.leave()
    expect(Object.keys(localStorage)).toEqual([])
    expect(submitFeaturedResult).not.toHaveBeenCalled()
    expect(play(everyKind, conditions, { preview: true }).game.guesses).toEqual([])
  })
})

describe('the result', () => {
  const SUNDAY = everyKind.release_day
  const at = (time: string) => vi.setSystemTime(new Date(`2026-12-${time}-05:00`))

  beforeEach(() => {
    vi.useFakeTimers()
    at('06T12:00:00') // the Sunday of case 3
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  /** Lets the sending go on, without the clock. */
  const settle = () => vi.advanceTimersByTimeAsync(0)

  it('is sent once, with everything the database asks for', async () => {
    const player = play(everyKind)
    player.guess(WRONG[0])
    player.guess(CLOSE)
    await settle()
    expect(submitFeaturedResult).not.toHaveBeenCalled()

    vi.advanceTimersByTime(90_000)
    player.guess(ANSWER)
    // Already saved, before anything was sent
    expect(getFeaturedGame(3)).toMatchObject({ finished: true, won: true, startedDay: SUNDAY, releaseDay: SUNDAY })
    expect(getFeaturedStatistics()).toMatchObject({ played: 1, won: 1, distribution: [0, 0, 1, 0, 0, 0], weeklyStreak: 1 })
    await settle()
    expect(submitFeaturedResult.mock.calls).toEqual([
      [
        {
          case_id: 'case-3',
          case_number: 3,
          won: true,
          guess_count: 3,
          stages_unlocked: 2,
          guesses: [WRONG[0], CLOSE, ANSWER],
          player_hash: 'made-up-player-hash',
          played_live: true,
          time_to_complete_seconds: 90,
        },
      ],
    ])

    // Looking through the case afterwards, and coming back to it, sends nothing
    player.show(2)
    player.leave()
    play(everyKind).scroll(5)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(submitFeaturedResult).toHaveBeenCalledTimes(1)
  })

  it('of a loss has all six guesses and no time', async () => {
    WRONG.forEach(play(everyKind).guess)
    await settle()
    expect(submitFeaturedResult.mock.calls[0][0]).toMatchObject({ won: false, guess_count: 6, stages_unlocked: 5, guesses: WRONG })
    expect(submitFeaturedResult.mock.calls[0][0].time_to_complete_seconds).toBeUndefined()
  })

  it('is tried once more when it doesn’t arrive, and no more than that', async () => {
    submitFeaturedResult.mockResolvedValue({ saved: false, isFirstSolver: false })
    const player = play(everyKind)
    expect(player.guess(ANSWER)).toBe('correct')
    expect(player.game.over).toBe(true)
    await settle()
    expect(submitFeaturedResult).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(submitFeaturedResult).toHaveBeenCalledTimes(2)
    expect(submitFeaturedResult.mock.calls[1]).toEqual(submitFeaturedResult.mock.calls[0])
  })

  it('is sent once when the browser blocks storage', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    const player = play(everyKind)
    player.guess(ANSWER)
    player.scroll(9)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(submitFeaturedResult).toHaveBeenCalledTimes(1)
    blocked.mockRestore()
  })

  it('isn’t sent again by a second tab that finishes the same case', async () => {
    const [one, two] = [play(everyKind), play(everyKind)]
    one.guess(ANSWER)
    WRONG.forEach(two.guess)
    await settle()
    expect(submitFeaturedResult).toHaveBeenCalledTimes(1)
    expect(getFeaturedStatistics()).toMatchObject({ played: 1, won: 1 })
  })

  it('counts as live when the game started on Saturday night and ended on Sunday', async () => {
    at('12T23:50:00')
    const saturday = play(everyKind)
    saturday.guess(WRONG[0])
    saturday.leave()
    at('13T00:20:00')
    play(everyKind).guess(ANSWER)
    await settle()
    expect(submitFeaturedResult.mock.calls[0][0]).toMatchObject({ played_live: true, time_to_complete_seconds: 1800 })
    expect(getFeaturedStatistics().weeklyStreak).toBe(1)
  })

  it('counts as an archive game when only the pictures were looked at during the week', async () => {
    at('12T23:50:00')
    const saturday = play(everyKind)
    saturday.scroll(80)
    saturday.leave()
    at('13T00:20:00')
    const sunday = play(everyKind)
    expect(sunday.game.slice).toBe(80)
    sunday.guess(ANSWER)
    await settle()
    expect(submitFeaturedResult.mock.calls[0][0].played_live).toBe(false)
    expect(getFeaturedStatistics()).toMatchObject({ played: 1, won: 1, weeklyStreak: 0 })
  })
})
