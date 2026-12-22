import type { Person, Relationship } from '@/types'

type Link = Pick<Relationship, 'type' | 'person_a' | 'person_b'> & {
  created_at?: string
}
type RankPerson = Pick<
  Person,
  'id' | 'gender' | 'birth_order' | 'birth_year' | 'full_name'
>

const isChildLink = (r: Link) =>
  r.type === 'biological_child' || r.type === 'adopted_child'

/** Parents of each child by link type, and when the child was first entered. */
function indexParents(relationships: Link[]) {
  const bio = new Map<string, string[]>()
  const adopted = new Map<string, string[]>()
  const enteredAt = new Map<string, string>()
  for (const r of relationships) {
    if (!isChildLink(r)) continue
    const map = r.type === 'biological_child' ? bio : adopted
    const list = map.get(r.person_b) ?? []
    if (!list.includes(r.person_a)) map.set(r.person_b, [...list, r.person_a])
    const at = r.created_at ?? ''
    const known = enteredAt.get(r.person_b)
    if (known === undefined || at < known) enteredAt.set(r.person_b, at)
  }
  return { bio, adopted, enteredAt }
}

/**
 * Fills a missing birth order, for display only: within the same parents, the
 * child entered first takes the first free rank. A stored order is never
 * changed. Returns the same array when nothing is missing.
 */
export function withAutoBirthOrder<T extends RankPerson>(
  persons: T[],
  relationships: Link[]
): T[] {
  const { bio, adopted, enteredAt } = indexParents(relationships)
  const groups = new Map<string, T[]>()
  for (const p of persons) {
    const parents = bio.get(p.id) ?? adopted.get(p.id)
    if (!parents) continue
    const key = [...parents].sort().join(',')
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  const filled = new Map<string, number>()
  for (const group of groups.values()) {
    const missing = group.filter((p) => p.birth_order == null)
    if (missing.length === 0) continue
    const taken = new Set(group.map((p) => p.birth_order))
    missing.sort(
      (a, b) =>
        (enteredAt.get(a.id) ?? '').localeCompare(enteredAt.get(b.id) ?? '') ||
        a.id.localeCompare(b.id)
    )
    let next = 1
    for (const p of missing) {
      while (taken.has(next)) next++
      filled.set(p.id, next++)
    }
  }
  if (filled.size === 0) return persons
  return persons.map((p) =>
    filled.has(p.id) ? { ...p, birth_order: filled.get(p.id)! } : p
  )
}

export interface SiblingBadge {
  /** The household's eldest son, or its eldest daughter when it has no son. */
  eldest: boolean
  /** Place among the siblings; null when unknown. */
  rank: number | null
  /** Adopted by the parent the child is drawn under. */
  adopted: boolean
}

export type SiblingBadgeOf = (
  childId: string,
  parentId: string
) => SiblingBadge | null

/**
 * The badge of a child as seen from the parent it is drawn under, so a person
 * with birth and adoptive parents reads correctly in each family. A child
 * linked only to the parent's spouse is ranked in that spouse's household.
 */
export function makeSiblingBadges(
  personsMap: ReadonlyMap<string, RankPerson>,
  relationships: Link[]
): SiblingBadgeOf {
  const { bio, adopted, enteredAt } = indexParents(relationships)
  const children = new Map<string, RankPerson[]>()
  const spouses = new Map<string, string[]>()
  const push = <V>(m: Map<string, V[]>, k: string, v: V) => {
    const list = m.get(k) ?? []
    if (!list.includes(v)) m.set(k, [...list, v])
  }
  for (const r of relationships) {
    if (isChildLink(r)) {
      const child = personsMap.get(r.person_b)
      if (child) push(children, r.person_a, child)
    } else if (r.type === 'marriage') {
      push(spouses, r.person_a, r.person_b)
      push(spouses, r.person_b, r.person_a)
    }
  }

  const eldestOf = new Map<string, string>()
  for (const [parentId, list] of children) {
    const sons = list.filter((c) => c.gender === 'male')
    const daughters = list.filter((c) => c.gender === 'female')
    const pool = sons.length > 0 ? sons : daughters
    // Children of different marriages may carry the same rank: then the
    // birth year decides, then who was entered first.
    const [first] = [...pool].sort(
      (a, b) =>
        (a.birth_order ?? Infinity) - (b.birth_order ?? Infinity) ||
        (a.birth_year ?? Infinity) - (b.birth_year ?? Infinity) ||
        (enteredAt.get(a.id) ?? '').localeCompare(enteredAt.get(b.id) ?? '') ||
        a.id.localeCompare(b.id)
    )
    if (first) eldestOf.set(parentId, first.id)
  }

  return (childId, parentId) => {
    const child = personsMap.get(childId)
    if (!child) return null
    const parent = [parentId, ...(spouses.get(parentId) ?? [])].find(
      (id) =>
        bio.get(childId)?.includes(id) || adopted.get(childId)?.includes(id)
    )
    if (!parent) return null
    return {
      eldest: eldestOf.get(parent) === childId,
      rank: child.birth_order,
      adopted: !bio.get(childId)?.includes(parent)
    }
  }
}

/** Beside a root the partner is a wife or husband; below, an in-law. */
export function spouseRoleKey(gender: Person['gender'], isRoot: boolean) {
  if (gender === 'male') return isRoot ? 'vip23Husband' : 'vip23SonInLaw'
  if (gender === 'female') return isRoot ? 'vip23Wife' : 'vip23DaughterInLaw'
  return 'relationSpouse'
}
