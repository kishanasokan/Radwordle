import { describe, expect, it } from 'vitest'
import { prepareLibrary } from '@/lib/anatomy/library'
import { countPlaces, findScan, firstScan, itemsOf, layOutNames, nearestNamed, placeNear, placeOn, placesOn, reviewOf, type Place } from '@/lib/anatomy/review'
import { inventedLibrary, inventedReview } from '../fixtures/anatomy/inventedLibrary'

const load = (takenOut?: string[]) => prepareLibrary(inventedLibrary, { base: '', path: 'anatomy/library/current.json', takenOut })
const library = load()
const scan = library.scans.get('inventct')!
const review = inventedReview('inventct')!
const items = itemsOf(library, scan, review)
const item = (id: string) => items.find((entry) => entry.id === id)!

describe('what Review names', () => {
  it('lists every structure of the scan by name', () => {
    expect(items).toHaveLength(18)
    expect(items[0].structure.name).toBe('Abdominal aorta')
  })

  it('leaves out a structure whose mark was taken out of the game', () => {
    const taken = itemsOf(load(['ctliver']), scan, review)
    expect(taken).toHaveLength(17)
    expect(taken.some(({ id }) => id === 'liver')).toBe(false)
  })

  it('shows a mark on its own image and as far around it as the scan says', () => {
    const { image } = item('celiac-trunk')
    expect(placeOn(item('celiac-trunk'), image, 0)).not.toBeNull()
    expect(placeOn(item('celiac-trunk'), image + 1, 0)).toBeNull()
    expect(placeOn(item('celiac-trunk'), image - 1, 1)).not.toBeNull()
    expect(placeOn(item('celiac-trunk'), image + 2, 1)).toBeNull()
  })

  it('never draws an outline on an image it wasn’t made for', () => {
    expect(placeOn(item('liver'), 26, 1)?.outline).toBeTruthy()
    // Outlined through the scan, so it ends with its last outline
    expect(placeOn(item('liver'), 27, 1)).toBeNull()
    const [image, outline] = Object.entries(item('liver').outlines!)[0]
    expect(placeOn({ ...item('liver'), outlines: { [image]: outline } }, 27, 1)).toMatchObject({ outline: undefined })
  })

  it('counts the names of each image, and finds the closest image that has some', () => {
    const counts = countPlaces(items, scan.review, 1)
    expect(counts).toHaveLength(40)
    expect(counts[20]).toBe(placesOn(items, 20, 1).length)
    expect(nearestNamed([0, 0, 0, 2, 0], 1)).toBe(3)
    expect(nearestNamed([1, 0, 0, 0], 3)).toBe(0)
    expect(nearestNamed([0, 0], 0)).toBeNull()
  })

  it('finds the structure closest to a tap, but none far from it', () => {
    const places = placesOn(items, 20, 1)
    expect(placeNear(places, [225, 275], 30)?.item.id).toBe('liver')
    expect(placeNear(places, [10, 10], 30)).toBeNull()
  })
})

describe('opening it', () => {
  it('starts with a head, and finds a scan by its type and body area', () => {
    expect(firstScan(library)).toBe('inventmr')
    expect(findScan(library, 'ct', 'abdomen')).toBe('inventct')
    expect(findScan(library, 'ct', 'head')).toBeNull()
    expect(findScan(library, 'xr')).toBe('inventxr')
  })

  it('raises the level when a missed structure needs it', () => {
    const mark = (id: string) => library.marks.find(({ structure }) => structure === id)!
    expect(reviewOf(library, mark('red-nucleus'), 0)).toMatchObject({ scan: 'inventmr', structure: 'red-nucleus', level: 2 })
    expect(reviewOf(library, mark('liver'), 1).level).toBe(1)
  })
})

describe('the names beside the scan', () => {
  const place = (x: number, y: number) => ({ spot: [x, y, 1, -1] }) as unknown as Place
  const size = { width: 1000, height: 1000 }

  it.each([1, 2, 5, 24, 70])('keeps %i names in the picture and apart from each other', (count) => {
    // All close together near the bottom, which is the hardest
    const places = Array.from({ length: count }, (_, i) => place(400 + ((i * 37) % 200), 900 + ((i * 13) % 100)))
    const names = layOutNames(places, size, 40)
    expect(names).toHaveLength(count)
    for (const side of ['left', 'right']) {
      const ys = names.filter((name) => name.side === side).map(({ y }) => y).sort((a, b) => a - b)
      const step = Math.min(40, 968 / Math.max(1, ys.length - 1))
      ys.forEach((y, i) => {
        expect(y).toBeGreaterThanOrEqual(15.9)
        expect(y).toBeLessThanOrEqual(984.1)
        if (i > 0) expect(y - ys[i - 1]).toBeGreaterThanOrEqual(step - 0.1)
      })
    }
  })

  it('puts a name on the side its structure is on', () => {
    const names = layOutNames([place(100, 500), place(900, 500)], size, 40)
    expect(names.map(({ side }) => side)).toEqual(['left', 'right'])
  })
})
