import type { Person, Relationship } from '@/types'
import { normalizeSearchText } from '@/utils/search'

import { parentKey } from './familyEntryHelpers'

export type QualityIssue =
  | 'vip2NoParent'
  | 'vip2OneParent'
  | 'vip2NoLinks'
  | 'vip2NameMatch'
  | 'vip2GenerationMismatch'
  | 'vip2Cycle'
  | 'vip2InvalidAge'
  | 'vip2MissingBirthday'
  | 'vip2DuplicateOrder'
  | 'vip21UnrecordedMarriage'
export function reviewFamily(
  persons: Person[],
  relations: Relationship[]
): Record<QualityIssue, Person[]> {
  const result: Record<QualityIssue, Person[]> = {
    vip2NoParent: [],
    vip2OneParent: [],
    vip2NoLinks: [],
    vip2NameMatch: [],
    vip2GenerationMismatch: [],
    vip2Cycle: [],
    vip2InvalidAge: [],
    vip2MissingBirthday: [],
    vip2DuplicateOrder: [],
    vip21UnrecordedMarriage: []
  }
  const map = new Map(persons.map((p) => [p.id, p]))
  const parents = relations.filter(
    (r) => r.type === 'biological_child' || r.type === 'adopted_child'
  )
  const marriages = new Set(
    relations
      .filter((r) => r.type === 'marriage')
      .map((r) => [r.person_a, r.person_b].sort().join(','))
  )
  const linked = new Set(relations.flatMap((r) => [r.person_a, r.person_b]))
  const incoming = new Map<string, Relationship[]>(),
    outgoing = new Map<string, string[]>()
  for (const r of parents) {
    incoming.set(r.person_b, [...(incoming.get(r.person_b) ?? []), r])
    outgoing.set(r.person_a, [...(outgoing.get(r.person_a) ?? []), r.person_b])
  }
  const nameGroups = new Map<string, Person[]>(),
    orderGroups = new Map<string, Person[]>()
  const add = (issue: QualityIssue, p: Person) => {
    if (!result[issue].some((x) => x.id === p.id)) result[issue].push(p)
  }
  for (const p of persons) {
    const links = incoming.get(p.id) ?? []
    if (links.length === 0 && !p.is_in_law) add('vip2NoParent', p)
    if (
      new Set(
        links
          .filter((r) => r.type === 'biological_child')
          .map((r) => r.person_a)
      ).size === 1
    )
      add('vip2OneParent', p)
    const biological = links
      .filter((r) => r.type === 'biological_child')
      .map((r) => r.person_a)
    if (
      biological.length === 2 &&
      !marriages.has([...biological].sort().join(','))
    )
      add('vip21UnrecordedMarriage', p)
    if (!linked.has(p.id)) add('vip2NoLinks', p)
    if (p.birth_year == null) add('vip2MissingBirthday', p)
    const name = normalizeSearchText(p.full_name)
    if (name) nameGroups.set(name, [...(nameGroups.get(name) ?? []), p])
    const key = parentKey(links, p.id)
    if (key && p.birth_order != null) {
      const group = key + ':' + p.birth_order
      orderGroups.set(group, [...(orderGroups.get(group) ?? []), p])
    }
    for (const r of links) {
      const pa = map.get(r.person_a)
      if (!pa) continue
      if (
        p.generation != null &&
        pa.generation != null &&
        p.generation !== pa.generation + 1
      )
        add('vip2GenerationMismatch', p)
      if (p.birth_year != null && pa.birth_year != null) {
        const a = [p.birth_year, p.birth_month, p.birth_day],
          b = [pa.birth_year, pa.birth_month, pa.birth_day]
        for (let i = 0; i < 3; i++) {
          if (a[i] == null || b[i] == null) break
          if (a[i] !== b[i]) {
            if (a[i]! < b[i]!) add('vip2InvalidAge', p)
            break
          }
        }
      }
    }
  }
  for (const group of nameGroups.values())
    if (group.length > 1) for (const p of group) add('vip2NameMatch', p)
  for (const group of orderGroups.values())
    if (group.length > 1) for (const p of group) add('vip2DuplicateOrder', p)
  // iterative DFS; only back-edge path members are flagged, no recursion limit.
  const done = new Set<string>()
  for (const p of persons) {
    if (done.has(p.id)) continue
    const active = new Map<string, number>(),
      stack: { id: string; offset: number }[] = [{ id: p.id, offset: 0 }]
    active.set(p.id, 0)
    while (stack.length) {
      const top = stack[stack.length - 1],
        next = (outgoing.get(top.id) ?? [])[top.offset++]
      if (next === undefined) {
        done.add(top.id)
        active.delete(top.id)
        stack.pop()
        continue
      }
      const at = active.get(next)
      if (at !== undefined) {
        for (const n of stack.slice(at)) {
          const item = map.get(n.id)
          if (item) add('vip2Cycle', item)
        }
      } else if (!done.has(next)) {
        active.set(next, stack.length)
        stack.push({ id: next, offset: 0 })
      }
    }
  }
  return result
}
