import { describe, expect, it } from 'vitest'
import { getProgress, goalsOf } from '@/lib/anatomy/badges'
import { canPlay, countStructures, findMarks, judgeAnswer, prepareLibrary, structureOf } from '@/lib/anatomy/library'
import { drawMark, makeChoices } from '@/lib/anatomy/questions'
import { choose, guess, isLost, marksToLoad, nextQuestion, scoreOf, showAnswer, shownIn, startSession, type Session } from '@/lib/anatomy/session'
import { BODY_SYSTEMS, systemOf, type Filters } from '@/lib/anatomy/systems'
import type { AnatomyStructure } from '@/types/anatomy'
import { inventedLibrary } from '../fixtures/anatomy/inventedLibrary'

/** Which question comes next, and the three games (ANATOMY_PLAN.md §3). */

const library = prepareLibrary(inventedLibrary, { base: '', path: '' })
const EVERYTHING: Filters = { system: 'all', scan: 'any', level: 1 }
const pool = findMarks(library, EVERYTHING)

/** The same numbers in every run. */
function seeded(seed: number) {
  let at = seed
  return () => (at = (at * 16807) % 2147483647) / 2147483647
}

describe('filters', () => {
  const ids = (filters: Partial<Filters>) => findMarks(library, { ...EVERYTHING, ...filters })

  it('take a body system, a scan type and a level', () => {
    expect(ids({}).length).toBe(inventedLibrary.marks.length)
    expect(ids({ scan: 'mr' }).every((mark) => mark.scan === 'inventmr')).toBe(true)
    expect(ids({ system: 'muscle' }).map((mark) => mark.structure)).toEqual(['psoas-major', 'erector-spinae', 'rectus-abdominis'])
    expect(ids({ system: 'msk' }).length).toBe(ids({ system: 'muscle' }).length + ids({ system: 'bone' }).length + 2)
    expect(ids({ system: 'major' }).map((mark) => mark.structure)).toContain('kidney')
  })

  it('Hard includes Normal', () => {
    const [normal, hard] = ([0, 1] as const).map((level) => ids({ level }).map((mark) => mark.id))
    expect(hard).toEqual(expect.arrayContaining(normal))
    expect(normal.length).toBeLessThan(hard.length)
  })

  it('a choice with fewer than 12 structures can’t be played', () => {
    expect(canPlay(library, EVERYTHING)).toBe(true)
    expect(countStructures(ids({ system: 'gu' }))).toBe(2)
    expect(canPlay(library, { ...EVERYTHING, system: 'gu' })).toBe(false)
  })

  it('a structure counts for one body system only, also as a major organ', () => {
    expect(systemOf(library.structures.get('liver')!)).toBe('gi')
    expect(systemOf({ groups: ['major', 'gu'] } as never)).toBe('gu')
    expect(systemOf(library.structures.get('femur')!)).toBe('msk')
    expect(systemOf(library.structures.get('aorta')!)).toBeNull()
  })
})

describe('the order of questions', () => {
  it('every mark comes up once before any comes back, in every round order', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const random = seeded(seed)
      let shown: string[] = []
      const first: string[] = []
      for (let i = 0; i < pool.length; i++) {
        const next = drawMark(pool, shown, random)
        shown = next.shown
        first.push(next.mark.id)
      }
      expect(new Set(first).size).toBe(pool.length)
    }
  })

  it('later rounds never bring one back before half of the others were shown, nor a structure within 10', () => {
    // The kidney is on two scans, as in the real library
    const twice = [...pool, { ...pool.find((mark) => mark.structure === 'kidney')!, id: 'kidney2' }]
    for (let seed = 1; seed <= 20; seed++) {
      const random = seeded(seed)
      let shown: string[] = []
      const order: { id: string; structure: string }[] = []
      for (let i = 0; i < twice.length * 6; i++) {
        const next = drawMark(twice, shown, random)
        shown = next.shown
        order.push(next.mark)
      }
      order.forEach(({ id, structure }, i) => {
        const before = order.slice(Math.max(0, i - Math.floor(twice.length / 2)), i)
        expect(before.map((mark) => mark.id)).not.toContain(id)
        // The last question of a round has no other to change places with
        const isLast = i === twice.length - 1 || (i >= twice.length && (i + 1 - twice.length) % Math.ceil(twice.length / 2) === 0)
        if (!isLast) expect(order.slice(Math.max(0, i - 10), i).map((mark) => mark.structure)).not.toContain(structure)
      })
    }
  })

  it('works with a single mark, and with ids that left the library', () => {
    const one = pool.slice(0, 1)
    expect(drawMark(one, [one[0].id]).mark).toBe(one[0])
    expect(drawMark(one, ['gone', one[0].id]).shown).toEqual(['gone', one[0].id])
  })
})

describe('Blitz’s choices', () => {
  it('are four, from the same scan type, with none that would also be right or close', () => {
    for (const mark of pool) {
      for (let seed = 1; seed <= 10; seed++) {
        const choices = makeChoices(library, mark, pool, seeded(seed))
        expect(new Set(choices).size).toBe(4)
        expect(choices).toContain(mark.structure)
        for (const id of choices.filter((choice) => choice !== mark.structure)) {
          expect(library.judge(mark.structure, library.structures.get(id)!.name).result).toBe('wrong')
          expect(inventedLibrary.marks.some((other) => other.structure === id && other.scan === mark.scan)).toBe(true)
        }
      }
    }
  })

  it('others of the same group are good wrong ones, and what could be right too is not', () => {
    const bones = pool.filter((mark) => mark.scan === 'inventxr')
    const femoralHead = bones.find((mark) => mark.structure === 'femoral-head')!
    const offered = (close: AnatomyStructure['close']) => {
      const structures = inventedLibrary.structures.map((entry) => (entry.id === 'femoral-head' ? { ...entry, close } : entry.id === 'femur' ? { ...entry, close: [] } : entry))
      const own = prepareLibrary({ ...inventedLibrary, structures }, { base: '', path: '' })
      return new Set(Array.from({ length: 40 }, (_, i) => makeChoices(own, femoralHead, bones, seeded(i + 1))).flat())
    }
    for (const hint of ['group', 'sibling'] as const) expect(offered([['femur', 'near', hint]])).toContain('femur')
    for (const hint of ['place', 'like', undefined] as const) expect(offered([['femur', 'near', hint]])).not.toContain('femur')
    expect(offered([['femur', 'broad', 'group']])).not.toContain('femur')
    expect(offered([['femur', 'part', 'part']])).not.toContain('femur')
  })

  it('are never something else at the tip of the arrow', () => {
    const bones = pool.filter((mark) => mark.scan === 'inventxr')
    const asked = bones.find((mark) => mark.structure === 'sacroiliac-joint')!
    const offered = (more: object) => new Set(Array.from({ length: 40 }, (_, i) => makeChoices(library, { ...asked, ...more }, bones, seeded(i + 1))).flat())
    expect(offered({})).toContain('obturator-foramen')
    expect(offered({ near: ['obturator-foramen'] })).not.toContain('obturator-foramen')
    expect(offered({ parts: ['obturator-foramen'] })).not.toContain('obturator-foramen')
  })

  it('the right one is in every place', () => {
    const places = Array.from({ length: 60 }, (_, i) => makeChoices(library, pool[0], pool, seeded(i + 1)).indexOf(pool[0].structure))
    expect(new Set(places)).toEqual(new Set([0, 1, 2, 3]))
  })

  it('take the player’s own level first', () => {
    const easy = findMarks(library, { ...EVERYTHING, level: 0 })
    const femur = easy.find((mark) => mark.structure === 'femur')!
    const easyBones = easy.filter((mark) => mark.scan === 'inventxr' && mark.structure !== 'femur' && mark.structure !== 'femoral-head')
    expect(makeChoices(library, femur, easy, seeded(3))).toEqual(expect.arrayContaining(easyBones.map((mark) => mark.structure)))
  })
})

describe('naming something else that the arrow lies on', () => {
  const kidney = { ...pool.find((mark) => mark.structure === 'kidney')!, parts: ['gallbladder'], near: ['spleen'] }

  it('gets another try, and a message that says why', () => {
    expect(judgeAnswer(library, kidney, 'gallbladder')).toMatchObject({ result: 'close', hint: 'inside', matched: 'Gallbladder' })
    expect(judgeAnswer(library, kidney, 'spleen')).toMatchObject({ result: 'close', hint: 'place', matched: 'Spleen' })
    expect(judgeAnswer(library, { ...kidney, parts: undefined, near: undefined }, 'spleen').result).toBe('wrong')
    expect(judgeAnswer(library, kidney, 'kidney').result).toBe('right')
    expect(judgeAnswer(library, kidney, 'cerebellum').result).toBe('wrong')
    expect(judgeAnswer(library, kidney, ' ').result).toBe('empty')
  })

  it('never ends a streak', () => {
    const session = guess(library, startSession(library, 'streak', EVERYTHING, [], kidney, seeded(4)), 'spleen')
    expect(session).toMatchObject({ isAnswered: false, hint: 'place', closeGuesses: 1 })
    expect(isLost(guess(library, session, 'kidney'))).toBe(false)
  })

  it('one that no game asks is still named in Review mode', () => {
    const marks = inventedLibrary.marks.map((mark) => (mark.structure === 'liver' ? { ...mark, ask: false as const } : mark))
    const own = prepareLibrary({ ...inventedLibrary, marks }, { base: '', path: '' })
    expect(own.marks.some((mark) => mark.structure === 'liver')).toBe(false)
    expect(own.named.some((mark) => mark.structure === 'liver')).toBe(true)
  })
})

describe('a game', () => {
  const name = (session: Session) => structureOf(library, session.mark).name
  const right = (session: Session) => guess(library, session, name(session))
  const wrong = (session: Session) => guess(library, session, 'xqzw jjk')
  const start = (game: Session['game']) => startSession(library, game, EVERYTHING, [], undefined, seeded(4))
  const next = (session: Session) => nextQuestion(library, session, seeded(session.log.length + 7))

  it('Learn: yellow keeps the question open, and then right counts', () => {
    let session = startSession(library, 'learn', EVERYTHING, [], pool.find((mark) => mark.structure === 'putamen'))
    session = guess(library, session, 'caudate')
    expect(session).toMatchObject({ hint: 'place', closeGuesses: 1, isAnswered: false, log: [] })
    session = guess(library, session, '')
    expect(session.closeGuesses).toBe(1)
    session = guess(library, session, 'putamen')
    expect(session).toMatchObject({ hint: null, isAnswered: true, log: [{ result: 'close' }] })
    expect(scoreOf(session)).toBe(1)
    // The answer stands
    expect(guess(library, session, 'liver')).toBe(session)
    expect(showAnswer(session)).toBe(session)
  })

  it('Learn: a wrong one comes back once, 10 questions later', () => {
    let session = wrong(start('learn'))
    const missed = session.mark
    const order: string[] = []
    for (let i = 0; i < 30; i++) {
      session = next(session)
      order.push(session.mark.id)
      session = session.mark === missed ? wrong(session) : right(session)
    }
    expect(order.indexOf(missed.id)).toBe(10)
    expect(order.filter((id) => id === missed.id)).toHaveLength(1)
  })

  it('Learn: showing the answer counts as wrong', () => {
    const session = showAnswer(start('learn'))
    expect(session).toMatchObject({ isAnswered: true, log: [{ result: 'wrong', said: '' }], again: [{ at: 11 }] })
    expect(isLost(session)).toBe(false)
  })

  it('Streak: yellow never ends it, a wrong answer does', () => {
    let session = startSession(library, 'streak', EVERYTHING, [], pool.find((mark) => mark.structure === 'abdominal-aorta'))
    for (let i = 0; i < 5; i++) session = guess(library, session, 'aorta')
    expect(isLost(session)).toBe(false)
    session = right(session)
    expect(isLost(session)).toBe(false)
    session = wrong(next(session))
    expect(isLost(session)).toBe(true)
    expect(scoreOf(session)).toBe(1)
    expect(session.again).toEqual([])
  })

  it('Blitz: four choices each time, and the game goes on after a wrong one', () => {
    let session = start('blitz')
    expect(session.choices).toHaveLength(4)
    const other = session.choices.find((id) => id !== session.mark.structure)!
    session = choose(library, session, other)
    expect(session.log).toEqual([{ mark: session.mark, result: 'wrong', picked: other, said: library.structures.get(other)!.name }])
    session = next(session)
    session = choose(library, session, session.mark.structure)
    expect(scoreOf(session)).toBe(1)
    expect(isLost(session)).toBe(false)
  })

  it('knows the next two questions, and they are the ones that come', () => {
    let session = wrong(start('learn'))
    for (let i = 0; i < 25; i++) {
      const [expected, after] = marksToLoad(session)
      session = next(session)
      expect(session.mark.id).toBe(expected.id)
      session = right(session)
      expect(marksToLoad(session)[0].id).toBe(after.id)
    }
  })

  it('the next game goes on where this one stopped, without the questions nobody saw', () => {
    let session = start('streak')
    const seen = [session.mark.id]
    for (let i = 0; i < 4; i++) {
      session = next(right(session))
      seen.push(session.mark.id)
    }
    expect(shownIn(session)).toEqual(seen)
    const later = startSession(library, 'learn', EVERYTHING, shownIn(session))
    expect(seen).not.toContain(later.mark.id)
  })

  it('works with only one mark', () => {
    const tiny = prepareLibrary({ ...inventedLibrary, marks: inventedLibrary.marks.slice(0, 1) }, { base: '', path: '' })
    let session = startSession(tiny, 'learn', EVERYTHING, [])
    for (let i = 0; i < 5; i++) session = nextQuestion(tiny, guess(tiny, session, 'liver'))
    expect(session.mark.structure).toBe('liver')
  })
})

describe('badges', () => {
  it('goals are the planned ones, and go down with fewer marks', () => {
    expect(goalsOf('neuro', 180)).toEqual([50, 300, 1000])
    expect(goalsOf('neuro', 400)).toEqual([50, 300, 1000])
    // The plan's example: GU at 19 marks would be gold at about 110
    expect(goalsOf('gu', 19)).toEqual([5, 35, 105])
  })

  it('progress is always the sum of the counts, each structure in one body system', () => {
    const random = seeded(9)
    for (let i = 0; i < 50; i++) {
      const counts = Object.fromEntries(
        inventedLibrary.structures.map(({ id }): [string, [number, number]] => [id, [50, Math.floor(random() * 50)]])
      )
      const progress = getProgress(library, counts)
      const total = BODY_SYSTEMS.reduce((sum, system) => sum + progress[system].right, 0)
      const answers = inventedLibrary.structures.filter(({ groups }) => groups)
      expect(total).toBe(answers.reduce((sum, { id }) => sum + counts[id][1], 0))
    }
  })

  it('a badge comes with the last right answer it takes, and the next goal follows', () => {
    const at = (right: number) => getProgress(library, { kidney: [right, right] }).gu
    const [bronze, silver, gold] = goalsOf('gu', 2)
    expect(at(bronze - 1)).toMatchObject({ tier: 0, next: { tier: 1, goal: bronze } })
    expect(at(bronze).tier).toBeGreaterThanOrEqual(1)
    expect(silver).toBeLessThanOrEqual(gold)
    expect(at(gold)).toMatchObject({ tier: 3, next: null, right: gold })
  })
})
