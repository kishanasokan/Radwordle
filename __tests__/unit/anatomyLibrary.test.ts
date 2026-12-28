import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildLibrary } from '@/scripts/anatomy/buildLibrary'
import { readAnatomyFiles } from '@/scripts/anatomy/files'
import { compareOutline, imagesFor } from '@/scripts/anatomy/processScan'
import { formatReport } from '@/scripts/anatomy/report'
import { ANATOMY_AREA, uploadLibrary } from '@/scripts/anatomy/uploadLibrary'
import { createImageStore, type ImageStore } from '@/scripts/featured/imageStore'
import { placeArrows, toSmoothPath, turnInside } from '@/scripts/anatomy/geometry'
import type { AnatomyHighlight, AnatomyReview } from '@/types/anatomy'
import { CONTENT, markEntry, nameEntry, scanEntry, SIZE, square, writeNames, writeScan } from '../fixtures/anatomy/anatomyFiles'

let dataDir: string
beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anatomy-'))
})
afterEach(() => fs.rmSync(dataDir, { recursive: true }))

const LIVER = nameEntry('liver')
const problemsOf = (drafts = false) => readAnatomyFiles(dataDir, drafts).problems

describe('checking the files', () => {
  it('takes complete ones', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver')], 10)
    const files = readAnatomyFiles(dataDir)
    expect(files.problems).toEqual([])
    expect(formatReport(files)).toContain('Ready: 1 marks of 1 structures in 1 scans.')
  })

  it.each([
    ['credit', { credit: '' }],
    ['licence', { licence: undefined }],
    ['link', { link: 'somewhere' }],
    ['modality', { modality: 'PET' }],
  ])('refuses a scan without a proper %s', async (field, change) => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001', change), [], 2)
    expect(problemsOf()).toEqual([expect.stringMatching(field === 'modality' ? /PET/ : new RegExp(field))])
  })

  it.each([
    ['an unknown structure', { name_id: 'spleen' }, /"spleen" isn't in names\.json/],
    ['a name that is never an answer', { name_id: 'organ' }, /only a name to type/],
    ['a structure that was left out', { name_id: 'omentum' }, /was left out/],
    ['a mark nobody approved', { status: 'draft' }, /isn't approved/],
    ['an image that is missing', { image: 12 }, /image 12, which isn't there/],
    ['no outline on its own image', { image: 7 }, /no outline on its own image 7/],
    ['neither outline nor arrow', { outlines: undefined }, /needs outlines or an arrow/],
    ['an arrow without a direction', { outlines: undefined, tip: [80, 80] }, /without a direction/],
    ['a point outside the image', { outlines: { 5: square(190, 60, 40) } }, /partly outside/],
  ])('refuses %s', async (_, change, problem) => {
    writeNames(dataDir, [LIVER, nameEntry('organ', { guess_only: true, body_systems: [] }), nameEntry('omentum', { suggested: 'leave out' })])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver', change)], 10)
    expect(problemsOf()).toEqual(expect.arrayContaining([expect.stringMatching(problem)]))
    await expect(buildLibrary(readAnatomyFiles(dataDir))).rejects.toThrow(/Nothing was built/)
  })

  it('takes unapproved marks only as drafts', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver', { status: 'draft' })], 10)
    expect(problemsOf()).toHaveLength(1)
    expect(problemsOf(true)).toEqual([])
  })

  it('finds a missing image, a mark that is there twice, and mistakes in the list', async () => {
    writeNames(dataDir, [LIVER, LIVER, nameEntry('spleen', { difficulty: 'expert', body_systems: ['Belly'], close: [{ id: 'nothing', why: 'near' }] })])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver'), markEntry('mark0001', 'liver')], 10)
    fs.rmSync(path.join(dataDir, 'library/scan0001/008.png'))
    const problems = problemsOf().join('\n')
    for (const text of ['liver: is there twice', '"expert"', '"Belly"', '"nothing"', 'image 8 is missing', 'mark mark0001  is there twice']) expect(problems).toContain(text)
  })
})

describe('the images of a question', () => {
  it.each([
    [50, 45, 55, 100, 40, 60], // the structure and 5 on each side
    [2, 1, 3, 100, 0, 8], // at the start of the scan
    [98, 97, 99, 100, 92, 99],
    [50, 10, 90, 100, 35, 64], // a long structure: 30 around the marked one
    [11, 10, 90, 100, 5, 34],
    [90, 10, 90, 100, 66, 95],
    [0, 0, 0, 1, 0, 0], // a single image
  ])('image %i of %i to %i, in a scan of %i', (image, first, last, count, from, to) => {
    expect(imagesFor(image, first, last, count)).toEqual({ from, to })
  })
})

describe('building', () => {
  it('puts 100 marks in one file', async () => {
    const names = Array.from({ length: 50 }, (_, i) => nameEntry(`structure-${i}`))
    writeNames(dataDir, names)
    for (const scan of ['scan0001', 'scan0002']) {
      await writeScan(dataDir, scanEntry(scan), names.map((entry, i) => markEntry(`${scan.slice(-1)}mark${100 + i}`, String(entry.id))), 10)
    }
    const { library, files, version } = await buildLibrary(readAnatomyFiles(dataDir))
    expect(library.marks).toHaveLength(100)
    expect(library.scans).toHaveLength(2)
    // 10 images, 50 highlights and the file for Review mode for each scan, and the library itself, last
    expect(files.size).toBe(123)
    expect([...files.keys()].at(-1)).toBe(`anatomy/library/${version}.json`)
    for (const key of files.keys()) expect(key).toMatch(ANATOMY_AREA.key)
  })

  it('moves the marks the way it moves the images, and leaves out images that no question shows', async () => {
    writeNames(dataDir, [LIVER, nameEntry('hilum', { left_right_matters: true, close: [{ id: 'liver', why: 'too broad' }] })])
    await writeScan(dataDir, scanEntry('scan0001'), [
      markEntry('mark0001', 'liver'),
      markEntry('mark0002', 'hilum', { outlines: undefined, tip: [90, 70], from: [1, -1], image: 8 }),
    ])
    const { library, files } = await buildLibrary(readAnatomyFiles(dataDir))
    const [scan] = library.scans
    expect(scan).toMatchObject({ type: 'ct', width: CONTENT.right - CONTENT.left, height: CONTENT.bottom - CONTENT.top })
    expect(library.marks).toEqual([
      expect.objectContaining({ image: 5, first: 4, last: 6, from: 0, to: 11 }),
      expect.objectContaining({ image: 8, first: 8, last: 8, from: 3, to: 13 }),
    ])
    expect(library.structures[1]).toMatchObject({ sided: true, groups: ['gi'], level: 0, close: [['liver', 'broad']] })

    const read = async (i: number) => JSON.parse((await files.get(`${scan.folder}/${library.marks[i].file}.json`)!()).toString()) as AnatomyHighlight
    const { arrows, from, outlines } = await read(0)
    expect(from).toEqual([0.707, -0.707])
    expect(Object.keys(outlines!)).toEqual(['4', '5', '6'])
    // Just outside the top right corner of a square from 30 40 to 70 80, whose corners are now round
    for (const at of arrows[4]) expect(at).toBeGreaterThan(0)
    expect(arrows[4][0]).toBeGreaterThan(70)
    expect(arrows[4][0]).toBeLessThan(74)
    expect(arrows[4][1]).toBeGreaterThan(36)
    expect(arrows[4][1]).toBeLessThan(40)
    expect(await read(1)).toEqual({ arrows: { 8: [50, 50] }, from: [1, -1] })

    const images = [...files.keys()].filter((key) => key.endsWith('.webp'))
    expect(images).toHaveLength(14)
    const image = await sharp(await files.get(images[0])!()).metadata()
    expect([image.width, image.height, image.format]).toEqual([scan.width, scan.height, 'webp'])
  })

  it('leaves locked structures out everywhere, and keeps their names for typed answers', async () => {
    writeNames(dataDir, [{ ...LIVER, close: [{ id: 'spleen', why: 'near' }] }, nameEntry('spleen', { difficulty: 'locked' }), nameEntry('kidney', { difficulty: 'hard' })])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver'), markEntry('mark0002', 'spleen'), markEntry('mark0003', 'kidney')])
    const { library, files } = await buildLibrary(readAnatomyFiles(dataDir))
    expect(library.marks.map(({ structure }) => structure)).toEqual(['liver', 'kidney'])
    expect(library.structures.map(({ level }) => level)).toEqual([0, undefined, 1])
    expect(library.structures[1].groups).toBeUndefined()
    const review: AnatomyReview = JSON.parse(String(await files.get(`${library.scans[0].folder}/${library.scans[0].review.file}.json`)!()))
    expect(review.structures.map(({ id }) => id)).toEqual(['liver', 'kidney'])
  })

  it('takes how a large structure is asked, and finds what else is at its arrow', async () => {
    writeNames(dataDir, [LIVER, nameEntry('spleen'), nameEntry('kidney')])
    const at = { tip: [90, 80], from: [0, 1] }
    await writeScan(dataDir, scanEntry('scan0001'), [
      markEntry('mark0001', 'liver', { ...at, outlines: { 5: square(70, 60, 40) }, show_whole: true, part_at_tip: ['kidney'] }),
      markEntry('mark0002', 'spleen', { tip: [72, 62], from: [0, 1], outlines: undefined, ask: false }),
      markEntry('mark0003', 'kidney', { tip: [120, 90], from: [0, 1], outlines: undefined }),
    ], 10)
    const { library } = await buildLibrary(readAnatomyFiles(dataDir))
    expect(library.marks[0]).toMatchObject({ whole: true, parts: ['kidney'] })
    expect(library.marks[0]).not.toHaveProperty('near')
    expect(library.marks[1]).toMatchObject({ ask: false, near: ['liver'] })
    expect(library.marks[2]).not.toHaveProperty('near')

    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver', { ...at, outlines: undefined, show_whole: true, part_at_tip: ['liver', 'nothing'] })], 10)
    const problems = readAnatomyFiles(dataDir).problems.join('\n')
    for (const text of ['has show_whole without an outline', 'has its own name in part_at_tip', '"nothing" in part_at_tip']) expect(problems).toContain(text)
  })

  it('never moves or turns a placed arrow because of an outline', async () => {
    writeNames(dataDir, [LIVER])
    const build = async (more = {}) => {
      await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver', { outlines: undefined, tip: [90, 80], from: [0, 1], ...more })], 10)
      const { library, files } = await buildLibrary(readAnatomyFiles(dataDir))
      const [{ file, ...mark }] = library.marks
      const read = async (name: string) => JSON.parse(String(await files.get(`${library.scans[0].folder}/${name}.json`)!()))
      return { mark, highlight: (await read(file)) as AnatomyHighlight, spots: ((await read(library.scans[0].review.file)) as AnatomyReview).structures[0].spots }
    }
    const plain = await build()
    const outlined = await build({ outlines: { 5: square(70, 60, 40) } })
    expect(outlined.highlight.outlines).toHaveProperty('5')
    expect(outlined.mark).toEqual(plain.mark)
    expect(outlined.highlight).toMatchObject(plain.highlight)
    expect(outlined.spots).toEqual(plain.spots)
    // On the other images the arrow comes from the same side
    const { highlight } = await build({ outlines: { 5: square(70, 60, 40), 6: square(70, 60, 40) } })
    expect(highlight.from).toEqual([0, 1])
    expect(highlight.arrows[5]).toEqual(plain.highlight.arrows[5])
    expect(highlight.arrows[6][1]).toBeGreaterThan(80)
  })

  it('keeps fluoro apart from X-ray', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001', { modality: 'Fluoro' }), [markEntry('mark0001', 'liver')])
    await writeScan(dataDir, scanEntry('scan0002', { modality: 'X-ray' }), [markEntry('mark0002', 'liver')])
    const { library } = await buildLibrary(readAnatomyFiles(dataDir))
    expect(library.scans.map(({ type }) => type)).toEqual(['fl', 'xr'])
  })

  it('shows only its own image for an ultrasound, whose images aren’t neighbours', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001', { modality: 'Ultrasound' }), [markEntry('mark0001', 'liver', { outlines: { 5: square(70, 60, 40) } })], 10)
    expect((await buildLibrary(readAnatomyFiles(dataDir))).library.marks[0]).toMatchObject({ image: 5, from: 5, to: 5, first: 5, last: 5 })
  })

  it('gives the same names again, and new ones after a change', async () => {
    writeNames(dataDir, [LIVER])
    const build = async (marks: Parameters<typeof writeScan>[2], count = 10) => {
      await writeScan(dataDir, scanEntry('scan0001'), marks, count)
      return buildLibrary(readAnatomyFiles(dataDir))
    }
    const first = await build([markEntry('mark0001', 'liver')])
    expect((await build([markEntry('mark0001', 'liver')])).version).toBe(first.version)
    const moved = await build([markEntry('mark0001', 'liver', { outlines: { 5: square(71, 60, 40) } })])
    expect(moved.version).not.toBe(first.version)
    expect(moved.library.marks[0].file).not.toBe(first.library.marks[0].file)
    // Its images haven't changed
    expect(moved.library.scans[0].folder).toBe(first.library.scans[0].folder)
    expect((await build([markEntry('mark0001', 'liver')], 11)).library.scans[0].folder).not.toBe(first.library.scans[0].folder)
  })

  it('refuses an outline that has moved', async () => {
    const move = { crop: { left: 0, top: 0, right: 200, bottom: 160 }, scaleX: 1, scaleY: 1, width: 200, height: 160 }
    // A little less will do for a smoothed one
    expect(await compareOutline(square(40, 40, 60) as [number, number][][], 'M42 40L100 40L100 100L42 100Z', move, SIZE, 0.93)).toBeNull()
    const compare = (size: number, by: number) => {
      const path = `M${square(40 + by, 40, size)[0].map((point) => point.join(' ')).join('L')}Z`
      return compareOutline(square(40, 40, size) as [number, number][][], path, move, SIZE)
    }
    expect(await compare(60, 0)).toBeNull()
    expect(await compare(60, 2)).toMatch(/covers only 9\d\.\d%/)
    // Small ones by distance
    expect(await compare(10, 1.5)).toBeNull()
    expect(await compare(10, 3)).toMatch(/3\.0 pixels away/)
  })
})

describe('Review mode', () => {
  const reviewOf = async (drafts = true) => {
    const { library, files } = await buildLibrary(readAnatomyFiles(dataDir, drafts))
    const [scan] = library.scans
    const review: AnatomyReview = JSON.parse(String(await files.get(`${scan.folder}/${scan.review.file}.json`)!()))
    return { library, files, scan, review }
  }
  const spot = (image: number, more = {}) => ({ image, tip: [80, 80], from: [1, -1], ...more })
  const writeOutlines = (outlines: unknown) => fs.writeFileSync(path.join(dataDir, 'library/scan0001/outlines.json'), JSON.stringify(outlines))

  it('has each structure once, on every image where it is marked', async () => {
    writeNames(dataDir, [LIVER, nameEntry('spleen')])
    await writeScan(dataDir, scanEntry('scan0001'), [
      markEntry('mark0001', 'liver'),
      markEntry('mark0002', 'spleen', { image: 6, outlines: undefined, tip: [80, 80], from: [1, -1], more: [spot(8), spot(9, { unsure: true })] }),
      markEntry('mark0003', 'spleen', { image: 2, outlines: undefined, tip: [90, 80], from: [1, -1] }),
    ], 30)
    const { review, scan, files } = await reviewOf()
    expect(review.reach).toBe(1)
    expect(review.structures.map(({ id, marks, image }) => [id, marks, image])).toEqual([['liver', ['mark0001'], 5], ['spleen', ['mark0002', 'mark0003'], 6]])
    expect(Object.keys(review.structures[1].spots)).toEqual(['2', '6', '8'])
    expect(review.structures[0].outlines?.[5]).toMatch(/^M/)
    // Every image it scrolls through is there
    for (let image = scan.review.from; image <= scan.review.to; image++) expect(files.has(`${scan.folder}/${String(image).padStart(4, '0')}.webp`)).toBe(true)
  })

  it('follows an outline through the whole scan, while the question keeps its own images', async () => {
    writeNames(dataDir, [LIVER])
    const outlines = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i + 2, square(70, 60, 40)]))
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver', { image: 12, tip: [90, 80], from: [0, 1], first: 7, last: 17, outlines })], 30)
    const { library, review, scan, files } = await reviewOf()
    expect(library.marks[0]).toMatchObject({ image: 12, from: 7, to: 17, first: 7, last: 17 })
    const highlight: AnatomyHighlight = JSON.parse(String(await files.get(`${scan.folder}/${library.marks[0].file}.json`)!()))
    expect(Object.keys(highlight.outlines!)).toHaveLength(11)
    expect(Object.keys(review.structures[0].outlines!)).toHaveLength(24)
    expect(scan.review).toMatchObject({ from: 2, to: 25 })
  })

  it('takes places and outlines that nobody approved only as drafts', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver', { more: [spot(8), spot(7, { status: 'approved' })] })], 10)
    writeOutlines({ liver: { 9: square(60, 60, 40) } })
    expect(Object.keys((await reviewOf()).review.structures[0].spots)).toEqual(expect.arrayContaining(['7', '8', '9']))
    const { spots } = (await reviewOf(false)).review.structures[0]
    expect(spots).toHaveProperty('7')
    expect(spots).not.toHaveProperty('8')
    expect(spots).not.toHaveProperty('9')
  })

  it('offers one scan for each type and body area', async () => {
    writeNames(dataDir, [LIVER])
    for (const [i, id] of ['scan0001', 'scan0002', 'scan0003'].entries()) await writeScan(dataDir, scanEntry(id), i === 2 ? [] : [markEntry(`mark000${i}`, 'liver')], 10)
    const write = (entries: unknown) => fs.writeFileSync(path.join(dataDir, 'review.json'), JSON.stringify(entries))
    write([{ scan: 'scan0001', area: 'abdomen', reach: 3 }])
    const { library, review } = await reviewOf(false)
    expect(library.review).toEqual([{ scan: 'scan0001', area: 'abdomen' }])
    expect(review.reach).toBe(3)
    write([{ scan: 'scan0001', area: 'abdomen' }, { scan: 'scan0002', area: 'abdomen' }, { scan: 'scan0003', area: 'chest' }, { scan: 'nothing1', area: 'head' }])
    const problems = problemsOf().join('\n')
    for (const text of ['scan0002: there already is', 'scan0003 has no marks', "nothing1 isn't in the library"]) expect(problems).toContain(text)
    write([{ scan: 'scan0001', area: 'belly' }])
    expect(problemsOf().join()).toContain('review.json')
  })
})

describe('smooth outlines', () => {
  /** A circle as pixels make it: only level and upright steps. */
  const jagged = (radius: number): [number, number][] => {
    const points: [number, number][] = []
    for (let i = 0; i < 360; i++) {
      const at: [number, number] = [100 + Math.round(radius * Math.cos((i * Math.PI) / 180)), 100 + Math.round(radius * Math.sin((i * Math.PI) / 180))]
      const last = points.at(-1)
      if (last && last[0] !== at[0] && last[1] !== at[1]) points.push([at[0], last[1]])
      if (!last || last[0] !== at[0] || last[1] !== at[1]) points.push(at)
    }
    return points
  }

  it('takes the steps out without shrinking the shape', () => {
    const path = toSmoothPath([jagged(40)], 24, 1)
    const numbers = [...path.matchAll(/-?[\d.]+ -?[\d.]+/g)].map(([pair]) => pair.split(' ').map(Number))
    for (const [x, y] of numbers) expect(Math.abs(Math.hypot(x - 100, y - 100) - 40)).toBeLessThan(0.8)
  })

  it('leaves out specks', () => {
    const speck: [number, number][] = [[95, 95], [97, 95], [97, 97], [95, 97]]
    expect(toSmoothPath([jagged(40), speck], 8, 1).match(/M/g)).toHaveLength(1)
    expect(toSmoothPath([jagged(40), jagged(20)], 8, 1).match(/M/g)).toHaveLength(2)
  })
})

describe('arrows', () => {
  const size = { width: 500, height: 500 }
  const ring = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

  it('comes from one side on every image, with the tip beside the structure', () => {
    const { arrows, from } = placeArrows({ 3: [ring(200, 200, 40, 40)], 4: [ring(210, 200, 60, 60)] }, size)
    expect(from).toEqual([0.707, -0.707])
    expect(arrows[3][0]).toBeCloseTo(240 + 4 * Math.SQRT1_2, 0)
    expect(arrows[4][1]).toBeCloseTo(200 - 4 * Math.SQRT1_2, 0)
  })

  it('comes from another side when there is no room, or the structure itself is in the way', () => {
    const corner = placeArrows({ 0: [ring(440, 10, 50, 50)] }, size)
    expect(corner.from[0]).toBeLessThanOrEqual(0)
    expect(corner.from[1]).toBeGreaterThanOrEqual(0)
    // A U turned upside down with its opening below: only from outside or from below
    const bent: [number, number][] = [[150, 150], [350, 150], [350, 350], [300, 350], [300, 200], [200, 200], [200, 350], [150, 350]]
    const { arrows: { 0: tip } } = placeArrows({ 0: [bent] }, size)
    expect(tip[0] < 150 || tip[0] > 350 || tip[1] < 150 || tip[1] > 200).toBe(true)
  })

  it('turns a placed one only when its tail would be cut off', () => {
    expect(turnInside([250, 250], [-1.41, 0], size)).toEqual([-1.41, 0])
    const [x, y] = turnInside([20, 250], [-1.41, 0], size)
    expect(20 + x * 69).toBeGreaterThanOrEqual(0)
    expect(Math.hypot(x, y)).toBeCloseTo(1, 1)
    // As little as possible
    expect(x).toBeCloseTo(0)
  })

  it('stays within the picture for a structure that fills it', () => {
    const { arrows: { 0: [x, y] } } = placeArrows({ 0: [ring(0, 0, 500, 500)] }, size)
    for (const at of [x, y]) {
      expect(at).toBeGreaterThanOrEqual(30)
      expect(at).toBeLessThanOrEqual(470)
    }
  })
})

describe('sets and pages to read', () => {
  it('puts them in the library', async () => {
    writeNames(dataDir, [{ ...LIVER, learn_more: 'https://radiopaedia.org/cases/normal-liver', learn_more_kind: 'wider article' }])
    fs.writeFileSync(path.join(dataDir, 'sets.json'), JSON.stringify([{ id: 'belly', name: 'Belly', body_system: 'GI', structures: ['liver'] }]))
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver')], 10)
    const { library } = await buildLibrary(readAnatomyFiles(dataDir))
    expect(library.sets).toEqual([{ id: 'belly', name: 'Belly', group: 'gi', structures: ['liver'] }])
    expect(library.structures[0].learnMore).toBe('https://radiopaedia.org/cases/normal-liver')
    expect(library.structures[0].learnMoreIsWider).toBe(true)
  })

  it('finds mistakes in them', async () => {
    writeNames(dataDir, [LIVER, nameEntry('belly', { guess_only: true })])
    fs.writeFileSync(path.join(dataDir, 'sets.json'), JSON.stringify([{ id: 'a', name: 'A', body_system: 'Organs', structures: ['belly', 'nothing'] }, { id: 'a', name: 'A', body_system: 'GI', structures: ['liver'] }]))
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver')], 10)
    const problems = problemsOf().join('\n')
    for (const text of ['a: is there twice', '"Organs" isn', '"belly" is only a name', '"nothing" isn']) expect(problems).toContain(text)
    writeNames(dataDir, [{ ...LIVER, learn_more: 'https://example.org/liver' }])
    expect(problemsOf().join('\n')).toContain('must be a case or an article on radiopaedia.org')
  })
})

describe('uploading', () => {
  /** A storage and the address players use, in memory. */
  async function startStorage() {
    const stored = new Map<string, Buffer>()
    const server = http.createServer((request, response) => {
      const body = stored.get(request.url!.slice(1))
      response.writeHead(body ? 200 : 404).end(body)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const added: string[] = []
    const store: ImageStore = {
      list: async (prefix) => new Set([...stored.keys()].filter((key) => key.startsWith(prefix))),
      add: async (key, body) => {
        expect(stored.has(key)).toBe(false)
        stored.set(key, body)
        added.push(key)
      },
    }
    return { stored, added, store, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() }
  }

  it('sends the library last, only what is missing, and nothing the second time', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver')], 10)
    const built = await buildLibrary(readAnatomyFiles(dataDir))
    const storage = await startStorage()
    try {
      const [firstKey] = built.files.keys()
      storage.stored.set(firstKey, await built.files.get(firstKey)!())
      expect(await uploadLibrary(built, storage.store, storage.base, [])).toBe(built.files.size - 1)
      expect(storage.added.at(-1)).toBe(`anatomy/library/${built.version}.json`)
      expect(await uploadLibrary(built, storage.store, storage.base, [])).toBe(0)
    } finally {
      storage.close()
    }
  })

  it('stops before the library when a file doesn’t load', async () => {
    writeNames(dataDir, [LIVER])
    await writeScan(dataDir, scanEntry('scan0001'), [markEntry('mark0001', 'liver')], 10)
    const built = await buildLibrary(readAnatomyFiles(dataDir))
    const storage = await startStorage()
    storage.close()
    await expect(uploadLibrary(built, storage.store, 'http://127.0.0.1:1', [])).rejects.toThrow(/doesn't load/)
    expect(storage.added.some((key) => key.includes('/library/'))).toBe(false)
  })

  it('can’t reach any other part of the storage', async () => {
    const store = createImageStore({ endpoint: 'http://127.0.0.1:1', bucket: 'b', accessKeyId: 'a', secretAccessKey: 's' }, ANATOMY_AREA)
    for (const key of ['featured/c001-abc123/preview-v1.webp', 'puzzle-1.webp', 'anatomy/../puzzle-1.webp', 'anatomy/liver.webp']) {
      await expect(store.add(key, Buffer.from(''))).rejects.toThrow(/Refused to upload/)
    }
    for (const prefix of ['', 'featured/', 'anatomy']) await expect(store.list(prefix)).rejects.toThrow(/Refused to list/)
  })
})
