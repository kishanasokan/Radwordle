// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useFeaturedGame } from '@/hooks/useFeaturedGame'
import type { FeaturedCase } from '@/types/featured'
import { releasedCases } from '../fixtures/featured/cases'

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

function play(featuredCase: FeaturedCase, list = conditions) {
  const { result } = renderHook(() => useFeaturedGame(featuredCase, list))
  return {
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
