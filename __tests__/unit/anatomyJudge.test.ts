import { describe, expect, it } from 'vitest'
import { makeJudge } from '@/lib/anatomy/judge'
import { inSentence, wrongText } from '@/lib/anatomy/wording'
import { checkNames } from '@/scripts/anatomy/checkNames'
import type { AnatomyStructure } from '@/types/anatomy'
import { inventedLibrary } from '../fixtures/anatomy/inventedLibrary'

/** Typed answers (ANATOMY_PLAN.md §3, Answer rules). `pnpm anatomy:check` tries every name of the real list too. */

const add = (id: string, also: string[] = [], close: AnatomyStructure['close'] = [], sided = false): AnatomyStructure => ({
  id,
  name: id[0].toUpperCase() + id.slice(1).replaceAll('-', ' '),
  also,
  close,
  sided,
  groups: ['gi'],
})

const structures = [
  ...inventedLibrary.structures,
  add('ileum'),
  add('ilium-bone', ['iliac bone', 'ilium']),
  add('left-gastric-artery', [], [['right-gastric-artery', 'near']], true),
  add('right-gastric-artery', [], [['left-gastric-artery', 'near']], true),
  add('superior-mesenteric-artery', ['SMA']),
  add('inferior-mesenteric-artery', ['IMA']),
  add('third-cranial-nerve', ['oculomotor nerve', 'CN III']),
  add('esophagus'),
  add('coracoid-process', [], [['scapula', 'broad']]),
  add('scapula', ['shoulder blade']),
  add('first-rib'),
  add('sternocleidomastoid', ['SCM']),
  add('xiphoid-process'),
].filter((entry, i, all) => all.findIndex(({ id }) => id === entry.id) === i && entry.id !== 'ilium')

const judge = makeJudge(structures)
const result = (id: string, typed: string) => {
  const { result, why } = judge(id, typed)
  return why ? `${result}, ${why}` : result
}

describe('typed answers', () => {
  it('every name is right for its own structure, and close for the ones that list it', () => {
    expect(checkNames(structures)).toEqual([])
  })

  it.each([
    // Other names, shorthand and how it is typed
    ['inferior-vena-cava', 'IVC'],
    ['inferior-vena-cava', '  the INFERIOR vena-cava '],
    ['inferior-vena-cava', 'inf vena cava'],
    ['femoral-head', 'head of femur'],
    ['third-cranial-nerve', 'CN3'],
    ['third-cranial-nerve', '3rd cranial nerve'],
    ['esophagus', 'oesophagus'],
    ['psoas-major', 'psoas major muscle'],
    ['spleen', 'left spleen'],
    ['left-gastric-artery', 'left gastric a.'],
    ['coracoid-process', 'coracoid process of the scapula'],
    // Spelling mistakes
    ['gallbladder', 'gallblader'],
    ['gallbladder', 'gall bladder'],
    ['pancreas', 'pancreus'],
    ['duodenum', 'duodenem'],
    ['hippocampus', 'hipocampus'],
    ['xiphoid-process', 'zyphoid process'],
    ['sternocleidomastoid', 'sterno clydo mastoid'],
  ])('%s: "%s" is right', (id, typed) => expect(result(id, typed)).toBe('right'))

  it.each([
    ['abdominal-aorta', 'aorta', 'broad'],
    ['caudate-lobe', 'liver', 'broad'],
    ['caudate-lobe', 'caudate', 'broad'],
    ['liver', 'caudate lobe', 'part'],
    ['putamen', 'caudate nucleus', 'near'],
    ['putamen', 'caudate', 'near'],
    ['left-gastric-artery', 'right gastric artery', 'near'],
    ['superior-mesenteric-artery', 'inferior mesenteric artery', 'near'],
    ['ileum', 'ilium', 'spelling'],
    ['ilium-bone', 'ileum', 'spelling'],
  ])('%s: "%s" is close, %s', (id, typed, why) => expect(result(id, typed)).toBe(`close, ${why}`))

  it.each([
    ['spleen', 'liver'],
    ['spleen', 'livr'],
    ['spleen', 'James'],
    ['kidney', 'asdfgh'],
    ['first-rib', 'femur'],
  ])('%s: "%s" is wrong', (id, typed) => expect(result(id, typed)).toBe('wrong'))

  it('says what a wrong guess was read as', () => {
    expect(judge('spleen', 'livr')).toEqual({ result: 'wrong', matched: 'Liver' })
    expect(judge('spleen', 'James')).toEqual({ result: 'wrong' })
  })

  it.each(['', '   ', '?!'])('"%s" is no guess', (typed) => expect(result('spleen', typed)).toBe('empty'))

  it('opposite beginnings are no typing slips', () => {
    const ducts = ['Intrahepatic bile duct', 'Extrahepatic bile duct'].map((name) => ({ id: name.slice(0, 5), name, also: [], close: [] }))
    const own = makeJudge(ducts)
    expect(own('Intra', 'intrahepatc bile duct').result).toBe('right')
    expect(own('Intra', 'extrahepatic bile duct').result).not.toBe('right')
    expect(own('Extra', 'intrahepatic bile duct').result).not.toBe('right')
  })

  it('one word typed every time never scores by itself', () => {
    const right = structures.filter(({ id }) => ['James', 'muscle', 'artery', 'left', 'a'].some((typed) => result(id, typed) === 'right'))
    expect(right).toEqual([])
  })

  it('a missing or swapped letter in the middle of a long name is still right, unless it spells another structure', () => {
    const bad = structures.flatMap(({ id, name }) => {
      if (name.length < 9 || id === 'first-rib') return [] // A number must be exact
      const middle = Math.floor(name.length / 2)
      const typos = [name.slice(0, middle) + name.slice(middle + 1), name.slice(0, middle) + name[middle + 1] + name[middle] + name.slice(middle + 2)]
      return typos.filter((typed) => result(id, typed) !== 'right').map((typed) => `${id}: ${typed}`)
    })
    expect(bad).toEqual([])
  })
})

describe('what a player reads', () => {
  it('writes names as part of a sentence', () => {
    expect(['Caudate lobe', 'Achilles tendon', 'C5 vertebra', 'IVC'].map(inSentence)).toEqual(['caudate lobe', 'Achilles tendon', 'C5 vertebra', 'IVC'])
    const mark = inventedLibrary.marks[0]
    expect(wrongText('Liver', { mark, result: 'wrong', said: 'Spleen' })).toBe('Not spleen. It’s the liver.')
    expect(wrongText('Liver', { mark, result: 'wrong', said: '' })).toBe('It’s the liver.')
  })
})
