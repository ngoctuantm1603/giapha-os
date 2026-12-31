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
    const key =
      (bio.has(p.id) ? 'bio:' : 'adopted:') + [...parents].sort().join(',')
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
  /** Confirmed or display-inferred rank 1 in this actual parent group. */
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
  const { bio, adopted } = indexParents(relationships)
  const spouses = new Map<string, string[]>()
  const push = (m: Map<string, string[]>, k: string, v: string) => {
    const list = m.get(k) ?? []
    if (!list.includes(v)) m.set(k, [...list, v])
  }
  for (const r of relationships) {
    if (r.type === 'marriage') {
      push(spouses, r.person_a, r.person_b)
      push(spouses, r.person_b, r.person_a)
    }
  }

  // A rank belongs to the actual parent group, not to a father's combined
  // list across marriages. Gender or birth year must never turn rank 2 into 1.
  const firstByGroup = new Map<string, Set<string>>()
  const groupKey = (parents: string[], isAdopted: boolean) =>
    (isAdopted ? 'adopted:' : 'bio:') + [...parents].sort().join(',')
  for (const child of personsMap.values()) {
    if (child.birth_order !== 1) continue
    for (const [parents, isAdopted] of [
      [bio.get(child.id), false],
      [adopted.get(child.id), true]
    ] as const) {
      if (!parents?.length) continue
      const key = groupKey(parents, isAdopted)
      const first = firstByGroup.get(key) ?? new Set<string>()
      first.add(child.id)
      firstByGroup.set(key, first)
    }
  }

  return (childId, parentId) => {
    const child = personsMap.get(childId)
    if (!child) return null
    const biological = bio.get(childId) ?? []
    const adoptive = adopted.get(childId) ?? []
    // Direct parent links take precedence over the spouse's links.
    const parent = [parentId, ...(spouses.get(parentId) ?? [])].find(
      (id) => biological.includes(id) || adoptive.includes(id)
    )
    if (!parent) return null
    const isAdopted = !biological.includes(parent)
    const first = firstByGroup.get(
      groupKey(isAdopted ? adoptive : biological, isAdopted)
    )
    return {
      // If old data contains duplicate rank 1, do not highlight an arbitrary
      // winner. The order editor / data-quality check can resolve it.
      eldest: first?.size === 1 && first.has(childId),
      rank: child.birth_order,
      adopted: isAdopted
    }
  }
}

/** Beside a root the partner is a wife or husband; below, an in-law. */
export function spouseRoleKey(gender: Person['gender'], isRoot: boolean) {
  if (gender === 'male') return isRoot ? 'vip23Husband' : 'vip23SonInLaw'
  if (gender === 'female') return isRoot ? 'vip23Wife' : 'vip23DaughterInLaw'
  return 'relationSpouse'
}
