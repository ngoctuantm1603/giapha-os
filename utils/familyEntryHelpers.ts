import type { EnrichedRelationship } from '@/components/relationship/relationshipTypes'
import type { Person } from '@/types'

export type FamilyKind = 'father' | 'mother' | 'spouse' | 'child' | 'sibling'
export type ParentLink = { person_a: string; person_b: string; type: string }
export type SiblingLabel =
  | 'sibling'
  | 'older_brother'
  | 'older_sister'
  | 'younger_brother'
  | 'younger_sister'
export type NewFamilyPerson = {
  full_name: string
  gender: 'male' | 'female' | 'other'
  birth_year: number | null
  birth_order?: number | null
}
export type ParentSpec = {
  kind: 'father' | 'mother'
  target_id?: string
  new?: NewFamilyPerson
  anchor_type?: 'biological_child' | 'adopted_child'
}
export type SiblingDraft = {
  id: string
  anchor_id: string
  target_id: string | null
  proposed: NewFamilyPerson | null
  relation_label: SiblingLabel
  relationship_type: 'biological_child' | 'adopted_child'
  note: string
}

export function defaultOtherParent(
  person: Pick<Person, 'gender'>,
  spouses: EnrichedRelationship[],
  known: ParentLink[] = [],
  anchorId?: string,
  type = 'biological_child'
): string {
  const existing = [
    ...new Set(
      known
        .filter((r) => r.person_a !== anchorId && r.type === type)
        .map((r) => r.person_a)
    )
  ]
  if (existing.length === 1) return existing[0]
  if (existing.length > 1 || known.some((r) => r.person_a !== anchorId))
    return 'unknown'
  if (type !== 'biological_child') return 'unknown'
  if (
    new Set(
      spouses
        .filter((r) => r.direction === 'spouse')
        .map((r) => r.targetPerson.id)
    ).size > 1
  )
    return ''
  const choices = [
    ...new Set(
      spouses
        .filter(
          (r) =>
            r.direction === 'spouse' &&
            (person.gender === 'other' ||
              r.targetPerson.gender === 'other' ||
              r.targetPerson.gender !== person.gender)
        )
        .map((r) => r.targetPerson.id)
    )
  ]
  return choices.length === 1 ? choices[0] : choices.length > 1 ? '' : 'unknown'
}

export function defaultSharedParents(
  relationships: EnrichedRelationship[]
): string[] {
  const known = relationships.filter(
    (r) => r.direction === 'parent' && r.type === 'biological_child'
  )
  return known.length <= 2
    ? [...new Set(known.map((r) => r.targetPerson.id))]
    : []
}

export function parentKey(links: ParentLink[], childId: string): string {
  return links
    .filter(
      (r) =>
        r.person_b === childId &&
        ['biological_child', 'adopted_child'].includes(r.type)
    )
    .map((r) => r.person_a + ':' + r.type)
    .sort()
    .join(',')
}

export function orderGroups<T extends Pick<Person, 'id' | 'birth_order'>>(
  children: T[],
  links: ParentLink[]
): T[][] {
  const groups = new Map<string, T[]>()
  for (const child of children) {
    const key = parentKey(links, child.id) || 'unlinked:' + child.id
    groups.set(key, [...(groups.get(key) ?? []), child])
  }
  return [...groups.values()]
}

export function validOrder(value: string): boolean {
  return (
    value === '' ||
    (/^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647)
  )
}
