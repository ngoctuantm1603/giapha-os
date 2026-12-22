'use client'

import { Minus, Plus } from 'lucide-react'
import { memo, useMemo, useSyncExternalStore } from 'react'

import { useI18n } from '@/lib/i18n/useI18n'
import { Person } from '@/types'
import { EXPORT_IGNORE_PROPS } from '@/utils/exportFilter'
import type { SiblingBadgeOf } from '@/utils/siblingRank'
import type { CollapseStore } from '@/utils/treeCollapseStore'
import { splitDrawnChildren } from '@/utils/treeRoot'

import FamilyNodeCard from './FamilyNodeCard'

interface TreeData {
  person: Person | null
  spouses: { person: Person; coParent?: boolean; note?: string | null }[]
  children: { id: string; parentLabel?: string; parentGroup?: string }[]
}

/** Everything nodes share; a new object re-renders the whole tree. */
export interface TreeRenderContext {
  getTreeData: (personId: string) => TreeData
  collapseStore: CollapseStore
  autoCollapsed: ReadonlySet<string>
  showAvatar: boolean
  hideExpandButtons: boolean
  /** The button is passed so the tree can keep it under the pointer. */
  toggleCollapse: (personId: string, button: HTMLElement) => void
  /** Whole-family view: root name whose branch already shows these descendants. */
  drawnElsewhere?: (personId: string, rootId: string) => string | null
  /** Eldest / nth / adopted, seen from the parent the child is drawn under. */
  siblingBadge?: SiblingBadgeOf
}

/** Beside a root the partner is a wife or husband; below, an in-law. */
function spouseRoleKey(gender: Person['gender'], level: number) {
  if (gender === 'male') return level === 0 ? 'vip23Husband' : 'vip23SonInLaw'
  if (gender === 'female')
    return level === 0 ? 'vip23Wife' : 'vip23DaughterInLaw'
  return 'relationSpouse'
}

/**
 * The +/- button under a tree row. The label names the person so a screen
 * reader can tell the buttons apart; `aria-expanded` carries the state.
 */
export function TreeExpandToggle({
  name,
  isCollapsed,
  onToggle
}: {
  name: string
  isCollapsed: boolean
  onToggle: (button: HTMLElement) => void
}) {
  const { t } = useI18n()
  return (
    <button
      type='button'
      {...EXPORT_IGNORE_PROPS}
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        onToggle(e.currentTarget)
      }}
      className='absolute -bottom-3 left-1/2 z-100 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border border-stone-200/80 bg-white text-stone-500 transition-colors hover:border-amber-300 hover:text-amber-600'
      title={isCollapsed ? t('expand') : t('collapse')}
      aria-label={t('branchOf', { name })}
      aria-expanded={!isCollapsed}>
      {isCollapsed ? (
        <Plus className='h-3.5 w-3.5' />
      ) : (
        <Minus className='h-3.5 w-3.5' />
      )}
    </button>
  )
}

/**
 * One person row and, unless collapsed, its children. Memoized and subscribed
 * to its own branch state, so a toggle re-renders the toggled node only.
 */
const TreeNode = memo(function TreeNode({
  personId,
  parentId,
  parentLabel,
  level,
  ancestors,
  rootId,
  ctx
}: {
  personId: string
  /** The person this node is drawn under; none for a root. */
  parentId?: string
  parentLabel?: string
  level: number
  rootId: string
  /** Ids on the path from the root, to stop at circular relationships. */
  ancestors: ReadonlySet<string>
  ctx: TreeRenderContext
}) {
  const { t } = useI18n()
  const { collapseStore, autoCollapsed } = ctx
  const branch = useSyncExternalStore(
    collapseStore.subscribe,
    () => collapseStore.branchState(personId, autoCollapsed),
    () => collapseStore.branchState(personId, autoCollapsed)
  )
  // Stable while this node re-renders, so its children stay memoized
  const path = useMemo(
    () => new Set(ancestors).add(personId),
    [ancestors, personId]
  )

  if (ancestors.has(personId)) return null // cycle guard
  const data = ctx.getTreeData(personId)
  if (!data.person) return null

  const { shown, elsewhere } = splitDrawnChildren(
    data.children,
    rootId,
    ctx.drawnElsewhere
  )
  const groups = new Map<string, typeof data.children>()
  for (const child of shown) {
    const key = child.parentGroup ?? child.parentLabel ?? ''
    groups.set(key, [...(groups.get(key) ?? []), child])
  }
  const hasChildren = shown.length > 0
  const isCollapsed = branch === 'collapsed'
  const badge = parentId ? ctx.siblingBadge?.(personId, parentId) : null

  return (
    <li>
      <div
        className='node-container inline-flex flex-col items-center'
        data-level={level}>
        {parentLabel && (
          <p className='mb-1 max-w-52 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-sm text-amber-800'>
            {t('childOf', { parents: parentLabel })}
          </p>
        )}
        {/* Main Person & Spouses Row */}
        <div
          className={`relative z-10 flex h-full items-stretch gap-1.5 ${badge && parentLabel ? 'mt-3' : ''}`}>
          <FamilyNodeCard
            person={data.person}
            level={level}
            badge={badge}
            role={badge?.adopted ? t('vip23Adopted') : undefined}
          />

          {/* A ring before every spouse: each is married to the person on
              the left (a "+" before the second read as an add button). */}
          {data.spouses.map((spouseData) => (
            <div
              key={spouseData.person.id}
              className='relative flex'
              title={
                spouseData.coParent
                  ? t('vip21CoParent')
                  : data.person!.full_name + ' · ' + t('relationSpouse')
              }>
              <FamilyNodeCard
                isSpouse
                role={
                  spouseData.coParent
                    ? undefined
                    : t(spouseRoleKey(spouseData.person.gender, level))
                }
                isRingVisible={!spouseData.coParent}
                note={
                  spouseData.coParent ? t('vip2SharedParents') : spouseData.note
                }
                person={spouseData.person}
                level={level}
              />
            </div>
          ))}

          {/* Expand/Collapse Toggle – centered on the row */}
          {!ctx.hideExpandButtons && hasChildren && (
            <TreeExpandToggle
              name={data.person.full_name}
              isCollapsed={isCollapsed}
              onToggle={(button) => ctx.toggleCollapse(personId, button)}
            />
          )}
        </div>
        {elsewhere && (
          <p className='mt-1 max-w-52 text-xs text-stone-500'>
            {t('vip22SeeBranch', { name: elsewhere })}
          </p>
        )}
      </div>

      {/* Children; a branch the user just opened animates in */}
      {hasChildren && !isCollapsed && (
        <ul className={branch === 'opened' ? 'tree-branch-enter' : undefined}>
          {groups.size > 1
            ? Array.from(groups.entries()).map(([key, children]) => (
                <li key={key}>
                  <p className='mx-auto w-fit max-w-52 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-medium text-amber-800'>
                    {children[0].parentLabel
                      ? t('childOf', { parents: children[0].parentLabel })
                      : t('relationChildren')}
                  </p>
                  <ul>
                    {children.map((child) => (
                      <TreeNode
                        key={child.id}
                        personId={child.id}
                        parentId={personId}
                        level={level + 1}
                        ancestors={path}
                        rootId={rootId}
                        ctx={ctx}
                      />
                    ))}
                  </ul>
                </li>
              ))
            : shown.map((child) => (
                <TreeNode
                  key={child.id}
                  personId={child.id}
                  parentId={personId}
                  parentLabel={child.parentLabel}
                  level={level + 1}
                  ancestors={path}
                  rootId={rootId}
                  ctx={ctx}
                />
              ))}
        </ul>
      )}
    </li>
  )
})

const NO_ANCESTORS: ReadonlySet<string> = new Set()

/** Renders the CSS-tree node list. */
export default function FamilyTreeNodeRenderer({
  roots,
  ctx
}: {
  roots: Person[]
  ctx: TreeRenderContext
}) {
  return roots.map((root) => (
    <TreeNode
      key={root.id}
      personId={root.id}
      level={0}
      ancestors={NO_ANCESTORS}
      rootId={root.id}
      ctx={ctx}
    />
  ))
}
