import type { BulkChildRow } from '@/components/relationship/relationshipTypes'
import type { Person } from '@/types'

import { parentKey, validOrder, type ParentLink } from './familyEntryHelpers'

/** Exactly the same typed parent group as the database birth-order guard. */
export function childrenOfParentGroup<
  T extends Pick<Person, 'id' | 'birth_order'>
>(
  children: T[],
  links: ParentLink[],
  anchorId: string,
  otherId: string | null
): T[] {
  const key = [anchorId, ...(otherId ? [otherId] : [])]
    .map((id) => id + ':biological_child')
    .sort()
    .join(',')
  return children.filter((c) => parentKey(links, c.id) === key)
}

/** Append after the known ranks and count, not into possibly unknown older slots. */
export function suggestedChildOrders(
  rows: BulkChildRow[],
  existing: Pick<Person, 'birth_order'>[]
): BulkChildRow[] {
  const occupied = new Set(
    existing
      .map((c) => c.birth_order)
      .filter((n): n is number => n != null && n > 0)
  )
  let next = Math.max(existing.length, 0, ...occupied) + 1
  // Keep explicit manual values, including cleared fields, unchanged.
  for (const r of rows)
    if (r.birthOrderManual && r.birthOrder && validOrder(r.birthOrder))
      occupied.add(Number(r.birthOrder))
  const assigned = new Map<string, string>()
  // Named rows first; blank rows are placeholders and must not consume saved ranks.
  for (const r of [
    ...rows.filter((r) => r.name.trim()),
    ...rows.filter((r) => !r.name.trim())
  ]) {
    if (r.birthOrderManual) continue
    while (occupied.has(next)) next++
    // Database stores signed integer ranks. An exhausted range stays unknown,
    // rather than assigning an invalid integer.
    assigned.set(r.id, next <= 2147483647 ? String(next) : '')
    occupied.add(next++)
  }
  return rows.map((r) =>
    r.birthOrderManual ? r : { ...r, birthOrder: assigned.get(r.id) ?? '' }
  )
}
