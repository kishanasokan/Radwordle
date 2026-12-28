/** The skeleton of Learn Anatomy: his height, and what he says when. */
import { describe, expect, it } from 'vitest'
import { feetText, headHeight, heightAt, LANDMARKS, leadLine, ODD_THINGS, oddThingAt, OWN_HEIGHT, passedAt, reactTo, tallerThan } from '@/lib/anatomy/pet'

const right = (count: number, best = 0) => reactTo({ isRight: true, count, best, number: count })

describe('the pile', () => {
  it('starts with two books, and then every second thing is odd, in order', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((place) => oddThingAt(place)?.id ?? 'book')).toEqual(['book', 'book', 'coffee', 'book', 'instantNoodles', 'book', 'oldPizza'])
    expect(oddThingAt(2 + ODD_THINGS.length * 2)?.id).toBe('coffee')
  })
  it('grows with each answer by the thickness of what came under him, however long the run', () => {
    expect(headHeight(0)).toBe(OWN_HEIGHT)
    for (let count = 1; count <= 500; count++) expect(headHeight(count) - headHeight(count - 1)).toBe(heightAt(count - 1))
  })
})

describe('what he is taller than', () => {
  it('goes up one at a time, from nothing to the Eiffel Tower', () => {
    expect(tallerThan(0)).toBe('His real height')
    expect(tallerThan(1)).toBe('Nearly a fridge')
    expect(tallerThan(2)).toBe('Taller than a fridge')
    const passed = Array.from({ length: 700 }, (_, count) => passedAt(count)).filter((landmark, i, all) => landmark && landmark !== all[i - 1])
    expect(passed).toEqual(LANDMARKS)
  })
  it('is given in feet and inches', () => {
    expect(feetText(OWN_HEIGHT)).toBe('4 ft 6 in')
    expect(feetText(182.88)).toBe('6 ft')
    expect(feetText(33000)).toBe('1,082 ft')
  })
})

describe('what he does after an answer', () => {
  it('a new best comes before anything else', () => {
    expect(right(5, 4)).toMatchObject({ mood: 'wow', act: 'party', says: expect.stringMatching(/best|ever been/i) })
    expect(right(4, 4).says).toMatch(/pencil|tiptoes/)
    expect(right(7, 4).says).not.toMatch(/best/i)
  })
  it('he names what he has just passed', () => {
    const count = Array.from({ length: 50 }, (_, i) => i).find((i) => passedAt(i)?.id === 'giraffe')!
    expect(right(count)).toMatchObject({ act: 'party', says: 'So that’s what its face looks like.' })
  })
  it('a wrong answer never has a party, and most books come without words', () => {
    expect(reactTo({ isRight: false, count: 9, best: 3, number: 10 })).toMatchObject({ mood: 'sad', act: 'slip' })
    expect(right(12).says).toBeUndefined()
  })
})

describe('with a friend', () => {
  it('he speaks when the lead changes, and otherwise keeps quiet', () => {
    expect(leadLine({ before: 1, now: 2, number: 9, spokeAt: 0 })).toBeUndefined()
    expect(leadLine({ before: 1, now: 0, number: 9, spokeAt: 0 })).toBeUndefined()
    expect(leadLine({ before: 0, now: 1, number: 9, spokeAt: 0 })).toBeTruthy()
    expect(leadLine({ before: 0, now: -1, number: 9, spokeAt: 7 })).toBeUndefined()
  })
})
