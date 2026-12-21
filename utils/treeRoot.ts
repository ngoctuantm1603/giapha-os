import { Person, Relationship } from '@/types'

import { buildAdjacencyLists, getNodeChildren } from './treeHelpers'

type RootPerson = Pick<Person, 'id' | 'generation' | 'is_in_law' | 'birth_year'>

/**
 * With several roots (the whole-family view), a family reached from more
 * than one line (a couple whose two sides are both recorded) is drawn under
 * the first root that reaches it. Maps each drawn person to that root.
 */
export function firstDrawingRoot(
  roots: Pick<Person, 'id'>[],
  personsMap: Map<string, Person>,
  relationships: Relationship[]
): Map<string, string> {
  const adj = buildAdjacencyLists(relationships, personsMap)
  const owner = new Map<string, string>()
  for (const root of roots) {
    const seen = new Set<string>()
    const stack = [root.id]
    while (stack.length) {
      const id = stack.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      const first = owner.get(id)
      if (first && first !== root.id) continue
      owner.set(id, root.id)
      const partners = adj.spousesByPersonId.get(id) ?? []
      for (const c of getNodeChildren(id, adj, partners)) stack.push(c.id)
    }
  }
  return owner
}

/**
 * Children of a node minus those drawn under another root, plus that root's
 * name for the "see branch" note.
 */
export function splitDrawnChildren<T extends { id: string }>(
  children: T[],
  rootId: string,
  drawnElsewhere?: (personId: string, rootId: string) => string | null
): { shown: T[]; elsewhere: string | null } {
  if (!drawnElsewhere) return { shown: children, elsewhere: null }
  let elsewhere: string | null = null
  const shown = children.filter((c) => {
    const name = drawnElsewhere(c.id, rootId)
    if (name) elsewhere ??= name
    return !name
  })
  return { shown, elsewhere }
}

/**
 * For the views: the name of the root whose branch already shows this
 * person's descendants, or null when they belong under `rootId`. Undefined
 * with a single root, where nothing can repeat.
 */
export function makeDrawnElsewhere(
  roots: Pick<Person, 'id'>[],
  personsMap: Map<string, Person>,
  relationships: Relationship[]
): ((personId: string, rootId: string) => string | null) | undefined {
  if (roots.length < 2) return undefined
  const owner = firstDrawingRoot(roots, personsMap, relationships)
  return (personId, rootId) => {
    const first = owner.get(personId)
    return first && first !== rootId
      ? (personsMap.get(first)?.full_name ?? null)
      : null
  }
}
type RootRelationship = Pick<Relationship, 'type' | 'person_b'>

// Earliest birth year first; people without a birth year go last (stable).
function earliest<T extends RootPerson>(people: T[]): T | undefined {
  let best: T | undefined
  for (const p of people) {
    if (!best || (p.birth_year ?? Infinity) < (best.birth_year ?? Infinity)) {
      best = p
    }
  }
  return best
}

/**
 * Picks the person the tree opens on when no root is chosen: among people
 * who are nobody's child, prefer generation 1 (not married in), then any
 * blood-line person, then anyone; earliest birth year breaks ties.
 */
export function pickDefaultRootId(
  persons: RootPerson[],
  relationships: RootRelationship[]
): string | undefined {
  const childIds = new Set(
    relationships
      .filter(
        (r) => r.type === 'biological_child' || r.type === 'adopted_child'
      )
      .map((r) => r.person_b)
  )
  const roots = persons.filter((p) => !childIds.has(p.id))
  const blood = roots.filter((p) => !p.is_in_law)
  const pick =
    earliest(blood.filter((p) => p.generation === 1)) ??
    earliest(blood) ??
    earliest(roots)
  return pick?.id ?? persons[0]?.id
}

/**
 * The root to show: the chosen one while that person still exists (it may be
 * stale after a merge or delete, from storage or a shared link), otherwise
 * the default; null when neither exists.
 */
export function resolveRootId(
  rootId: string | null | undefined,
  personsMap: ReadonlyMap<string, unknown>,
  defaultRootId: string | null | undefined
): string | null {
  if (rootId && personsMap.has(rootId)) return rootId
  if (defaultRootId && personsMap.has(defaultRootId)) return defaultRootId
  return null
}

export const ROOT_STORAGE_KEY = 'members_rootId_v21'

/**
 * Remembers the root the user picked in the root selector. Only a deliberate
 * pick is saved: a root from a shared `?rootId=` link must not replace it.
 */
export function saveChosenRoot(
  storage: Pick<Storage, 'setItem'> | undefined,
  id: string
) {
  try {
    storage?.setItem(ROOT_STORAGE_KEY, id)
  } catch (e) {
    console.warn('Failed to write to localStorage:', e)
  }
}

/**
 * What to do with the root saved by `saveChosenRoot` when the members page
 * shows the tree: restore it only when neither the URL nor the current state
 * names a root, so a shared `?rootId=` link still wins. Runs on every client
 * navigation, not only on the first render. A saved root that is no longer in
 * the family is forgotten.
 */
export function savedRootAction(
  urlRootId: string | null,
  currentRootId: string | null,
  savedRootId: string | null,
  exists: (id: string) => boolean
): { restore: string } | { forget: true } | null {
  if (urlRootId || currentRootId || !savedRootId) return null
  return exists(savedRootId) ? { restore: savedRootId } : { forget: true }
}

// Cover every reachable person and separate disconnected branches. The automatic
// view derives roots from current data; it never writes a generation or marriage.
export function pickAllRoots(
  persons: Person[],
  relationships: Relationship[]
): Person[] {
  const map = new Map(persons.map((p) => [p.id, p]))
  const adj = buildAdjacencyLists(relationships, map)
  const childIds = new Set(
    relationships
      .filter(
        (r) => r.type === 'biological_child' || r.type === 'adopted_child'
      )
      .map((r) => r.person_b)
  )
  // A parentless person married to someone of the line (a daughter- or
  // son-in-law) is drawn beside that spouse, never as an ancestor of their own.
  const joinsLine = (id: string) =>
    (adj.spousesByPersonId.get(id) ?? []).some((s) => childIds.has(s.person.id))
  const ranked = [...persons].sort(
    (a, b) =>
      Number(childIds.has(a.id)) - Number(childIds.has(b.id)) ||
      Number(joinsLine(a.id)) - Number(joinsLine(b.id)) ||
      Number(a.is_in_law) - Number(b.is_in_law) ||
      (a.generation ?? Infinity) - (b.generation ?? Infinity) ||
      (a.birth_year ?? Infinity) - (b.birth_year ?? Infinity) ||
      a.id.localeCompare(b.id)
  )
  const covered = new Set<string>(),
    expanded = new Set<string>()
  const roots: Person[] = []
  const walk = (id: string) => {
    if (expanded.has(id)) return
    expanded.add(id)
    covered.add(id)
    const partners = adj.spousesByPersonId.get(id) ?? []
    partners.forEach((p) => covered.add(p.person.id))
    getNodeChildren(id, adj, partners).forEach((child) => walk(child.id))
  }
  for (const p of ranked) {
    if (
      covered.has(p.id) &&
      !(adj.childrenByPersonId.get(p.id) ?? []).some((c) => !covered.has(c.id))
    )
      continue
    roots.push(p)
    walk(p.id)
  }
  return roots
}
