import { expect, test } from 'bun:test'

import type { Person, Relationship } from '@/types'

import { makeSiblingBadges, withAutoBirthOrder } from './siblingRank'
import { buildAdjacencyLists, groupedTreeChildren } from './treeHelpers'

const p = (id: string, gender: Person['gender'], order: number | null = null) =>
  ({
    id,
    full_name: id,
    gender,
    birth_order: order,
    birth_year: null
  }) as Person
const r = (
  a: string,
  b: string,
  type: Relationship['type'] = 'biological_child',
  created_at = ''
) =>
  ({
    id: a + b + type,
    type,
    person_a: a,
    person_b: b,
    created_at
  }) as Relationship

const badges = (people: Person[], links: Relationship[]) => {
  const filled = withAutoBirthOrder(people, links)
  return makeSiblingBadges(new Map(filled.map((x) => [x.id, x])), links)
}

test('children without an order are ranked by who was entered first', () => {
  const people = [p('dad', 'male'), p('a-ha', 'female'), p('z-hung', 'male')]
  const links = [
    r('dad', 'a-ha', 'biological_child', '2026-12-21T08:46:07Z'),
    r('dad', 'z-hung', 'biological_child', '2026-12-21T08:46:06Z')
  ]
  const of = badges(people, links)
  expect(of('z-hung', 'dad')).toEqual({ eldest: true, rank: 1, adopted: false })
  expect(of('a-ha', 'dad')).toEqual({ eldest: false, rank: 2, adopted: false })
})

test('a stored order wins; the missing one takes the free rank', () => {
  const people = [p('dad', 'male'), p('ha', 'female', 1), p('hung', 'male')]
  const links = [
    r('dad', 'hung', 'biological_child', '1'),
    r('dad', 'ha', 'biological_child', '2')
  ]
  const filled = withAutoBirthOrder(people, links)
  expect(filled.find((x) => x.id === 'ha')?.birth_order).toBe(1)
  expect(filled.find((x) => x.id === 'hung')?.birth_order).toBe(2)
  // The input is not modified, and complete data comes back as is.
  expect(people[2].birth_order).toBeNull()
  expect(withAutoBirthOrder(filled, links)).toBe(filled)
})

test('an older daughter is the first child, regardless of younger sons', () => {
  const people = [
    p('dad', 'male'),
    p('yen', 'female', 1),
    p('tien', 'female', 2),
    p('hau', 'male', 5)
  ]
  const of = badges(people, [
    r('dad', 'yen'),
    r('dad', 'tien'),
    r('dad', 'hau')
  ])
  expect(of('hau', 'dad')).toEqual({ eldest: false, rank: 5, adopted: false })
  expect(of('yen', 'dad')).toEqual({ eldest: true, rank: 1, adopted: false })
})

test('a family with daughters only marks the first daughter', () => {
  const people = [p('dad', 'male'), p('b', 'female', 2), p('a', 'female', 1)]
  const of = badges(people, [r('dad', 'a'), r('dad', 'b')])
  expect(of('a', 'dad')?.eldest).toBe(true)
  expect(of('b', 'dad')?.eldest).toBe(false)
})

test('birth and adoptive parents are kept apart in each branch', () => {
  const people = [
    p('ha', 'male'),
    p('gai', 'female'),
    p('khanh', 'male'),
    p('duom', 'female'),
    p('tuan', 'male', 1),
    p('hien', 'female', 2),
    p('anh', 'female', 3)
  ]
  const links = [
    r('ha', 'gai', 'marriage'),
    r('khanh', 'duom', 'marriage'),
    r('ha', 'tuan'),
    r('gai', 'tuan'),
    r('ha', 'hien'),
    r('gai', 'hien'),
    r('khanh', 'tuan', 'adopted_child'),
    r('duom', 'tuan', 'adopted_child'),
    r('khanh', 'anh'),
    r('duom', 'anh')
  ]
  const of = badges(people, links)
  expect(of('tuan', 'ha')?.adopted).toBe(false)
  expect(of('tuan', 'khanh')?.adopted).toBe(true)

  const map = new Map(people.map((x) => [x.id, x]))
  const adj = buildAdjacencyLists(links, map)
  for (const parent of ['ha', 'khanh']) {
    const rows = groupedTreeChildren(
      adj.childrenByPersonId.get(parent)!,
      parent,
      adj.spousesByPersonId.get(parent)!,
      adj,
      map
    )
    // One group, and no "child of" label naming the other family.
    expect(new Set(rows.map((x) => x.parentGroup)).size).toBe(1)
    expect(rows.every((x) => x.parentLabel === undefined)).toBe(true)
  }
})

test('each exact parent group has its own first child regardless of gender', () => {
  const people = [
    p('dad', 'male'),
    p('wife1', 'female'),
    p('wife2', 'female'),
    p('girl', 'female', 1),
    p('boy', 'male', 2),
    p('other', 'other', 1),
    p('unconfirmed', 'male', 2)
  ]
  const links = [
    r('dad', 'wife1', 'marriage'),
    r('dad', 'wife2', 'marriage'),
    r('dad', 'girl'),
    r('wife1', 'girl'),
    r('dad', 'boy'),
    r('wife1', 'boy'),
    r('dad', 'other'),
    r('wife2', 'other'),
    r('dad', 'unconfirmed')
  ]
  const of = badges(people, links)
  expect(of('girl', 'dad')?.eldest).toBe(true)
  expect(of('girl', 'wife1')?.eldest).toBe(true)
  expect(of('boy', 'dad')?.eldest).toBe(false)
  expect(of('other', 'dad')?.eldest).toBe(true)
  expect(of('other', 'wife2')?.eldest).toBe(true)
  expect(of('unconfirmed', 'dad')?.eldest).toBe(false)
})

test('a known rank 2 is never relabelled as first if rank 1 has not been entered', () => {
  const of = badges([p('dad', 'male'), p('son', 'male', 2)], [r('dad', 'son')])
  expect(of('son', 'dad')).toEqual({ eldest: false, rank: 2, adopted: false })
})

test('duplicate historical rank 1 does not highlight an arbitrary winner', () => {
  const of = badges(
    [p('dad', 'male'), p('a', 'female', 1), p('b', 'male', 1)],
    [r('dad', 'a'), r('dad', 'b')]
  )
  expect(of('a', 'dad')?.eldest).toBe(false)
  expect(of('b', 'dad')?.eldest).toBe(false)
})

test('a spouse-only child uses its actual parent group and an unrelated profile has no badge', () => {
  const of = badges(
    [
      p('dad', 'male'),
      p('wife', 'female'),
      p('child', 'female', 1),
      p('stranger', 'male')
    ],
    [r('dad', 'wife', 'marriage'), r('wife', 'child')]
  )
  expect(of('child', 'dad')).toEqual({ eldest: true, rank: 1, adopted: false })
  expect(of('stranger', 'dad')).toBeNull()
})

test('display fallback respects typed parent groups and leaves saved input unchanged', () => {
  const people = [p('dad', 'male'), p('birth', 'female'), p('adopted', 'male')]
  const links = [r('dad', 'birth'), r('dad', 'adopted', 'adopted_child')]
  const filled = withAutoBirthOrder(people, links)
  expect(filled.map((x) => x.birth_order)).toEqual([null, 1, 1])
  expect(people.map((x) => x.birth_order)).toEqual([null, null, null])
  const of = badges(people, links)
  expect(of('birth', 'dad')).toEqual({ eldest: true, rank: 1, adopted: false })
  expect(of('adopted', 'dad')).toEqual({ eldest: true, rank: 1, adopted: true })
})
