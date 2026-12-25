/**
 * Anatomy may never touch what players already have (ANATOMY_PLAN.md §2.1). This searches the code of
 * every file with "anatomy" in its path, so later ones are included by themselves. The stats guards check
 * the same thing by playing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../..')
const files = ['lib', 'app', 'components', 'hooks', 'scripts']
  .flatMap((folder) => fs.readdirSync(path.join(ROOT, folder), { recursive: true, encoding: 'utf8' }).map((file) => path.join(folder, file)))
  .filter((file) => /anatomy/i.test(file) && /\.(tsx?|mjs|js)$/.test(file))

/** The only file that may write to the device's storage. */
const STORAGE_FILE = path.join('lib', 'anatomy', 'storage.ts')

const FORBIDDEN: [string, RegExp][] = [
  ['names a key or cookie that is not its own', /radiordle_(?!anatomy_)/],
  ['deletes saved data', /\b(local|session)Storage\s*\.\s*(removeItem|clear)\b|\bdelete (window\.)?(local|session)Storage|deleteDatabase/],
  ['uses IndexedDB or cookies', /\bindexedDB\b|\bdocument\.cookie\b/],
  [
    'uses the code that saves daily or Featured Case games',
    /['"](@\/lib|\.{1,2}(\/\.\.)*(\/lib)?)\/(localStorage|featuredStorage|statsRecovery|featuredRecovery|statsCalculation)['"]/,
  ],
  ['changes the player ID', /\b(storePlayerHash|syncExistingHashToBackups)\b/],
  ['sends a daily or Featured Case result', /\bsubmit(Game|Featured)Result\b/],
  ['schedules a daily', /\b(getPuzzleForDay|getTodaysPuzzle|createScheduleEntry|updatePuzzleLastShown)\b/],
  [
    'uses a table that is not its own',
    /\.from\(\s*['"`](?!anatomy_)|\b(insert into|update|delete from|truncate)\s+(public\.)?(conditions|puzzles|puzzle_schedule|puzzle_systems|hints|game_results|featured_\w+|sync_\w+)\b/i,
  ],
]

function problems(file: string, code: string) {
  const found = FORBIDDEN.filter(([, pattern]) => pattern.test(code)).map(([problem]) => problem)
  if (file !== STORAGE_FILE && /\.setItem\(|\b(local|session)Storage\s*(\[|\.\w+\s*=[^=])/.test(code)) found.push('writes to storage outside the storage file')
  return found
}

describe('Anatomy code', () => {
  it('leaves everything players already have alone', () => {
    const found = files.map((file) => [file, problems(file, fs.readFileSync(path.join(ROOT, file), 'utf8'))] as const)
    expect(found.filter(([, list]) => list.length > 0)).toEqual([])
  })

  it.each([
    ["localStorage.setItem('radiordle_statistics', '{}')", 'names a key or cookie that is not its own'],
    ['const key = `radiordle_game_day_${day}`', 'names a key or cookie that is not its own'],
    ["localStorage.removeItem('radiordle_anatomy_counts')", 'deletes saved data'],
    ['localStorage.clear()', 'deletes saved data'],
    ["document.cookie = 'x=1'", 'uses IndexedDB or cookies'],
    ["import { updateStatistics } from '@/lib/localStorage'", 'uses the code that saves daily or Featured Case games'],
    ["import { saveCase } from '../featuredStorage'", 'uses the code that saves daily or Featured Case games'],
    ["import { x } from '../../lib/statsRecovery'", 'uses the code that saves daily or Featured Case games'],
    ['await submitGameResult(result)', 'sends a daily or Featured Case result'],
    ['await getPuzzleForDay(3)', 'schedules a daily'],
    ["supabase.from('conditions').insert(rows)", 'uses a table that is not its own'],
    ['delete from public.game_results', 'uses a table that is not its own'],
  ])('would be caught: %s', (code, problem) => expect(problems(STORAGE_FILE, code)).toContain(problem))

  it.each(["localStorage.setItem('radiordle_anatomy_counts', '{}')", "localStorage['radiordle_anatomy_counts'] = '{}'"])(
    'writes its own keys in one file only: %s',
    (code) => {
      expect(problems(STORAGE_FILE, code)).toEqual([])
      expect(problems('components/anatomy/Learn.tsx', code)).toEqual(['writes to storage outside the storage file'])
    },
  )
})
