'use client'

import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo } from 'react'

import FamilySideBar from '@/components/FamilySideBar'
import MemberList from '@/components/MemberList'
import RootSelector from '@/components/RootSelector'
import { useMemberListView } from '@/context/useMemberListView'
import { useI18n } from '@/lib/i18n/useI18n'
import { Person, Relationship } from '@/types'
import { withAutoBirthOrder } from '@/utils/siblingRank'
import {
  pickAllRoots,
  ROOT_STORAGE_KEY,
  saveChosenRoot,
  savedRootAction
} from '@/utils/treeRoot'

const FamilyTree = dynamic(() => import('@/components/FamilyTree'))
const MindmapTree = dynamic(() => import('@/components/MindmapTree'))
const BubbleMapTree = dynamic(
  () =>
    import('@/components/BubbleMapTree').catch((err) => {
      console.error('Failed to load BubbleMapTree:', err)
      return {
        default: function BubbleMapFallback() {
          const { t } = useI18n()

          return (
            <div className='absolute inset-0 flex items-center justify-center rounded-2xl border border-stone-200/60 bg-stone-50 p-4 text-center text-stone-500'>
              {t('unsupportedBrowserNoDetails')}
            </div>
          )
        }
      }
    }),
  { ssr: false }
)

interface MembersViewsProps {
  persons: Person[]
  relationships: Relationship[]
  canEdit?: boolean
  /** Family-wide default for "I am" until this browser picks someone. */
  defaultMeId?: string | null
}

export default function MembersViews({
  persons: storedPersons,
  relationships,
  canEdit = false,
  defaultMeId = null
}: MembersViewsProps) {
  const { view: currentView, rootId, setRootId } = useMemberListView()
  const searchParams = useSearchParams()

  // Children entered without a birth order are ranked in entry order
  const persons = useMemo(
    () => withAutoBirthOrder(storedPersons, relationships),
    [storedPersons, relationships]
  )

  // Prepare map and roots for tree views
  const { personsMap, roots } = useMemo(() => {
    const pMap = new Map(persons.map((p) => [p.id, p]))
    const roots =
      rootId && pMap.has(rootId)
        ? [pMap.get(rootId)!]
        : pickAllRoots(persons, relationships)
    return { personsMap: pMap, roots }
  }, [persons, relationships, rootId])
  const activeRootId = rootId && personsMap.has(rootId) ? rootId : null

  // Restore the root picked earlier whenever the URL names none: on the first
  // render and after a client navigation from a `?rootId=` link.
  useEffect(() => {
    try {
      const action = savedRootAction(
        searchParams.get('rootId'),
        rootId,
        localStorage.getItem(ROOT_STORAGE_KEY),
        (id) => personsMap.has(id)
      )
      if (action && 'restore' in action) setRootId(action.restore)
      else if (action) localStorage.removeItem(ROOT_STORAGE_KEY)
    } catch (e) {
      console.warn('Failed to read from localStorage:', e)
    }
  }, [rootId, personsMap, searchParams, setRootId])

  return (
    <>
      <main className='flex flex-1 flex-col overflow-auto bg-stone-50/50'>
        {currentView !== 'list' && persons.length > 0 && (
          <div className='relative z-20 mx-auto flex w-full max-w-7xl flex-col flex-wrap items-center gap-4 px-4 pt-6 pb-2 sm:flex-row sm:justify-between sm:px-6 lg:px-8'>
            <RootSelector persons={persons} currentRootId={activeRootId} />
            <div
              id='tree-toolbar-portal'
              className='flex flex-wrap items-center justify-center gap-2'
            />
            <FamilySideBar
              persons={persons}
              relationships={relationships}
              activeRootId={activeRootId}
              defaultMeId={defaultMeId}
              onPick={(id) => {
                setRootId(id)
                if (id) saveChosenRoot(window.localStorage, id)
                else window.localStorage.removeItem(ROOT_STORAGE_KEY)
              }}
            />
          </div>
        )}

        {currentView === 'list' && (
          <div className='relative z-10 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8'>
            <MemberList
              initialPersons={persons}
              relationships={relationships}
              canEdit={canEdit}
            />
          </div>
        )}

        <div className='relative z-10 w-full flex-1'>
          {currentView === 'tree' && (
            <FamilyTree
              personsMap={personsMap}
              relationships={relationships}
              roots={roots}
              canEdit={canEdit}
            />
          )}
          {currentView === 'mindmap' && (
            <MindmapTree
              personsMap={personsMap}
              relationships={relationships}
              roots={roots}
              canEdit={canEdit}
            />
          )}
          {currentView === 'bubble' && (
            <BubbleMapTree
              personsMap={personsMap}
              relationships={relationships}
              roots={roots}
              canEdit={canEdit}
            />
          )}
        </div>
      </main>
    </>
  )
}
