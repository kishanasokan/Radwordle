import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

/** Invented files in the form that scripts/anatomy reads. */

export const SIZE = { width: 200, height: 160 }
/** The part of every image that isn't black. */
export const CONTENT = { left: 40, top: 20, right: 180, bottom: 150 }

type Json = Record<string, unknown>

export const nameEntry = (id: string, change: Json = {}): Json => ({
  id,
  name: id[0].toUpperCase() + id.slice(1).replaceAll('-', ' '),
  guess_only: false,
  body_systems: ['GI'],
  left_right_matters: false,
  difficulty: 'pre-med',
  suggested: 'approve',
  also_correct: [],
  spelling_variants: [],
  close: [],
  ...change,
})

export const square = (left: number, top: number, size: number) => [[[left, top], [left + size, top], [left + size, top + size], [left, top + size]]]

export const markEntry = (id: string, name_id: string, change: Json = {}): Json => ({
  id,
  name_id,
  status: 'approved',
  image: 5,
  outlines: { 4: square(70, 60, 40), 5: square(70, 60, 42), 6: square(70, 60, 40) },
  ...change,
})

export const scanEntry = (id: string, change: Json = {}): Json => ({
  id,
  title: 'Abdomen CT, axial',
  modality: 'CT',
  ...SIZE,
  credit: 'An invented scan',
  link: 'https://example.org/scan',
  licence: 'CC BY 4.0',
  changed: 'Cropped, resized and marked.',
  ...change,
})

/** Writes a scan with `count` images: a grey block on black. */
export async function writeScan(dataDir: string, scan: Json, marks: Json[], count = 40) {
  const folder = path.join(dataDir, 'library', String(scan.id))
  fs.mkdirSync(folder, { recursive: true })
  const { left, top, right, bottom } = CONTENT
  for (let i = 0; i < count; i++) {
    const block = { create: { width: right - left, height: bottom - top, channels: 3 as const, background: { r: 90 + i, g: 90 + i, b: 90 + i } } }
    const image = sharp({ create: { ...SIZE, channels: 3, background: 'black' } }).composite([{ input: block, left, top }])
    fs.writeFileSync(path.join(folder, `${String(i).padStart(3, '0')}.png`), await image.png().toBuffer())
  }
  fs.writeFileSync(path.join(folder, 'marks.json'), JSON.stringify({ scan, marks }))
}

export const writeNames = (dataDir: string, names: Json[]) => fs.writeFileSync(path.join(dataDir, 'names.json'), JSON.stringify(names))
