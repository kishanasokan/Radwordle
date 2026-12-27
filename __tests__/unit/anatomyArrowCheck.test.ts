import { describe, expect, it } from 'vitest'
import { answerTo, findMissing, findPlain, findTakenOut, inHighlightOrder, inOrder, notesPath, tally, type ArrowAnswer, type ArrowNotes } from '@/lib/anatomy/arrowCheck'

const note = (level: 'least' | 'fairly' | 'most', first: number) => ({ level, first, why: 'x', by: 'claude' as const, tip: [10, 20] as [number, number], from: [1, 0] as [number, number] })
const mark = (id: string, scan = 's', image = 3) => ({ id, scan, image })
const answer = (verdict: ArrowAnswer['verdict'], tip: [number, number] = [10, 20]): ArrowAnswer => ({ verdict, shown_image: 3, shown_tip: tip, library: '0123456789ab' })

const notes: ArrowNotes = { sure: note('most', 9), fair: note('fairly', 6), nerve: note('least', 2), vessel: note('least', 4), hard: note('least', 1) }
const marks = Object.keys(notes).map((id) => mark(id))

describe('the arrow check', () => {
  it('starts with the most likely to be wrong', () => {
    expect(inOrder(marks, notes).map(({ id }) => id)).toEqual(['hard', 'nerve', 'vessel', 'fair', 'sure'])
  })

  it('the game leaves out the least certain until they are agreed with, and whatever is wrong', () => {
    expect(findTakenOut(marks, notes, {})).toEqual(['nerve', 'vessel', 'hard'])
    expect(findTakenOut(marks, notes, { nerve: answer('good'), vessel: answer('unsure'), sure: answer('name'), fair: answer('unsure') })).toEqual(['sure', 'vessel', 'hard'])
  })

  it('a structure is out of the game until one arrow of it counts', () => {
    const list = [{ ...mark('nerve'), structure: 'a' }, { ...mark('hard'), structure: 'a' }, { ...mark('vessel'), structure: 'b' }, { ...mark('fair'), structure: 'b' }]
    expect([...findMissing(list, notes, {})]).toEqual(['a'])
    expect([...findMissing(list, notes, { nerve: answer('good') })]).toEqual([])
    expect([...findMissing(list, notes, { nerve: answer('good'), fair: answer('remove') })]).toEqual(['b'])
  })

  it('an answer no longer counts once the arrow has moved', () => {
    const answers = { sure: answer('remove', [10, 25]), nerve: answer('good', [11, 20]) }
    expect(answerTo(marks[0], notes, answers)).toBeNull()
    expect(findTakenOut(marks, notes, answers)).toEqual(['nerve', 'vessel', 'hard'])
  })

  it('counts only decided answers', () => {
    expect(tally(marks, notes, { sure: answer('good'), fair: answer('moved'), hard: answer('unsure') })).toEqual({ total: 5, checked: 2, good: 1 })
  })

  it('judges a highlight apart from its arrow, and again once the outline changed', () => {
    const highlight = (level: 'least' | 'most') => ({ level, why: 'x', shape: '0a0a0a0a' })
    const some: ArrowNotes = { ...notes, sure: { ...notes.sure, highlight: highlight('most') }, nerve: { ...notes.nerve, highlight: highlight('least') } }
    expect(inHighlightOrder(marks, some).map(({ id }) => id)).toEqual(['nerve', 'sure'])
    expect(findPlain(marks, some, {})).toEqual(['nerve'])
    expect(findPlain(marks, some, { nerve: { verdict: 'good', shape: '0a0a0a0a' }, sure: { verdict: 'bad', shape: '0a0a0a0a' } })).toEqual(['sure'])
    expect(findPlain(marks, some, { nerve: { verdict: 'good', shape: '0b0b0b0b' }, sure: { verdict: 'bad', shape: '0b0b0b0b' } })).toEqual(['nerve'])
    // The arrow stays in the game
    expect(findTakenOut([marks[0]], some, {})).toEqual([])
  })

  it('finds the notes beside the library', () => {
    expect(notesPath('anatomy/library/0123456789ab.json')).toBe('anatomy/confidence/0123456789ab.json')
  })
})
