'use client'

import { useMemo, useSyncExternalStore } from 'react'

import type { TranslationKey } from '@/lib/i18n/messages'
import { useI18n } from '@/lib/i18n/useI18n'
import { Person, Relationship } from '@/types'
import { toggleButtonProps } from '@/utils/a11y'
import {
  FAMILY_SIDES,
  familySideRoots,
  ME_STORAGE_KEY,
  type FamilySide
} from '@/utils/familySides'

import PersonSelector from './PersonSelector'

const ME_EVENT = 'giapha-me-change'

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(ME_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(ME_EVENT, onChange)
  }
}

function readMe() {
  try {
    return window.localStorage.getItem(ME_STORAGE_KEY)
  } catch {
    return null
  }
}

function saveMe(id: string | null) {
  try {
    if (id) window.localStorage.setItem(ME_STORAGE_KEY, id)
    else window.localStorage.removeItem(ME_STORAGE_KEY)
  } catch (e) {
    console.warn('Failed to write to localStorage:', e)
  }
  window.dispatchEvent(new Event(ME_EVENT))
}

const SIDE_LABEL: Record<Exclude<FamilySide, 'inLaws'>, TranslationKey> = {
  paternal: 'vip22SidePaternal',
  maternal: 'vip22SideMaternal',
  adoptivePaternal: 'vip22SideAdoptivePaternal',
  adoptiveMaternal: 'vip22SideAdoptiveMaternal'
}

/**
 * "Me" plus one button per family side (birth, adoptive, in-laws). A side
 * button picks the top ancestor of that side; "All" clears the choice.
 */
export default function FamilySideBar({
  persons,
  relationships,
  activeRootId,
  defaultMeId = null,
  onPick
}: {
  persons: Person[]
  relationships: Pick<Relationship, 'type' | 'person_a' | 'person_b'>[]
  activeRootId: string | null
  /** Used until this browser picks someone; listed first in the picker. */
  defaultMeId?: string | null
  onPick: (rootId: string | null) => void
}) {
  const { t } = useI18n()
  const stored = useSyncExternalStore(subscribe, readMe, () => null)
  const meId = stored ?? defaultMeId
  const me = meId ? persons.find((p) => p.id === meId) : undefined
  // The family's own "me" and the current pick come first in the picker.
  const ordered = useMemo(() => {
    const first = [defaultMeId, me?.id].filter(Boolean) as string[]
    if (first.length === 0) return persons
    const top = first
      .filter((id, i) => first.indexOf(id) === i)
      .map((id) => persons.find((p) => p.id === id))
      .filter((p): p is Person => Boolean(p))
    return [...top, ...persons.filter((p) => !first.includes(p.id))]
  }, [persons, defaultMeId, me])

  const roots = useMemo(
    () => (me ? familySideRoots(me.id, persons, relationships) : null),
    [me, persons, relationships]
  )

  const label = (side: FamilySide) =>
    side === 'inLaws'
      ? t(me?.gender === 'female' ? 'vip22SideHusband' : 'vip22SideWife')
      : t(SIDE_LABEL[side])

  const buttonClass = (pressed: boolean) =>
    `rounded-xl px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
      pressed
        ? 'border border-amber-300 bg-amber-100 text-amber-900'
        : 'border border-stone-200/60 bg-white/80 text-stone-600 hover:border-amber-200 hover:text-amber-700'
    }`

  return (
    <div className='flex w-full flex-col gap-2 sm:flex-row sm:items-end'>
      <PersonSelector
        persons={ordered}
        selectedId={me?.id ?? null}
        onSelect={saveMe}
        placeholder={t('vip22ChooseMe')}
        label={t('vip22Me')}
        className='w-full sm:w-60'
      />
      <div
        role='group'
        aria-label={t('vip22Sides')}
        className='flex flex-wrap items-center gap-2'>
        <button
          type='button'
          {...toggleButtonProps(t('vip22SideAll'), !activeRootId)}
          onClick={() => onPick(null)}
          className={buttonClass(!activeRootId)}>
          {t('vip22SideAll')}
        </button>
        {FAMILY_SIDES.map((side) => {
          const rootId = roots?.[side] ?? null
          const pressed = Boolean(rootId) && rootId === activeRootId
          return (
            <button
              key={side}
              type='button'
              disabled={!rootId}
              title={
                rootId
                  ? undefined
                  : t(me ? 'vip22SideMissing' : 'vip22ChooseMe')
              }
              {...toggleButtonProps(label(side), pressed)}
              onClick={() => rootId && onPick(rootId)}
              className={buttonClass(pressed)}>
              {label(side)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
