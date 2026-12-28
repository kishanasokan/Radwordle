/** Friend matches on the player's own device (ANATOMY_PLAN.md §8). */
import { describe, expect, it } from 'vitest'
import { learn } from '@/lib/anatomy/friend'
import { findMarks, prepareLibrary, structureOf } from '@/lib/anatomy/library'
import { cleanName, filterText, friendName, pointsText, readCode, readFilters, type MatchState } from '@/lib/anatomy/match'
import { drawMatch } from '@/lib/anatomy/questions'
import { choose, isUsedUp, nextQuestion, scoreOf, shownIn, startMatchSession, versusScoreOf } from '@/lib/anatomy/session'
import { START_FILTERS } from '@/lib/anatomy/systems'
import { endOfMatch } from '@/lib/anatomy/wording'
import { inventedLibrary } from '../fixtures/anatomy/inventedLibrary'

const library = prepareLibrary(inventedLibrary, { base: '', path: '' })
const pool = findMarks(library, START_FILTERS)
const match = (change: Partial<MatchState> = {}): MatchState => ({
  status: 'ok', code: 'ABCDEF', game: 'battle', seconds: 7, marks: [], filters: 'all.any.1', library: '', me: 1, players: 2, friend_left: false,
  starts_in: 1000, is_longer: false, names: ['', ''], is_ready: [true, true], winners: [], scores: [0, 0], misses: [0, 0], is_done: [false, false], is_over: false, next: null, ...change,
})

describe('the marks of a match', () => {
  it('come once each, and those that came up lately come last', () => {
    const marks = drawMatch(pool, 20, [])
    expect(new Set(marks).size).toBe(20)
    expect(drawMatch(pool, 500, [])).toHaveLength(pool.length)
    const shown = pool.slice(0, pool.length - 5).map(({ id }) => id)
    expect(new Set(drawMatch(pool, 5, shown))).toEqual(new Set(pool.slice(-5)))
  })
})

describe('Blitz with a friend', () => {
  const marks = drawMatch(pool, 12, [])
  const start = (code = 'ABCDEF', picks: [string, string][] = []) => startMatchSession(library, code, marks, START_FILTERS, [], picks)

  it('gives both the same questions and choices, whatever they answer', () => {
    let [mine, theirs] = [start(), start()]
    let same = 0
    for (let i = 0; i < marks.length; i++) {
      expect(mine.mark).toBe(marks[i])
      expect(mine.choices).toEqual(theirs.choices)
      expect(mine.choices).toContain(structureOf(library, marks[i]).id)
      if (mine.choices.join() === startMatchSession(library, 'GHJKLM', marks.slice(i), START_FILTERS, [], []).choices.join()) same++
      mine = choose(library, mine, marks[i].structure)
      theirs = choose(library, theirs, theirs.choices.find((id) => id !== marks[i].structure)!)
      expect(isUsedUp(mine)).toBe(i === marks.length - 1)
      if (!isUsedUp(mine)) [mine, theirs] = [nextQuestion(library, mine), nextQuestion(library, theirs)]
    }
    expect([scoreOf(mine), scoreOf(theirs)]).toEqual([12, 0])
    expect([versusScoreOf(mine), versusScoreOf(theirs)]).toEqual([12, -12])
    expect(same).toBeLessThan(4)
  })

  it('goes on where it was after the page is loaded again', () => {
    const picks = marks.slice(0, 3).map(({ id, structure }) => [id, structure] as [string, string])
    const session = start('ABCDEF', picks)
    expect([session.mark, scoreOf(session), session.isAnswered]).toEqual([marks[3], 3, false])
    expect(shownIn(session)).toEqual(marks.slice(0, 4).map(({ id }) => id))
    expect(start('ABCDEF', [['of another match', 'x']]).mark).toBe(marks[0])
  })
})

describe('what the page knows of a match', () => {
  it('takes the start from the quickest answer', () => {
    const slow = learn(null, match({ starts_in: 4000 }), 0, 800)
    expect(slow.startsAt).toBe(4400)
    const quick = learn(slow, match({ starts_in: 3000 }), 1000, 1040)
    expect(quick.startsAt).toBe(4020)
    expect(learn(quick, match({ starts_in: 2500 }), 1100, 1900).startsAt).toBe(4020)
    expect(learn(quick, match({ starts_in: 2000, winners: [1] }), 9000, 9400).startsAt).toBe(11200)
  })

  it('never goes back when answers overtake each other', () => {
    const known = learn(null, match({ winners: [1, 2] }), 0, 10)
    expect(learn(known, match({ winners: [1] }), 0, 20)).toBe(known)
    expect(learn(known, match({ starts_in: null, winners: [1, 2] }), 0, 20)).toBe(known)
    const longer = learn(known, match({ winners: [1, 2], is_longer: true }), 0, 20)
    expect(learn(longer, match({ winners: [1, 2] }), 0, 20).state.is_longer).toBe(true)
    expect(learn(longer, match({ winners: [1, 2, 0] }), 0, 20).state.is_longer).toBe(false)
  })

  it('before the start, an answer to an older question changes nothing', () => {
    const known = learn(null, match({ starts_in: null, is_ready: [true, false] }), 100, 150)
    expect(learn(known, match({ starts_in: null, is_ready: [false, false] }), 50, 200)).toBe(known)
    expect(learn(known, match({ starts_in: 4000 }), 50, 200).startsAt).toBe(4125)
  })

  it('says who won, from each side', () => {
    const over = match({ winners: [1, 2, 1, 0, 1], is_over: true })
    expect(endOfMatch(over)).toMatchObject({ title: 'You won!', score: 3, says: '', shareScore: '3 to 1' })
    expect(endOfMatch({ ...over, me: 2 })).toMatchObject({ title: 'Your friend won', score: 1 })
    expect(endOfMatch({ ...over, names: ['Ana', 'Bo'], me: 2 }).title).toBe('Ana won')
    // A wrong answer takes a point away, also below 0
    expect(endOfMatch({ ...over, misses: [3, 0] })).toMatchObject({ title: 'Your friend won', score: 0, shareScore: '0 to 1' })
    expect(endOfMatch({ ...over, misses: [5, 0] }).shareScore).toBe('−2 to 1')
    expect(endOfMatch(match({ game: 'blitz', scores: [4, 4], is_over: true })).title).toBe('It’s a tie')
  })
})

it('filters survive as text, and nonsense is no filter', () => {
  const filters = { system: 'bone', scan: 'any', level: 1 } as const
  expect(readFilters(filterText(filters))).toEqual(filters)
  for (const text of ['', 'x.any.1', 'all.x.1', 'all.any.2', 'toString.any.1']) expect(readFilters(text)).toBeNull()
})

it('reads a room code from what was typed or pasted', () => {
  for (const text of ['ABC234', ' abc 234 ', 'abc-234', 'https://radiordle.org/a/ABC234', 'radiordle.org/a/abc234?x=1', 'ABC234XYZ']) expect(readCode(text)).toBe('ABC234')
  expect(readCode('io01')).toBe('')
})

it('names are one short line, and a friend without one is a friend', () => {
  expect(cleanName('  Ana \n\u200b Bo  ')).toBe('Ana Bo')
  expect(cleanName('abcdefghijklmno pq')).toBe('abcdefghijklmno')
  expect(friendName(match({ names: ['Ana', 'Bo'], me: 2 }))).toBe('Ana')
  expect(friendName(match({ names: ['Ana'] }))).toBe('Friend')
  expect(pointsText(-3)).toBe('−3')
})
