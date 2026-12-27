import { describe, expect, it } from 'vitest'
import { answerTo, chanceOf, findTakenOut, inOrder, notesPath, tally, type ArrowAnswer, type ArrowNotes } from '@/lib/anatomy/arrowCheck'

const note = (level: 'least' | 'fairly' | 'most', why = 'x') => ({ level, why, by: 'claude' as const, tip: [10, 20] as [number, number], from: [1, 0] as [number, number] })
const mark = (id: string, scan = 's', image = 3) => ({ id, scan, image })
const answer = (verdict: ArrowAnswer['verdict'], tip: [number, number] = [10, 20]): ArrowAnswer => ({ verdict, shown_image: 3, shown_tip: tip, library: '0123456789ab' })

const notes: ArrowNotes = { sure: note('most'), fair: note('fairly'), nerve: note('least', 'got 5 of 12 nerves right'), vessel: note('least', 'got 16 of 25 vessels right'), hard: note('least', 'Placed by Claude, and hard to be sure of on this scan') }
const marks = Object.keys(notes).map((id) => mark(id))

describe('the arrow check', () => {
  it('starts with the least certain, by the blind test within a level', () => {
    expect(inOrder(marks, notes).map(({ id }) => id)).toEqual(['hard', 'nerve', 'vessel', 'fair', 'sure'])
    expect(chanceOf(notes.nerve)).toBeCloseTo(5 / 12)
  })

  it('the game leaves out the least certain until they are agreed with, and whatever is wrong', () => {
    expect(findTakenOut(marks, notes, {})).toEqual(['nerve', 'vessel', 'hard'])
    expect(findTakenOut(marks, notes, { nerve: answer('good'), vessel: answer('unsure'), sure: answer('name'), fair: answer('unsure') })).toEqual(['sure', 'vessel', 'hard'])
  })

  it('an answer no longer counts once the arrow has moved', () => {
    const answers = { sure: answer('remove', [10, 25]), nerve: answer('good', [11, 20]) }
    expect(answerTo(marks[0], notes, answers)).toBeNull()
    expect(findTakenOut(marks, notes, answers)).toEqual(['nerve', 'vessel', 'hard'])
  })

  it('counts only decided answers', () => {
    expect(tally(marks, notes, { sure: answer('good'), fair: answer('moved'), hard: answer('unsure') })).toEqual({ total: 5, checked: 2, good: 1 })
  })

  it('finds the notes beside the library', () => {
    expect(notesPath('anatomy/library/0123456789ab.json')).toBe('anatomy/confidence/0123456789ab.json')
  })
})
