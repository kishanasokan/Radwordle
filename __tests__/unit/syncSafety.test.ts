/**
 * Sync may never delete what a player already has, or write their stats (FEATURED_PLAN.md §9.9). This
 * searches the code of every sync file, by its path, so later ones are included by themselves.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../..')
const files = ['lib', 'app', 'components', 'hooks']
  .flatMap((folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true, encoding: 'utf8' }).map((file) => path.join(folder, file)))
  .filter((file) => /sync/i.test(file) && /\.tsx?$/.test(file))

const FORBIDDEN: [string, RegExp][] = [
  ['deletes saved data', /\.(removeItem|clear)\(|\bdelete localStorage|deleteDatabase/],
  ['names a stats key', /radiordle_(archive_)?statistics/],
  ['uses the code that writes stats', /\b(save|update)(Archive|GuessTime)?Statistics\b|\b(attempt|force)StatsRecovery\b/],
]
/** The rules themselves only calculate. */
const STORAGE_OR_NETWORK = /\b(localStorage|sessionStorage|indexedDB|document|fetch|supabase)\b(?!')/

describe('sync code', () => {
  it('is found', () => expect(files).toContain(path.join('lib', 'sync', 'combine.ts')))

  it.each(files)('%s never deletes saved data or writes the stats', (file) => {
    const code = fs.readFileSync(path.join(ROOT, file), 'utf8')
    expect(FORBIDDEN.filter(([, pattern]) => pattern.test(code)).map(([problem]) => problem)).toEqual([])
  })

  it('saves game days in one place only', () => {
    // The hook may ask whether a game went further, but not write it
    const names = files.filter((file) => /radiordle_game_|\bsaveGameState\b/.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
    expect(names).toEqual([path.join('lib', 'sync', 'deviceGames.ts')])
    const code = fs.readFileSync(path.join(ROOT, names[0]), 'utf8')
    expect(code.match(/\.setItem\(/g)).toHaveLength(1)
  })

  it('has no storage or network in the combining rules', () => {
    expect(fs.readFileSync(path.join(ROOT, 'lib/sync/combine.ts'), 'utf8')).not.toMatch(STORAGE_OR_NETWORK)
  })
})
