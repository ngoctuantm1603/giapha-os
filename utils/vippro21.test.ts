import { expect, test } from 'bun:test'

import type { Person, Relationship } from '@/types'

import { buildBubbleGraph } from './bubbleGraph'
import {
  buildAdjacencyLists,
  getNodeChildren,
  groupedTreeChildren
} from './treeHelpers'
import { pickAllRoots } from './treeRoot'

const p = (id: string, gender: Person['gender'] = 'male', order?: number) =>
  ({
    id,
    full_name: id,
    gender,
    birth_order: order ?? null,
    generation: null,
    is_in_law: false,
    birth_year: null
  }) as Person
const r = (
  a: string,
  b: string,
  type: Relationship['type'] = 'biological_child'
) => ({ id: a + b + type, type, person_a: a, person_b: b }) as Relationship
const f = p('father'),
  m = p('mother', 'female'),
  w = p('second', 'female'),
  a = p('a', 'female', 1),
  b = p('b', 'male', 2),
  c = p('c', 'male', 1),
  isolated = p('isolated')
const persons = [f, m, w, a, b, c, isolated]
const map = new Map(persons.map((x) => [x.id, x]))
const rels = [
  r(f.id, m.id, 'marriage'),
  r(f.id, w.id, 'marriage'),
  r(f.id, a.id),
  r(m.id, a.id),
  r(m.id, b.id),
  r(f.id, b.id),
  r(f.id, c.id),
  r(w.id, c.id)
]
test('multi-wife children stay grouped by actual parents and rank within group', () => {
  const adj = buildAdjacencyLists(rels, map)
  const spouses = adj.spousesByPersonId.get(f.id)!
  const children = groupedTreeChildren(
    getNodeChildren(f.id, adj, spouses),
    f.id,
    spouses,
    adj,
    map
  )
  expect(children.map((x) => x.id)).toEqual(['a', 'b', 'c'])
  expect(children.map((x) => x.parentLabel)).toEqual([
    'father & mother',
    'father & mother',
    'father & second'
  ])
})
test('non-married co-parent gets a display-only card; unrelated children are not pulled', () => {
  const adj = buildAdjacencyLists(
    [r(f.id, a.id), r(m.id, a.id), r(m.id, b.id)],
    map
  )
  const coparents = adj.spousesByPersonId.get(f.id)!
  expect(coparents[0]).toMatchObject({ person: m, coParent: true })
  expect(getNodeChildren(f.id, adj, coparents).map((x) => x.id)).toEqual(['a'])
})
test('all roots cover every disconnected branch and deduplicate married root pairs', () => {
  const roots = pickAllRoots(persons, rels)
  const graph = buildBubbleGraph(map, rels, roots)
  expect(
    new Set(graph.nodes.flatMap((x) => x.people.map((p) => p.id)))
  ).toEqual(new Set(persons.map((p) => p.id)))
  expect(roots.map((x) => x.id)).toEqual(['father', 'isolated'])
})
test('adding ancestors changes automatic roots, explicitly chosen branch remains independent', () => {
  const old = pickAllRoots([f, a], [r(f.id, a.id)])
  const grand = p('grand')
  const updated = pickAllRoots(
    [grand, f, a],
    [r(grand.id, f.id), r(f.id, a.id)]
  )
  expect(old.map((x) => x.id)).toEqual(['father'])
  expect(updated.map((x) => x.id)).toEqual(['grand'])
  const graph = buildBubbleGraph(
    new Map([grand, f, a].map((x) => [x.id, x])),
    [r(grand.id, f.id), r(f.id, a.id)],
    [f]
  )
  expect(graph.nodes.map((n) => n.id)).toEqual(['father', 'a'])
})
test('bubble shares actual parent group labels', () => {
  const graph = buildBubbleGraph(map, rels, [f])
  expect(graph.links.find((l) => l.target === 'c')?.parentLabel).toBe(
    'father & second'
  )
})
test('an in-law without parents never becomes a separate root of the whole family', () => {
  // The in-law id sorts before the ancestors, as random ids may in real data.
  const gp = p('grandpa'),
    gm = p('grandma', 'female'),
    son = p('son', 'male', 1),
    wife = p('a-wife', 'female'),
    kid = p('kid', 'male', 1)
  const people = [wife, gp, gm, son, kid]
  const links = [
    r(gp.id, gm.id, 'marriage'),
    r(gp.id, son.id),
    r(gm.id, son.id),
    r(son.id, wife.id, 'marriage'),
    r(son.id, kid.id),
    r(wife.id, kid.id)
  ]
  const roots = pickAllRoots(people, links)
  expect(roots).toHaveLength(1)
  expect(['grandpa', 'grandma']).toContain(roots[0].id)
  const graph = buildBubbleGraph(
    new Map(people.map((x) => [x.id, x])),
    links,
    roots
  )
  const ids = graph.nodes.flatMap((x) => x.people.map((q) => q.id))
  expect(ids.length).toBe(new Set(ids).size)
  expect(new Set(ids)).toEqual(new Set(people.map((x) => x.id)))
})
