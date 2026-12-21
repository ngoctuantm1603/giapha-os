import { describe, expect, test } from 'bun:test'

import type { EnrichedRelationship } from '@/components/relationship/relationshipTypes'
import type { Person } from '@/types'

import {
  defaultOtherParent,
  defaultSharedParents,
  orderGroups,
  validOrder
} from './familyEntryHelpers'

const anchor = { gender: 'male' } as Person
const link = (
  id: string,
  gender: 'male' | 'female',
  direction: 'parent' | 'spouse' = 'spouse'
) =>
  ({
    id,
    type: direction === 'parent' ? 'biological_child' : 'marriage',
    direction,
    targetPerson: { id, gender },
    note: null
  }) as EnrichedRelationship
describe('VIP PRO 2 defaults', () => {
  test('one spouse preselected; no spouse unknown; multiple require explicit choice', () => {
    expect(defaultOtherParent(anchor, [link('m', 'female')])).toBe('m')
    expect(defaultOtherParent(anchor, [])).toBe('unknown')
    expect(
      defaultOtherParent(anchor, [link('m', 'female'), link('n', 'female')])
    ).toBe('')
  })
  test('existing child parent beats suggested spouse; no inferred adopted parent', () => {
    expect(
      defaultOtherParent(
        anchor,
        [link('m', 'female')],
        [{ person_a: 'other', person_b: 'child', type: 'biological_child' }],
        'a'
      )
    ).toBe('other')
    expect(
      defaultOtherParent(
        anchor,
        [link('m', 'female')],
        [],
        'a',
        'adopted_child'
      )
    ).toBe('unknown')
  })
  test('shared parents and exact parent groups', () => {
    expect(
      defaultSharedParents([
        link('f', 'male', 'parent'),
        link('m', 'female', 'parent')
      ])
    ).toEqual(['f', 'm'])
    const children = [
      { id: 'x', birth_order: 1 },
      { id: 'y', birth_order: 1 },
      { id: 'z', birth_order: 2 }
    ]
    const parents = [
      { person_a: 'f', person_b: 'x', type: 'biological_child' },
      { person_a: 'f', person_b: 'y', type: 'biological_child' },
      { person_a: 'm', person_b: 'y', type: 'biological_child' },
      { person_a: 'f', person_b: 'z', type: 'biological_child' }
    ]
    expect(
      orderGroups(children, parents).map((g) => g.map((p) => p.id))
    ).toEqual([['x', 'z'], ['y']])
  })
  test('unknown ranks allowed, bad ranks rejected', () => {
    expect(validOrder('')).toBe(true)
    expect(validOrder('1')).toBe(true)
    for (const input of ['0', '-1', '1.5', '2147483648'])
      expect(validOrder(input)).toBe(false)
  })
})
