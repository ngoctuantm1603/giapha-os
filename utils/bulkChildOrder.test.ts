import { expect, test } from 'bun:test'

import { emptyBulkChildRow } from '@/components/relationship/relationshipTypes'

import { childrenOfParentGroup, suggestedChildOrders } from './bulkChildOrder'

const row = (
  id: string,
  name: string,
  birthOrder = '',
  birthOrderManual = false
) => ({ ...emptyBulkChildRow(), id, name, birthOrder, birthOrderManual })
const orders = (
  rows: ReturnType<typeof row>[],
  existing: (number | null)[] = []
) =>
  suggestedChildOrders(
    rows,
    existing.map((birth_order) => ({ birth_order }))
  ).map((r) => r.birthOrder)
test('first batch defaults to one, two, three', () =>
  expect(orders([row('a', 'A'), row('b', 'B'), row('c', '')])).toEqual([
    '1',
    '2',
    '3'
  ]))
test('append after max and count including unknown existing ranks', () => {
  expect(orders([row('a', 'A'), row('b', 'B')], [1, 5, null])).toEqual([
    '6',
    '7'
  ])
  expect(orders([row('a', 'A')], [null, null])).toEqual(['3'])
})
test('manual inputs remain including unknown, automatic rows avoid manual ranks', () =>
  expect(
    orders([
      row('a', 'A', '3', true),
      row('b', 'B'),
      row('c', 'C', '', true),
      row('d', 'D')
    ])
  ).toEqual(['3', '1', '', '2']))
test('blank row does not consume a rank before named rows', () =>
  expect(orders([row('a', ''), row('b', 'B'), row('c', 'C')])).toEqual([
    '3',
    '1',
    '2'
  ]))
test('deleting or changing parent group recomputes auto rows only', () => {
  expect(orders([row('b', 'B'), row('c', 'C', '9', true)], [1, 2])).toEqual([
    '3',
    '9'
  ])
  expect(orders([row('b', 'B'), row('c', 'C', '9', true)])).toEqual(['1', '9'])
})
test('exact biological parent group excludes different mothers, unknown or adopted links', () => {
  const children = ['a', 'b', 'c', 'd'].map((id, i) => ({
    id,
    birth_order: i + 1
  }))
  const l = (
    person_a: string,
    person_b: string,
    type = 'biological_child'
  ) => ({ person_a, person_b, type })
  const links = [
    l('f', 'a'),
    l('m', 'a'),
    l('f', 'b'),
    l('second', 'b'),
    l('f', 'c'),
    l('f', 'd', 'adopted_child'),
    l('m', 'd', 'adopted_child')
  ]
  expect(
    childrenOfParentGroup(children, links, 'f', 'm').map((c) => c.id)
  ).toEqual(['a'])
  expect(
    childrenOfParentGroup(children, links, 'f', 'second').map((c) => c.id)
  ).toEqual(['b'])
  expect(
    childrenOfParentGroup(children, links, 'f', null).map((c) => c.id)
  ).toEqual(['c'])
})
