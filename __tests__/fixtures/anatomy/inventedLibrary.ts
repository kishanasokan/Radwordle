import type { AnatomyHighlight, AnatomyLibrary, AnatomyMark, AnatomyName, AnatomyReview, AnatomyScan, AnatomyStructure, Level, ScanType, StructureGroup } from '@/types/anatomy'

/**
 * An invented library, to play and test with. The real scans can't be in this public repo. Every structure is
 * an ellipse on a drawing, so a test can check that its highlight lies on it.
 */

type Shape = [name: string, group: StructureGroup, level: Level, x: number, y: number, rx: number, ry: number, first?: number, last?: number]

const CT: Shape[] = [
  ['Liver', 'gi', 0, 230, 270, 130, 120, 4, 26],
  ['Spleen', 'gi', 0, 600, 300, 60, 80, 5, 18],
  ['Stomach', 'gi', 0, 470, 210, 80, 55, 6, 20],
  ['Pancreas', 'gi', 0, 400, 300, 60, 18, 16, 24],
  ['Gallbladder', 'gi', 0, 270, 360, 24, 30, 18, 25],
  ['Duodenum', 'gi', 1, 330, 340, 26, 22, 20, 30],
  ['Caudate lobe', 'gi', 1, 340, 270, 26, 22, 9, 15],
  ['Kidney', 'gu', 0, 540, 440, 46, 52, 18, 34],
  ['Adrenal gland', 'gu', 1, 490, 380, 16, 14, 14, 18],
  ['Abdominal aorta', 'vasc', 0, 412, 420, 20, 20, 8, 38],
  ['Inferior vena cava', 'vasc', 0, 350, 415, 22, 17, 6, 38],
  ['Portal vein', 'vasc', 1, 350, 320, 24, 10, 14, 19],
  ['Celiac trunk', 'vasc', 1, 412, 385, 8, 14, 14, 15],
  ['Psoas major', 'muscle', 0, 470, 480, 30, 28, 26, 39],
  ['Erector spinae', 'muscle', 1, 330, 560, 50, 26, 0, 39],
  ['Rectus abdominis', 'muscle', 1, 330, 110, 60, 12, 0, 39],
  ['Vertebral body', 'spine', 1, 385, 480, 46, 36, 0, 39],
  ['Spinal canal', 'spine', 1, 385, 532, 16, 14, 0, 39],
]

const MR: Shape[] = [
  ['Lateral ventricle', 'neuro', 0, 280, 330, 26, 76, 10, 17],
  ['Thalamus', 'neuro', 0, 296, 420, 22, 26, 9, 12],
  ['Caudate nucleus', 'neuro', 1, 262, 270, 14, 24, 10, 15],
  ['Putamen', 'neuro', 1, 220, 340, 14, 42, 9, 12],
  ['Corpus callosum', 'neuro', 0, 320, 230, 44, 12, 11, 17],
  ['Insula', 'neuro', 1, 186, 350, 9, 56, 8, 13],
  ['Hippocampus', 'neuro', 0, 230, 470, 34, 14, 5, 8],
  ['Third ventricle', 'neuro', 1, 320, 400, 5, 26, 8, 10],
  ['Frontal lobe', 'neuro', 0, 260, 160, 74, 56, 9, 21],
  ['Occipital lobe', 'neuro', 0, 390, 610, 62, 46, 6, 16],
  ['Cerebellum', 'neuro', 0, 320, 560, 110, 60, 0, 4],
  ['Pons', 'neuro', 0, 320, 440, 40, 34, 1, 4],
  ['Red nucleus', 'neuro', 1, 306, 452, 8, 8, 6, 7],
]

const XR: Shape[] = [
  ['Femoral head', 'bone', 0, 400, 860, 80, 80],
  ['Greater trochanter', 'bone', 1, 250, 960, 50, 60],
  ['Sacrum', 'bone', 0, 800, 480, 140, 180],
  ['Ilium', 'bone', 0, 420, 480, 190, 200],
  ['Pubic symphysis', 'joint', 1, 800, 960, 16, 60],
  ['Ischium', 'bone', 1, 560, 1080, 60, 90],
  ['Acetabulum', 'bone', 1, 470, 800, 60, 50],
  ['Femur', 'bone', 0, 300, 1210, 60, 120],
  ['Sacroiliac joint', 'joint', 1, 640, 460, 14, 110],
  ['Obturator foramen', 'bone', 1, 640, 1020, 46, 38],
]

const scan = (id: string, type: ScanType, title: string, width: number, height: number, images: number, shapes: Shape[]) => ({
  record: {
    id, type, title, width, height,
    folder: `anatomy/${id}/00000000`,
    credit: 'An invented drawing',
    link: 'https://example.org/',
    licence: 'CC BY 4.0',
    changed: 'Drawn for tests.',
    review: { file: 'review', from: 0, to: images - 1 },
  } satisfies AnatomyScan,
  images,
  shapes,
})

const SCANS = [
  scan('inventct', 'ct', 'Abdomen CT, axial', 768, 640, 40, CT),
  scan('inventmr', 'mr', 'Brain MRI, axial', 640, 768, 24, MR),
  scan('inventxr', 'xr', 'Pelvis X-ray', 1600, 1400, 1, XR),
]

const idOf = (name: string) => name.toLowerCase().replaceAll(' ', '-')

const EXTRA: Record<string, Partial<AnatomyName>> = {
  'inferior-vena-cava': { also: ['IVC', 'cava'], close: [['abdominal-aorta', 'near', 'place']] },
  'abdominal-aorta': { close: [['aorta', 'broad', 'whole'], ['inferior-vena-cava', 'near', 'place'], ['celiac-trunk', 'part', 'part']] },
  'caudate-lobe': { close: [['liver', 'broad', 'whole']] },
  liver: { close: [['caudate-lobe', 'part', 'part'], ['gallbladder', 'near', 'place']] },
  putamen: { close: [['caudate-nucleus', 'near', 'place'], ['basal-ganglia', 'broad', 'whole']] },
  'caudate-nucleus': { also: ['caudate'], close: [['putamen', 'near', 'place'], ['basal-ganglia', 'broad', 'whole']] },
  'femoral-head': { also: ['head of the femur'], close: [['femur', 'broad', 'whole'], ['acetabulum', 'near', 'place']] },
  femur: { also: ['thigh bone'], close: [['femoral-head', 'part', 'part'], ['greater-trochanter', 'part', 'part']] },
  'psoas-major': { also: ['psoas', 'iliopsoas'] },
  'spinal-canal': { also: ['vertebral canal'], close: [['vertebral-body', 'near', 'place']] },
}

const structure = ([name, group, level]: Shape): AnatomyStructure => {
  const id = idOf(name)
  const isMajor = ['Liver', 'Spleen', 'Stomach', 'Pancreas', 'Gallbladder', 'Kidney', 'Cerebellum'].includes(name)
  // Two have no page, as some real ones won't
  const learnMore = ['Putamen', 'Femur'].includes(name) ? {} : { learnMore: `https://radiopaedia.org/articles/${id}` }
  return { id, name, also: [], close: [], ...EXTRA[id], ...learnMore, groups: isMajor ? [group, 'major'] : [group], level }
}

const mark = (scanId: string, type: ScanType, images: number, [name, , , , , , , first = 0, last = 0]: Shape): AnatomyMark => {
  const image = Math.round((first + last) / 2)
  let from = Math.max(0, first - 5)
  let to = Math.min(images - 1, last + 5)
  if (to - from >= 30) [from, to] = [Math.max(from, image - 15), Math.max(from, image - 15) + 29]
  const id = `${type}${idOf(name).replaceAll('-', '')}`
  // All of it is asked, though its arrow lies on a lobe
  const whole = name === 'Liver' ? { whole: true as const, parts: ['caudate-lobe'] } : {}
  return { id, scan: scanId, structure: idOf(name), file: id, image, first: Math.max(from, first), last: Math.min(to, last), from, to, ...whole }
}

export const inventedLibrary: AnatomyLibrary = {
  structures: [
    ...SCANS.flatMap(({ shapes }) => shapes.map(structure)),
    { id: 'aorta', name: 'Aorta', also: [], close: [] },
    { id: 'basal-ganglia', name: 'Basal ganglia', also: ['basal nuclei'], close: [] },
  ],
  sets: [
    { id: 'upper-abdomen', name: 'Upper abdomen', group: 'gi', structures: ['liver', 'spleen', 'stomach', 'pancreas', 'gallbladder', 'kidney'] },
    { id: 'deep-brain', name: 'Deep brain', group: 'neuro', structures: ['thalamus', 'caudate-nucleus', 'putamen', 'third-ventricle', 'red-nucleus'] },
    { id: 'hip', name: 'Hip', group: 'joint', structures: ['femoral-head', 'greater-trochanter', 'acetabulum', 'femur'] },
  ],
  scans: SCANS.map(({ record }) => record),
  marks: SCANS.flatMap(({ record, images, shapes }) => shapes.map((shape) => mark(record.id, record.type, images, shape))),
  review: [
    { scan: 'inventct', area: 'abdomen' },
    { scan: 'inventmr', area: 'head' },
    { scan: 'inventxr', area: 'pelvis' },
  ],
}

/** An ellipse grows and shrinks through the images it is on. */
function sizeAt([, , , , , rx, ry, first = 0, last = 0]: Shape, image: number): [number, number] {
  if (image < first || image > last) return [0, 0]
  const size = 0.55 + 0.45 * Math.sin((Math.PI * (image - first + 1)) / (last - first + 2))
  return [rx * size, ry * size]
}

const ellipse = (x: number, y: number, rx: number, ry: number) =>
  `M${Array.from({ length: 24 }, (_, i) => `${(x + rx * Math.cos((i * Math.PI) / 12)).toFixed(1)} ${(y + ry * Math.sin((i * Math.PI) / 12)).toFixed(1)}`).join('L')}Z`

/** The celiac trunk and the red nucleus have arrows, as small things have in the real library. */
const ARROWS = ['celiac-trunk', 'red-nucleus']

function inventedHighlight(markId: string): AnatomyHighlight | null {
  const { scan: scanId, structure: id, from, to } = inventedLibrary.marks.find((entry) => entry.id === markId) ?? {}
  const shape = SCANS.find(({ record }) => record.id === scanId)?.shapes.find(([name]) => idOf(name) === id)
  if (!shape) return null
  const [, , , x, y] = shape
  const { image: own, scan: scanOf } = inventedLibrary.marks.find((entry) => entry.id === markId)!
  if (ARROWS.includes(id!)) return { arrows: { [own]: [x, y] }, from: [1, -1] }
  const outlines: Record<number, string> = {}
  const arrows: AnatomyHighlight['arrows'] = {}
  const { width, height } = inventedLibrary.scans.find((entry) => entry.id === scanOf)!
  for (let image = from!; image <= to!; image++) {
    const [rx, ry] = sizeAt(shape, image)
    if (rx === 0) continue
    outlines[image] = ellipse(x, y, rx, ry)
    // Where a line to the top right leaves the ellipse, and a little further
    const far = 1 / Math.hypot(1 / rx, 1 / ry) + Math.max(width, height) / 180
    arrows[image] = [x + far, y - far]
  }
  return { arrows, from: [1, -1], outlines }
}

/** What Review mode shows of a scan. The two with only an arrow are marked on one image, and count for one more on each side. */
export function inventedReview(scanId: string): AnatomyReview | null {
  const found = SCANS.find(({ record }) => record.id === scanId)
  if (!found) return null
  const structures = found.shapes.map((shape) => {
    const [name, , , x, y, , , first = 0, last = 0] = shape
    const { id, image } = inventedLibrary.marks.find((entry) => entry.scan === scanId && entry.structure === idOf(name))!
    const isArrow = ARROWS.includes(idOf(name))
    const images = isArrow ? [image] : Array.from({ length: last - first + 1 }, (_, i) => first + i)
    return {
      id: idOf(name),
      marks: [id],
      image,
      spots: Object.fromEntries(images.map((at) => [at, [x, y, 0.707, -0.707]])),
      ...(!isArrow && { outlines: Object.fromEntries(images.map((at) => [at, ellipse(x, y, ...sizeAt(shape, at))])) }),
    }
  })
  return { reach: found.images > 1 ? 1 : 0, structures } as AnatomyReview
}

function drawImage(scanId: string, image: number): string | null {
  const found = SCANS.find(({ record }) => record.id === scanId)
  if (!found || image >= found.images) return null
  const { width, height } = found.record
  const body = `<ellipse cx="${width / 2}" cy="${height / 2}" rx="${width * 0.47}" ry="${height * 0.46}" fill="#4a4a4a"/>`
  const shapes = found.shapes.map((shape, i) => {
    const [rx, ry] = sizeAt(shape, image)
    const grey = 95 + ((i * 37) % 110)
    return rx > 0 ? `<path d="${ellipse(shape[3], shape[4], rx, ry)}" fill="rgb(${grey},${grey},${grey})"/>` : ''
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%"/>${body}${shapes.join('')}</svg>`
}

/** The library's files by name, as the image storage has them. Images are SVG here. */
export function inventedFile(path: string): { json: unknown } | { svg: string } | null {
  if (path === 'anatomy/library/current.json') return { json: inventedLibrary }
  const [, scanId, file] = /^anatomy\/(\w+)\/0{8}\/(\w+\.\w+)$/.exec(path) ?? []
  if (!file) return null
  if (file === 'review.json') {
    const review = inventedReview(scanId)
    return review && { json: review }
  }
  if (file.endsWith('.json')) {
    const highlight = inventedHighlight(file.slice(0, -5))
    return highlight && { json: highlight }
  }
  const svg = drawImage(scanId, Number.parseInt(file, 10))
  return svg === null ? null : { svg }
}
