import type { Person, Relationship } from '@/types'

/** The family sides seen from one person ("me"): birth, adoptive and in-laws. */
export type FamilySide =
  'paternal' | 'maternal' | 'adoptivePaternal' | 'adoptiveMaternal' | 'inLaws'

export const FAMILY_SIDES: readonly FamilySide[] = [
  'paternal',
  'maternal',
  'adoptivePaternal',
  'adoptiveMaternal',
  'inLaws'
]

/** Browser-local choice of who "me" is; never written to the database. */
export const ME_STORAGE_KEY = 'giapha_me_v22'

type SidePerson = Pick<Person, 'id' | 'gender'>
type SideRelationship = Pick<Relationship, 'type' | 'person_a' | 'person_b'>

const isChildLink = (r: SideRelationship) =>
  r.type === 'biological_child' || r.type === 'adopted_child'

interface Parents {
  bioFather?: string
  bioMother?: string
  adoptFather?: string
  adoptMother?: string
}

function parentIndex(
  relationships: SideRelationship[],
  persons: ReadonlyMap<string, SidePerson>
): Map<string, Parents> {
  const index = new Map<string, Parents>()
  for (const r of relationships) {
    if (!isChildLink(r)) continue
    const parent = persons.get(r.person_a)
    if (!parent || !persons.has(r.person_b)) continue
    const entry = index.get(r.person_b) ?? {}
    const adopted = r.type === 'adopted_child'
    const father = adopted ? 'adoptFather' : 'bioFather'
    const mother = adopted ? 'adoptMother' : 'bioMother'
    // 'other' or unknown gender fills the free slot, father first.
    const slot =
      parent.gender === 'male'
        ? father
        : parent.gender === 'female'
          ? mother
          : entry[father]
            ? mother
            : father
    if (!entry[slot]) entry[slot] = parent.id
    index.set(r.person_b, entry)
  }
  return index
}

/**
 * The highest recorded ancestor of a person, climbing the father's line
 * first, then the mother's. Stops at a circular record.
 */
export function topAncestor(
  id: string,
  parents: ReadonlyMap<string, Parents>
): string {
  const seen = new Set<string>()
  let current = id
  while (!seen.has(current)) {
    seen.add(current)
    const p = parents.get(current)
    const next =
      p?.bioFather ?? p?.adoptFather ?? p?.bioMother ?? p?.adoptMother
    if (!next || seen.has(next)) break
    current = next
  }
  return current
}

/**
 * The person each side's tree starts from, seen from `meId`: the top
 * ancestor of the birth father (Nội), birth mother (Ngoại), adoptive father,
 * adoptive mother and spouse (in-laws). Null when that person is not recorded.
 */
export function familySideRoots(
  meId: string,
  persons: SidePerson[],
  relationships: SideRelationship[]
): Record<FamilySide, string | null> {
  const map = new Map(persons.map((p) => [p.id, p]))
  const parents = parentIndex(relationships, map)
  const mine = parents.get(meId) ?? {}
  const marriage = relationships.find(
    (r) => r.type === 'marriage' && (r.person_a === meId || r.person_b === meId)
  )
  const spouse = marriage
    ? marriage.person_a === meId
      ? marriage.person_b
      : marriage.person_a
    : undefined
  const top = (id?: string) =>
    id && map.has(id) ? topAncestor(id, parents) : null
  return {
    paternal: top(mine.bioFather),
    maternal: top(mine.bioMother),
    adoptivePaternal: top(mine.adoptFather),
    adoptiveMaternal: top(mine.adoptMother),
    inLaws: top(spouse)
  }
}

/** Everyone drawn under `rootId`: descendants (birth and adopted) and their spouses. */
export function branchMembers(
  rootId: string,
  relationships: SideRelationship[]
): Set<string> {
  const children = new Map<string, string[]>()
  const spouses = new Map<string, string[]>()
  const push = (m: Map<string, string[]>, k: string, v: string) =>
    m.set(k, [...(m.get(k) ?? []), v])
  for (const r of relationships) {
    if (isChildLink(r)) push(children, r.person_a, r.person_b)
    else if (r.type === 'marriage') {
      push(spouses, r.person_a, r.person_b)
      push(spouses, r.person_b, r.person_a)
    }
  }
  const members = new Set<string>()
  const stack = [rootId]
  while (stack.length) {
    const id = stack.pop()!
    if (members.has(id)) continue
    members.add(id)
    for (const s of spouses.get(id) ?? []) members.add(s)
    stack.push(...(children.get(id) ?? []))
  }
  return members
}
