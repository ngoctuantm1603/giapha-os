import { expect, test } from 'bun:test'

import type { Person, Relationship } from '@/types'

import { branchMembers, familySideRoots } from './familySides'
import {
  firstDrawingRoot,
  makeDrawnElsewhere,
  splitDrawnChildren
} from './treeRoot'

const p = (id: string, gender: Person['gender'] = 'male') =>
  ({
    id,
    full_name: id,
    gender,
    birth_order: null,
    generation: null,
    is_in_law: false,
    birth_year: null
  }) as Person
const r = (
  a: string,
  b: string,
  type: Relationship['type'] = 'biological_child'
) => ({ id: a + b + type, type, person_a: a, person_b: b }) as Relationship

// Me with birth parents, adoptive parents and a wife; grandparents on every side.
const people = [
  p('me'),
  p('dad'),
  p('mom', 'female'),
  p('grandpa'),
  p('grandma', 'female'),
  p('mGrandpa'),
  p('mGrandma', 'female'),
  p('adDad'),
  p('adMom', 'female'),
  p('adGrandpa'),
  p('adMomDad'),
  p('wife', 'female'),
  p('wifeDad'),
  p('wifeMom', 'female'),
  p('kid')
]
const links = [
  r('grandpa', 'grandma', 'marriage'),
  r('grandpa', 'dad'),
  r('grandma', 'dad'),
  r('mGrandpa', 'mGrandma', 'marriage'),
  r('mGrandpa', 'mom'),
  r('mGrandma', 'mom'),
  r('dad', 'mom', 'marriage'),
  r('dad', 'me'),
  r('mom', 'me'),
  r('adDad', 'adMom', 'marriage'),
  r('adDad', 'me', 'adopted_child'),
  r('adMom', 'me', 'adopted_child'),
  r('adGrandpa', 'adDad'),
  r('adMomDad', 'adMom'),
  r('wifeDad', 'wifeMom', 'marriage'),
  r('wifeDad', 'wife'),
  r('wifeMom', 'wife'),
  r('me', 'wife', 'marriage'),
  r('me', 'kid'),
  r('wife', 'kid')
]

test('every side starts from the top ancestor of the right parent', () => {
  expect(familySideRoots('me', people, links)).toEqual({
    paternal: 'grandpa',
    maternal: 'mGrandpa',
    adoptivePaternal: 'adGrandpa',
    adoptiveMaternal: 'adMomDad',
    inLaws: 'wifeDad'
  })
})

test('a side that is not recorded yet is null; a parent without parents is the root', () => {
  const sides = familySideRoots(
    'me',
    [p('me'), p('dad'), p('mom', 'female')],
    [r('dad', 'me'), r('mom', 'me')]
  )
  expect(sides).toEqual({
    paternal: 'dad',
    maternal: 'mom',
    adoptivePaternal: null,
    adoptiveMaternal: null,
    inLaws: null
  })
})

test('climbing stops at a circular record', () => {
  const sides = familySideRoots(
    'me',
    [p('me'), p('a'), p('b')],
    [r('a', 'me'), r('b', 'a'), r('a', 'b')]
  )
  expect(['a', 'b']).toContain(sides.paternal!)
})

test('branch members are descendants and their spouses, not other lines', () => {
  const maternal = branchMembers('mGrandpa', links)
  expect(maternal.has('mom')).toBe(true)
  expect(maternal.has('dad')).toBe(true)
  expect(maternal.has('me')).toBe(true)
  expect(maternal.has('kid')).toBe(true)
  expect(maternal.has('grandpa')).toBe(false)
  expect(maternal.has('wifeDad')).toBe(false)
})

test('whole-family view draws each family once, under the first root that reaches it', () => {
  const map = new Map(people.map((x) => [x.id, x]))
  const owner = firstDrawingRoot([p('grandpa'), p('mGrandpa')], map, links)
  expect(owner.get('me')).toBe('grandpa')
  expect(owner.get('kid')).toBe('grandpa')
  // The mother is a child only of her own line, so she is drawn there.
  expect(owner.get('mom')).toBe('mGrandpa')
})

test('a child of a couple whose two sides are both recorded is drawn once', () => {
  const map = new Map(people.map((x) => [x.id, x]))
  const roots = [p('grandpa'), p('wifeDad')]
  const elsewhere = makeDrawnElsewhere(roots, map, links)!
  // Under the wife's father, the wife's child is already drawn under grandpa.
  const { shown, elsewhere: note } = splitDrawnChildren(
    [{ id: 'kid' }],
    'wifeDad',
    elsewhere
  )
  expect(shown).toEqual([])
  expect(note).toBe('grandpa')
  // Under grandpa the same child stays.
  expect(
    splitDrawnChildren([{ id: 'kid' }], 'grandpa', elsewhere).shown
  ).toEqual([{ id: 'kid' }])
  // A single root never hides anything.
  expect(makeDrawnElsewhere([p('grandpa')], map, links)).toBeUndefined()
})
