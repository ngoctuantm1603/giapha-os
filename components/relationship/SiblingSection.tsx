'use client'

import { useEffect, useState } from 'react'

import { useI18n } from '@/lib/i18n/useI18n'
import type { Person } from '@/types'
import { compareBirth } from '@/utils/compareBirth'
import type { SiblingDraft } from '@/utils/familyEntryHelpers'
import { PERSON_LIST_COLUMNS } from '@/utils/personColumns'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows, fetchInChunks } from '@/utils/supabase/fetchAll'

import type { EnrichedRelationship } from './relationshipTypes'

type SiblingRow = {
  person_a: string
  person_b: string
  type: string
  target: Person | null
}
export default function SiblingSection({
  person,
  relationships,
  canEdit,
  refresh,
  onPersonClick,
  onAdd,
  onBulk,
  onResume
}: {
  person: Person
  relationships: EnrichedRelationship[]
  canEdit: boolean
  refresh: number
  onPersonClick: (id: string) => void
  onAdd?: () => void
  onBulk?: () => void
  onResume: (draft: SiblingDraft) => void
}) {
  const { t } = useI18n()
  const [supabase] = useState(createClient)
  const [rows, setRows] = useState<SiblingRow[]>([])
  const [drafts, setDrafts] = useState<
    (SiblingDraft & { target: { full_name: string } | null })[]
  >([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [removing, setRemoving] = useState<string | null>(null)
  const parents = relationships.filter((r) => r.direction === 'parent')
  const parentIds = parents
    .map((r) => r.targetPerson.id)
    .sort()
    .join(',')
  useEffect(() => {
    let active = true
    const ids = parentIds ? parentIds.split(',') : []
    const load = async () => {
      try {
        const [siblings, draftResult] = await Promise.all([
          fetchInChunks(ids, (chunk) =>
            fetchAllRows<SiblingRow>((from, to) =>
              supabase
                .from('relationships')
                .select(
                  'person_a,person_b,type,target:persons!person_b(' +
                    PERSON_LIST_COLUMNS +
                    ')'
                )
                .in('person_a', chunk)
                .in('type', ['biological_child', 'adopted_child'])
                .neq('person_b', person.id)
                .order('id')
                .range(from, to)
                .overrideTypes<SiblingRow[], { merge: false }>()
            )
          ),
          canEdit
            ? supabase
                .from('vippro_sibling_drafts')
                .select('*,target:persons!target_id(full_name)')
                .eq('anchor_id', person.id)
                .order('created_at')
            : Promise.resolve({ data: [], error: null })
        ])
        if (siblings.error || draftResult.error)
          throw siblings.error || draftResult.error
        if (active) {
          setRows(siblings.data)
          setDrafts((draftResult.data ?? []) as typeof drafts)
          setError('')
        }
      } catch {
        if (active) setError(t('vip2DraftError'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [supabase, person.id, parentIds, canEdit, refresh, t])
  const siblings = Array.from(
    new Map(
      rows.filter((r) => r.target).map((r) => [r.person_b, r.target!])
    ).values()
  ).sort(compareBirth)
  const siblingLabel = (s: Person) => {
    let compare = 0
    const sharedBiological = parents.filter(
      (p) =>
        p.type === 'biological_child' &&
        rows.some(
          (r) =>
            r.person_b === s.id &&
            r.person_a === p.targetPerson.id &&
            r.type === 'biological_child'
        )
    )
    if (
      sharedBiological.length === 2 &&
      person.birth_order != null &&
      s.birth_order != null
    )
      compare = s.birth_order - person.birth_order
    else {
      const a = [s.birth_year, s.birth_month, s.birth_day],
        b = [person.birth_year, person.birth_month, person.birth_day]
      for (let i = 0; i < 3; i++) {
        if (a[i] == null || b[i] == null) break
        if (a[i] !== b[i]) {
          compare = a[i]! - b[i]!
          break
        }
      }
    }
    if (!compare || s.gender === 'other') return t('vipSibling')
    return t(
      compare < 0
        ? s.gender === 'male'
          ? 'vip2OlderBrother'
          : 'vip2OlderSister'
        : s.gender === 'male'
          ? 'vip2YoungerBrother'
          : 'vip2YoungerSister'
    )
  }
  async function discard(d: SiblingDraft) {
    if (!confirm(t('vip2DiscardDraft'))) return
    setRemoving(d.id)
    try {
      const { error: err } = await supabase
        .from('vippro_sibling_drafts')
        .delete()
        .eq('id', d.id)
        .select('id')
        .single()
      if (err) throw err
      setDrafts((prev) => prev.filter((x) => x.id !== d.id))
    } catch {
      setError(t('vip2DraftError'))
    } finally {
      setRemoving(null)
    }
  }
  if (!canEdit && !siblings.length && !loading && !error) return null
  return (
    <div className='space-y-3 border-b border-stone-100 pb-4'>
      <h4 className='font-semibold text-stone-700'>{t('vipSibling')}</h4>
      {loading ? (
        <p role='status' className='text-sm text-stone-500'>
          {t('loadingFamilyInfo')}
        </p>
      ) : siblings.length === 0 ? (
        <p className='text-sm text-stone-500 italic'>{t('noFamilyInfo')}</p>
      ) : (
        <ul className='space-y-2'>
          {siblings.map((s) => (
            <li key={s.id}>
              <button
                type='button'
                onClick={() => onPersonClick(s.id)}
                className='w-full rounded-lg p-2 text-left hover:bg-stone-100'>
                <span className='block text-sm font-medium'>{s.full_name}</span>
                <span className='block text-xs text-stone-500'>
                  {siblingLabel(s)} · {t('vip2SharedParents')}:{' '}
                  {parents
                    .filter((p) =>
                      rows.some(
                        (r) =>
                          r.person_b === s.id &&
                          r.person_a === p.targetPerson.id
                      )
                    )
                    .map((p) => p.targetPerson.full_name)
                    .join(', ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            onClick={onAdd}
            disabled={!onAdd}
            className='btn flex-1 print:hidden'>
            + {t('vip2AddSibling')}
          </button>
          <button
            type='button'
            className='btn flex-1 print:hidden'
            onClick={onBulk}
            disabled={!onBulk}>
            {t('vip21BulkSiblings')}
          </button>
        </div>
      )}
      {canEdit && drafts.length > 0 && (
        <div className='space-y-2 rounded-lg bg-amber-50 p-3 print:hidden'>
          <h5 className='text-sm font-medium'>{t('vip2Drafts')}</h5>
          {drafts.map((d) => (
            <div
              key={d.id}
              className='space-y-1 border-b border-amber-100 pb-2'>
              <p className='text-sm'>
                {d.proposed?.full_name ?? d.target?.full_name ?? '—'}
              </p>
              <div className='flex flex-wrap gap-2'>
                <button
                  className='btn'
                  type='button'
                  disabled={!onAdd}
                  onClick={() => onResume(d)}>
                  {t('vip2ContinueDraft')}
                </button>
                <button
                  className='btn text-red-700'
                  type='button'
                  disabled={removing === d.id}
                  onClick={() => discard(d)}>
                  {t('remove')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role='alert' className='text-sm text-red-700'>
          {error}
        </p>
      )}
    </div>
  )
}
