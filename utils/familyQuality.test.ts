import { expect, test } from 'bun:test'

import type { Person, Relationship } from '@/types'

import { reviewFamily } from './familyQuality'

const p = (id: string, name: string, extra: Partial<Person> = {}) =>
  ({ id, full_name: name, gender: 'male', ...extra }) as Person
const r = (a: string, b: string) =>
  ({
    id: a + b,
    person_a: a,
    person_b: b,
    type: 'biological_child'
  }) as Relationship
test('quality detects duplicate ranks in same family, missing parents, similar names, cycles and bad ages', () => {
  const people = [
    p('f', 'Cha', { birth_year: 1980, generation: 1 }),
    p('a', 'Nguyễn Văn An', {
      birth_year: 1900,
      birth_order: 1,
      generation: 4
    }),
    p('b', 'Nguyen Van An', { birth_order: 1 }),
    p('c', 'Unlinked')
  ]
  const q = reviewFamily(people, [r('f', 'a'), r('f', 'b'), r('a', 'f')])
  expect(q.vip2DuplicateOrder.map((x) => x.id)).toEqual(['a', 'b'])
  expect(q.vip2Cycle.map((x) => x.id).sort()).toEqual(['a', 'f'])
  expect(q.vip2InvalidAge.map((x) => x.id)).toContain('a')
  expect(q.vip2GenerationMismatch.map((x) => x.id)).toContain('a')
  expect(q.vip2NameMatch.map((x) => x.id)).toEqual(['a', 'b'])
  expect(q.vip2NoLinks.map((x) => x.id)).toEqual(['c'])
  expect(q.vip2OneParent.map((x) => x.id)).toContain('a')
})
