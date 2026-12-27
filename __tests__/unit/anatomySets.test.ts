import { describe, expect, it } from 'vitest'
import { inventedLibrary } from '../fixtures/anatomy/inventedLibrary'
import { prepareLibrary } from '@/lib/anatomy/library'
import { findSets, marksInSet, planSet } from '@/lib/anatomy/sets'
import { guess, isUsedUp, marksToLoad, nextQuestion, showAnswer, shownIn, startSetSession } from '@/lib/anatomy/session'
import type { Filters } from '@/lib/anatomy/systems'
import type { AnatomyMark } from '@/types/anatomy'

const library = prepareLibrary(inventedLibrary, { base: '', path: 'anatomy/library/current.json' })
const EVERYTHING: Filters = { system: 'all', scan: 'any', level: 2 }
const set = (id: string) => library.sets.find((one) => one.id === id)!
const names = (marks: AnatomyMark[]) => marks.map(({ structure }) => structure)

describe('planning a set', () => {
  it('goes through one scan in scroll order, on the same images', () => {
    const plan = planSet(library, marksInSet(library, set('upper-abdomen'), EVERYTHING), [])
    expect(plan.map(({ image }) => image)).toEqual(plan.map(({ image }) => image).sort((a, b) => a - b))
    expect(names(plan).sort()).toEqual([...set('upper-abdomen').structures].sort())
    expect(new Set(plan.map(({ scan, from, to }) => `${scan} ${from} ${to}`)).size).toBe(1)
    for (const { image, from, to } of plan) expect(image >= from && image <= to).toBe(true)
  })

  it('leaves the marks of the library as they are', () => {
    const before = JSON.stringify(library.marks)
    planSet(library, marksInSet(library, set('deep-brain'), EVERYTHING), [])
    expect(JSON.stringify(library.marks)).toBe(before)
  })

  const mark = (id: string, structure: string, image: number, from: number, to: number, scan = 'inventct'): AnatomyMark => ({ id, scan, structure, file: id, image, first: image, last: image, from, to })
  const withMarks = (marks: AnatomyMark[]) => ({ ...library, marks })

  it('starts a new stack where images are missing', () => {
    const marks = [mark('a', 'liver', 5, 0, 10), mark('b', 'spleen', 12, 8, 17), mark('c', 'kidney', 30, 25, 35)]
    expect(planSet(withMarks(marks), marks, []).map(({ id, from, to }) => [id, from, to])).toEqual([['a', 0, 17], ['b', 0, 17], ['c', 25, 35]])
    // Another mark's images fill the gap
    const other = mark('d', 'stomach', 21, 16, 26)
    expect(planSet(withMarks([...marks, other]), marks, []).map(({ from, to }) => [from, to])).toEqual([[0, 35], [0, 35], [0, 35]])
  })

  it('asks each structure once, most of them on one scan, and takes other scans next time', () => {
    const marks = [
      mark('a1', 'liver', 5, 0, 20), mark('a2', 'spleen', 7, 0, 20), mark('a3', 'liver', 9, 0, 20),
      mark('b1', 'liver', 2, 0, 9, 'inventmr'), mark('b2', 'spleen', 3, 0, 9, 'inventmr'), mark('b3', 'kidney', 4, 0, 9, 'inventmr'),
      mark('c1', 'liver', 0, 0, 0, 'inventxr'), mark('c2', 'spleen', 0, 0, 0, 'inventxr'), mark('c3', 'stomach', 0, 0, 0, 'inventxr'),
    ]
    const plan = planSet(withMarks(marks), marks, [])
    expect(plan.map(({ id }) => id)).toEqual(['b1', 'b2', 'b3', 'c3'])
    expect(planSet(withMarks(marks), marks, plan.map(({ id }) => id)).slice(0, 2).map(({ id }) => id)).toEqual(['c1', 'c2'])
  })

  it('shows sets with at least three structures on one scan under the filters', () => {
    const found = (change: Partial<Filters>) => findSets(library, { ...EVERYTHING, ...change }).map((one) => one.set.id)
    expect(found({})).toEqual(['upper-abdomen', 'deep-brain', 'hip'])
    expect(found({ system: 'neuro' })).toEqual(['deep-brain'])
    expect(found({ system: 'msk' })).toEqual(['hip'])
    expect(found({ scan: 'ct' })).not.toContain('deep-brain')
    // Two on each of three scans
    const marks = ['inventct', 'inventmr', 'inventxr'].flatMap((scan) => [mark(`${scan}1`, 'liver', 0, 0, 0, scan), mark(`${scan}2`, scan === 'inventxr' ? 'stomach' : 'spleen', 0, 0, 0, scan)])
    expect(findSets(withMarks(marks), EVERYTHING)).toEqual([])
  })
})

describe('a game with a set', () => {
  it('asks wrong ones again after the others, then ends', () => {
    let session = startSetSession(library, set('hip'), EVERYTHING, ['before'])
    const { total } = session.set!
    expect(total).toBe(4)
    const asked: string[] = []
    for (let i = 0; i < total; i++) {
      expect(shownIn(session).at(-1)).toBe(session.mark.id)
      asked.push(session.mark.structure)
      session = i === 1 ? showAnswer(session) : guess(library, session, library.structures.get(session.mark.structure)!.name)
      expect(isUsedUp(session)).toBe(false)
      const [expected] = marksToLoad(session)
      session = nextQuestion(library, session)
      expect(session.mark).toEqual(expected)
    }
    expect(new Set(asked).size).toBe(total)
    expect(session.mark.structure).toBe(asked[1])
    session = showAnswer(session)
    expect(isUsedUp(session)).toBe(true)
    expect(session.log).toHaveLength(5)
  })
})
