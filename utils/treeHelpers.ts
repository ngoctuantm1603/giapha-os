import { Person, Relationship } from '@/types'

import { compareBirth } from './compareBirth'

export interface SpouseData {
  person: Person
  note?: string | null
  coParent?: boolean
}

export interface SpouseOrderKey {
  person: { birth_year?: number | null }
  createdAt: string
  relId: string
}

interface SpouseEntry extends SpouseData, SpouseOrderKey {
  person: Person
}

/**
 * Spouses in a stable order that does not depend on random ids: spouse's
 * birth year (unknown last), then when the marriage was added, then its id.
 */
export function compareSpouses(a: SpouseOrderKey, b: SpouseOrderKey): number {
  const ya = a.person.birth_year ?? Infinity
  const yb = b.person.birth_year ?? Infinity
  if (ya !== yb) return ya < yb ? -1 : 1
  const ca = a.createdAt || '\uffff'
  const cb = b.createdAt || '\uffff'
  if (ca !== cb) return ca < cb ? -1 : 1
  return a.relId < b.relId ? -1 : a.relId > b.relId ? 1 : 0
}

export interface AdjacencyLists {
  spousesByPersonId: Map<string, SpouseData[]>
  childrenByPersonId: Map<string, Person[]>
  parentsByChild?: Map<string, string[]>
  /** Birth parents only; the rest of parentsByChild are adoptive. */
  bioParentsByChild?: Map<string, string[]>
}

export interface TreeFilterOptions {
  hideDaughtersInLaw: boolean
  hideSonsInLaw: boolean
  hideDaughters: boolean
  hideSons: boolean
  hideMales: boolean
  hideFemales: boolean
}

/**
 * Xây dựng danh sách kề (adjacency lists) cho vợ/chồng và con cái từ dữ liệu thô.
 * Giúp tối ưu truy vấn từ O(N) xuống O(1).
 */
export function buildAdjacencyLists(
  relationships: Relationship[],
  personsMap: Map<string, Person>
): AdjacencyLists {
  const spouses = new Map<string, SpouseEntry[]>()
  const children = new Map<string, Person[]>()
  const parentsByChild = new Map<string, string[]>()
  const typedParents = new Map<string, string[]>()

  relationships.forEach((r) => {
    if (r.type === 'marriage') {
      if (!spouses.has(r.person_a)) spouses.set(r.person_a, [])
      if (!spouses.has(r.person_b)) spouses.set(r.person_b, [])

      const meta = { note: r.note, createdAt: r.created_at ?? '', relId: r.id }
      const pB = personsMap.get(r.person_b)
      if (pB) spouses.get(r.person_a)?.push({ person: pB, ...meta })

      const pA = personsMap.get(r.person_a)
      if (pA) spouses.get(r.person_b)?.push({ person: pA, ...meta })
    } else if (r.type === 'biological_child' || r.type === 'adopted_child') {
      if (!children.has(r.person_a)) children.set(r.person_a, [])
      const child = personsMap.get(r.person_b)
      if (child) children.get(r.person_a)?.push(child)
      if (child && personsMap.has(r.person_a)) {
        const parents = parentsByChild.get(r.person_b) ?? []
        if (!parents.includes(r.person_a))
          parentsByChild.set(r.person_b, [...parents, r.person_a])
        const key = r.person_b + ':' + r.type
        const typed = typedParents.get(key) ?? []
        if (!typed.includes(r.person_a))
          typedParents.set(key, [...typed, r.person_a])
      }
    }
  })

  // Sắp xếp con cái theo thứ tự sinh hoặc năm sinh
  children.forEach((childArray) => {
    childArray.sort(compareBirth)
  })

  const spousesByPersonId = new Map<string, SpouseData[]>()
  spouses.forEach((list, id) => {
    list.sort(compareSpouses)
    spousesByPersonId.set(
      id,
      list.map(({ person, note }) => ({ person, note }))
    )
  })

  // A co-parent is a display-only card, not a marriage. No inferred DB edge.
  for (const ids of typedParents.values()) {
    if (ids.length !== 2) continue
    for (const [a, b] of [
      [ids[0], ids[1]],
      [ids[1], ids[0]]
    ]) {
      const person = personsMap.get(b)
      const list = spousesByPersonId.get(a) ?? []
      if (person && !list.some((s) => s.person.id === b))
        spousesByPersonId.set(a, [...list, { person, coParent: true }])
    }
  }
  const bioParentsByChild = new Map<string, string[]>()
  for (const [key, ids] of typedParents)
    if (key.endsWith(':biological_child'))
      bioParentsByChild.set(key.slice(0, -':biological_child'.length), ids)
  return {
    spousesByPersonId,
    childrenByPersonId: children,
    parentsByChild,
    bioParentsByChild
  }
}

/**
 * Children shown under a tree node: the person's own children plus the
 * children linked only to one of the given spouses (the spouse is drawn as a
 * card inside the node, so their children would otherwise never be reached).
 * Deduplicated by id; sorted by birth order, then birth year.
 */
export function getNodeChildren(
  personId: string,
  adj: AdjacencyLists,
  spouses: SpouseData[]
): Person[] {
  const own = adj.childrenByPersonId.get(personId) || []
  const seen = new Set(own.map((c) => c.id))
  const extra: Person[] = []
  spouses.forEach((s) => {
    if (s.coParent) return // do not pull unrelated children of an unmarried co-parent
    ;(adj.childrenByPersonId.get(s.person.id) || []).forEach((c) => {
      if (seen.has(c.id) || c.id === personId) return
      seen.add(c.id)
      extra.push(c)
    })
  })
  if (extra.length === 0) return own
  return [...own, ...extra].sort(compareBirth)
}

/** The people on the path from a root down to `personId`, `personId` included. */
export function extendPath(
  path: ReadonlySet<string>,
  personId: string
): ReadonlySet<string> {
  return new Set([...path, personId])
}

/**
 * Children that are not already on the path above them. Cyclic data (A child
 * of B and B child of A) would otherwise nest the same people forever.
 */
export function childrenOffPath<T extends Person>(
  children: T[],
  path: ReadonlySet<string>
): T[] {
  if (!children.some((c) => path.has(c.id))) return children
  return children.filter((c) => !path.has(c.id))
}

/** Children per person including the children linked only to a spouse. */
export function buildNodeChildrenMap(
  adj: AdjacencyLists
): Map<string, Person[]> {
  const map = new Map<string, Person[]>()
  const ids = new Set([
    ...adj.childrenByPersonId.keys(),
    ...adj.spousesByPersonId.keys()
  ])
  ids.forEach((id) => {
    const list = getNodeChildren(id, adj, adj.spousesByPersonId.get(id) || [])
    if (list.length > 0) map.set(id, list)
  })
  return map
}

/**
 * Lấy dữ liệu của một node trong cây (vợ chồng, con cái) đã qua bộ lọc.
 */
export function getFilteredTreeData(
  personId: string,
  personsMap: Map<string, Person>,
  adj: AdjacencyLists,
  filters: TreeFilterOptions
) {
  const {
    hideDaughtersInLaw,
    hideSonsInLaw,
    hideDaughters,
    hideSons,
    hideMales,
    hideFemales
  } = filters

  let spousesList = adj.spousesByPersonId.get(personId) || []
  spousesList = spousesList.filter((s) => {
    if (!s.coParent && hideDaughtersInLaw && s.person.gender === 'female')
      return false
    if (!s.coParent && hideSonsInLaw && s.person.gender === 'male') return false
    if (hideMales && s.person.gender === 'male') return false
    if (hideFemales && s.person.gender === 'female') return false
    return true
  })

  let childrenList = getNodeChildren(personId, adj, spousesList)
  childrenList = childrenList.filter((c) => {
    if (hideDaughters && c.gender === 'female') return false
    if (hideSons && c.gender === 'male') return false
    if (hideMales && c.gender === 'male') return false
    if (hideFemales && c.gender === 'female') return false
    return true
  })

  return {
    person: personsMap.get(personId)!,
    spouses: spousesList,
    children: childrenList
  }
}

/** Person IDs whose branches start collapsed for the given auto-collapse level. */
export function computeAutoCollapsed(
  roots: { id: string }[],
  childrenByPersonId: Map<string, { id: string }[]>,
  autoCollapseLevel: number
): Set<string> {
  const collapsed = new Set<string>()
  if (autoCollapseLevel <= 0) return collapsed

  const visited = new Set<string>()
  const walk = (personId: string, level: number) => {
    if (visited.has(personId)) return
    visited.add(personId)

    const children = childrenByPersonId.get(personId) ?? []
    if (level >= autoCollapseLevel && children.length > 0) {
      collapsed.add(personId)
    }
    children.forEach((child) => walk(child.id, level + 1))
  }

  roots.forEach((root) => walk(root.id, 0))
  return collapsed
}

/**
 * Normalizes each tree level's node heights so rows align. The resize/zoom
 * wiring lives in the component; this is the pure DOM pass.
 *
 * Runs in three passes over all levels (reset every node, measure every node,
 * then write every max) so the browser lays out once per call instead of once
 * per level: reading `offsetHeight` right after a style write forces a reflow.
 */
export function equalizeNodeHeights(container: HTMLElement) {
  const nodes = container.querySelectorAll('.node-container')
  const levelMap = new Map<string, HTMLElement[]>()

  nodes.forEach((node) => {
    const level = node.getAttribute('data-level')
    const innerFlex = node.firstElementChild as HTMLElement | null
    if (level == null || !innerFlex) return
    const levelNodes = levelMap.get(level)
    if (levelNodes) levelNodes.push(innerFlex)
    else levelMap.set(level, [innerFlex])
  })

  // Pass 1: reset min-height everywhere to get natural heights
  levelMap.forEach((levelNodes) => {
    levelNodes.forEach((el) => {
      el.style.minHeight = '0px'
    })
  })

  // Pass 2: measure every node (one layout for the whole tree)
  const maxHeights = new Map<string, number>()
  levelMap.forEach((levelNodes, level) => {
    let maxHeight = 0
    levelNodes.forEach((el) => {
      maxHeight = Math.max(maxHeight, el.offsetHeight)
    })
    maxHeights.set(level, maxHeight)
  })

  // Pass 3: apply each level's max height
  levelMap.forEach((levelNodes, level) => {
    const maxHeight = maxHeights.get(level) ?? 0
    if (maxHeight <= 0) return
    levelNodes.forEach((el) => {
      el.style.minHeight = `${maxHeight}px`
    })
  })
}

// Preserve actual parent groups, even when one person has several spouses.
// Label mismatches (including only one known parent) rather than implying all spouses.
export function groupedTreeChildren(
  children: Person[],
  personId: string,
  spouses: SpouseData[],
  adj: AdjacencyLists,
  personsMap: Map<string, Person>
): (Person & { parentLabel?: string; parentGroup: string })[] {
  const visible = new Set([personId, ...spouses.map((s) => s.person.id)])
  const groups = new Map<
    string,
    (Person & { parentLabel?: string; parentGroup: string })[]
  >()
  for (const child of children) {
    // Drawn under one couple, a child with birth and adoptive parents belongs
    // to that couple only: do not name the other family here.
    const all = adj.parentsByChild?.get(child.id) ?? []
    const bio = adj.bioParentsByChild?.get(child.id) ?? []
    const adoptive = all.filter((id) => !bio.includes(id))
    const underBio = bio.some((id) => visible.has(id))
    const underAdoptive = adoptive.some((id) => visible.has(id))
    const relevant =
      underBio === underAdoptive ? all : underBio ? bio : adoptive
    const actual = [...relevant].sort(
      (a, b) =>
        Number(b === personId) - Number(a === personId) || a.localeCompare(b)
    )
    const key = [...actual].sort().join(',')
    const parentLabel =
      actual.length !== visible.size || actual.some((id) => !visible.has(id))
        ? actual
            .map((id) => personsMap.get(id)?.full_name)
            .filter(Boolean)
            .join(' & ')
        : undefined
    groups.set(key, [
      ...(groups.get(key) ?? []),
      { ...child, parentLabel, parentGroup: key }
    ])
  }
  return Array.from(groups.values()).flat()
}
