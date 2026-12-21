'use client'

import { useEffect, useState } from 'react'

import type { TranslationKey } from '@/lib/i18n/messages'
import { useI18n } from '@/lib/i18n/useI18n'
import type { Person } from '@/types'
import { defaultSharedParents, validOrder } from '@/utils/familyEntryHelpers'
import { PERSON_PICKER_COLUMNS } from '@/utils/personColumns'
import { searchPersons } from '@/utils/search'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows } from '@/utils/supabase/fetchAll'

import type { PickerPerson } from './AddRelationshipForm'
import type { EnrichedRelationship } from './relationshipTypes'

type Row = {
  id: string
  target: string
  query: string
  name: string
  gender: 'male' | 'female' | 'other'
  year: string
  order: string
  shared: string[]
  other: string
  type: 'biological_child' | 'adopted_child'
}
const field = 'w-full rounded-lg border border-stone-300 bg-white p-2 text-sm'

export default function BulkAddSiblingsSection({
  person,
  relationships,
  onClose,
  onSaved
}: {
  person: Person
  relationships: EnrichedRelationship[]
  onClose: () => void
  onSaved: (warning?: string) => void
}) {
  const { t } = useI18n()
  const [supabase] = useState(createClient)
  const parents = relationships.filter((r) => r.direction === 'parent')
  const fresh = (): Row => ({
    id: crypto.randomUUID(),
    target: '',
    query: '',
    name: '',
    gender: 'male',
    year: '',
    order: '',
    shared: defaultSharedParents(relationships),
    other: '',
    type: 'biological_child'
  })
  const [rows, setRows] = useState<Row[]>(() => [fresh(), fresh()])
  const [people, setPeople] = useState<PickerPerson[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    fetchAllRows<PickerPerson>((from, to) =>
      supabase
        .from('persons')
        .select(PERSON_PICKER_COLUMNS)
        .neq('id', person.id)
        .order('full_name')
        .order('id')
        .range(from, to)
    )
      .then((r) => {
        if (active) {
          setPeople(r.data)
          setLoadError(Boolean(r.error))
          setLoading(false)
        }
      })
      .catch(() => {
        if (active) {
          setLoadError(true)
          setLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [supabase, person.id])
  const patch = (id: string, update: Partial<Row>) =>
    setRows((old) => old.map((r) => (r.id === id ? { ...r, ...update } : r)))
  const label = (r: Row) =>
    people.find((p) => p.id === r.target)?.full_name ?? r.name
  const save = async () => {
    if (busy || loadError || loading) return
    const active = rows.filter((r) => r.target || r.name.trim())
    if (!active.length) return
    setBusy(true)
    setError('')
    const failed: Row[] = []
    const messages: string[] = []
    let count = 0
    let drafts = 0
    for (const r of active) {
      try {
        if (
          !validOrder(r.order) ||
          (r.year &&
            (!/^\d{1,4}$/.test(r.year) ||
              Number(r.year) < 1 ||
              Number(r.year) > new Date().getFullYear()))
        )
          throw new Error('relationshipInvalidBirthYear')
        const payload = r.target
          ? null
          : {
              full_name: r.name.trim(),
              gender: r.gender,
              birth_year: r.year ? Number(r.year) : null,
              birth_order: r.order ? Number(r.order) : null
            }
        if (!r.shared.length) {
          if (parents.length) throw new Error('vipInvalidParents')
          const result = await supabase
            .from('vippro_sibling_drafts')
            .insert({
              anchor_id: person.id,
              target_id: r.target || null,
              proposed: payload,
              relationship_type: r.type,
              relation_label: 'sibling',
              note: ''
            })
          if (result.error) throw new Error(result.error.message)
          drafts++
        } else {
          const result = await supabase.rpc('vippro21_add_bulk_sibling', {
            p_anchor: person.id,
            p_target: r.target || null,
            p_new: payload,
            p_shared: r.shared,
            p_other: r.shared.length === 1 ? r.other || null : null,
            p_type: r.type
          })
          if (result.error) throw new Error(result.error.message)
        }
        count++
      } catch (e) {
        const key = e instanceof Error ? e.message : String(e)
        failed.push(r)
        messages.push(
          label(r) +
            ': ' +
            (key.startsWith('vip') ||
            key.startsWith('relationship') ||
            key === 'invalidProfile'
              ? t(key as TranslationKey)
              : key)
        )
      }
    }
    setBusy(false)
    if (!failed.length) {
      onClose()
      onSaved(drafts ? t('vip2DraftSaved') : t('vip2Saved'))
      return
    }
    setRows(failed)
    setError(
      [
        t('bulkAddPartial', { success: count, total: active.length }),
        ...messages,
        t('bulkAddFailedRowsKept')
      ].join('\n')
    )
    if (count) onSaved()
  }
  return (
    <section
      className='space-y-3 rounded-xl border border-sky-200 bg-sky-50/50 p-4 print:hidden'
      aria-label={t('vip21BulkSiblings')}>
      <h4 className='font-semibold'>
        {t('vip21BulkSiblings')} · {person.full_name}
      </h4>
      <p className='text-sm text-stone-600'>
        {parents.length ? t('vip21BulkSiblingHint') : t('vip2DraftHint')}
      </p>
      {loading && <p role='status'>{t('loadingFamilyInfo')}</p>}
      {loadError && <p role='alert'>{t('vipLoadError')}</p>}
      {error && (
        <p role='alert' className='text-sm whitespace-pre-line text-red-700'>
          {error}
        </p>
      )}
      <fieldset disabled={busy || loading || loadError} className='space-y-3'>
        {rows.map((r, index) => (
          <div
            key={r.id}
            className='space-y-2 rounded-xl border border-stone-200 bg-white p-3'>
            <div className='flex justify-between text-sm font-medium'>
              <span>{index + 1}</span>
              <button
                type='button'
                className='text-red-700'
                onClick={() =>
                  setRows((old) =>
                    old.length === 1
                      ? [fresh()]
                      : old.filter((x) => x.id !== r.id)
                  )
                }>
                {t('remove')}
              </button>
            </div>
            <label className='block text-sm'>
              {t('vipFullName')}
              <input
                className={field}
                value={r.target ? label(r) : r.name}
                disabled={Boolean(r.target)}
                maxLength={200}
                onChange={(e) => patch(r.id, { name: e.target.value })}
              />
            </label>
            <details open={r.target ? true : undefined}>
              <summary className='cursor-pointer text-sm text-sky-700'>
                {t('vipExisting')}
              </summary>
              <input
                className={field}
                value={r.query}
                placeholder={t('searchRelativePlaceholder')}
                onChange={(e) => patch(r.id, { query: e.target.value })}
              />
              {r.target ? (
                <button
                  type='button'
                  className='btn'
                  onClick={() => patch(r.id, { target: '', query: '' })}>
                  {t('vipNew')}
                </button>
              ) : (
                r.query.trim() && (
                  <div className='max-h-40 overflow-auto'>
                    {searchPersons(people, r.query)
                      .slice(0, 12)
                      .map((p) => (
                        <button
                          type='button'
                          className='block w-full border-b p-2 text-left text-sm'
                          key={p.id}
                          onClick={() =>
                            patch(r.id, {
                              target: p.id,
                              name: '',
                              order: '',
                              year: ''
                            })
                          }>
                          {p.full_name} · {p.birth_year ?? '—'}
                        </button>
                      ))}
                  </div>
                )
              )}
            </details>
            {!r.target && (
              <div className='grid grid-cols-2 gap-2'>
                <label className='text-sm'>
                  {t('gender')}
                  <select
                    className={field}
                    value={r.gender}
                    onChange={(e) =>
                      patch(r.id, { gender: e.target.value as Row['gender'] })
                    }>
                    <option value='male'>{t('male')}</option>
                    <option value='female'>{t('female')}</option>
                    <option value='other'>{t('otherGender')}</option>
                  </select>
                </label>
                <label className='text-sm'>
                  {t('birthYear')}
                  <input
                    type='number'
                    className={field}
                    value={r.year}
                    onChange={(e) => patch(r.id, { year: e.target.value })}
                  />
                </label>
                <label className='text-sm'>
                  {t('birthOrder')}
                  <input
                    type='number'
                    min={1}
                    className={field}
                    value={r.order}
                    onChange={(e) => patch(r.id, { order: e.target.value })}
                  />
                </label>
              </div>
            )}
            <label className='block text-sm'>
              {t('vip2ChildType')}
              <select
                className={field}
                value={r.type}
                onChange={(e) =>
                  patch(r.id, { type: e.target.value as Row['type'] })
                }>
                <option value='biological_child'>{t('biologicalChild')}</option>
                <option value='adopted_child'>{t('adoptedChild')}</option>
              </select>
            </label>
            {parents.length > 0 && (
              <fieldset className='space-y-1 rounded-lg border p-2'>
                <legend className='text-sm'>{t('vip2SharedParents')}</legend>
                {parents.map((p) => (
                  <label key={p.id} className='flex gap-2 text-sm'>
                    <input
                      type='checkbox'
                      checked={r.shared.includes(p.targetPerson.id)}
                      onChange={(e) =>
                        patch(r.id, {
                          shared: e.target.checked
                            ? [...r.shared, p.targetPerson.id].slice(0, 2)
                            : r.shared.filter((x) => x !== p.targetPerson.id),
                          other: ''
                        })
                      }
                    />
                    {p.targetPerson.full_name}
                  </label>
                ))}
                {r.shared.length === 1 && (
                  <label className='block text-sm'>
                    {t('vip2OtherParent')}
                    <select
                      className={field}
                      value={r.other}
                      onChange={(e) => patch(r.id, { other: e.target.value })}>
                      <option value=''>{t('unknownOtherParent')}</option>
                      {people
                        .filter(
                          (p) =>
                            p.id !== r.target &&
                            !parents.some((x) => x.targetPerson.id === p.id)
                        )
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name} · {p.birth_year ?? '—'}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </fieldset>
            )}
          </div>
        ))}
        <button
          type='button'
          className='btn w-full'
          onClick={() => setRows((old) => [...old, fresh()])}>
          + {t('addRow')}
        </button>
        <div className='flex gap-2'>
          <button
            type='button'
            className='btn-primary flex-1'
            disabled={busy || rows.every((r) => !r.target && !r.name.trim())}
            onClick={save}>
            {busy
              ? t('saving')
              : parents.length
                ? t('saveAll')
                : t('vip2SaveDraft')}
          </button>
          <button type='button' className='btn' onClick={onClose}>
            {t('cancel')}
          </button>
        </div>
      </fieldset>
    </section>
  )
}
