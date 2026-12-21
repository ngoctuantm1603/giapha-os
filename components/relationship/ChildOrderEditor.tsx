'use client'

import { useEffect, useState } from 'react'

import type { TranslationKey } from '@/lib/i18n/messages'
import { useI18n } from '@/lib/i18n/useI18n'
import type { Person } from '@/types'
import {
  orderGroups,
  validOrder,
  type ParentLink
} from '@/utils/familyEntryHelpers'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows, fetchInChunks } from '@/utils/supabase/fetchAll'

type NamedLink = ParentLink & { parent: { full_name: string } | null }
export default function ChildOrderEditor({
  personId,
  childPersons,
  onCancel,
  onSaved
}: {
  personId: string
  childPersons: Person[]
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const [supabase] = useState(createClient)
  const [links, setLinks] = useState<NamedLink[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      childPersons.map((c) => [c.id, c.birth_order?.toString() ?? ''])
    )
  )
  useEffect(() => {
    let active = true
    fetchInChunks(
      childPersons.map((c) => c.id),
      (chunk) =>
        fetchAllRows<NamedLink>((from, to) =>
          supabase
            .from('relationships')
            .select('person_a,person_b,type,parent:persons!person_a(full_name)')
            .in('type', ['biological_child', 'adopted_child'])
            .in('person_b', chunk)
            .order('id')
            .range(from, to)
            .overrideTypes<NamedLink[], { merge: false }>()
        )
    )
      .then((r) => {
        if (!active) return
        if (r.error) setError(t('vipLoadError'))
        else setLinks(r.data)
        setLoading(false)
      })
      .catch(() => {
        if (active) {
          setError(t('vipLoadError'))
          setLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [childPersons, supabase, t])
  const groups = orderGroups(childPersons, links)
  const duplicate = groups.some((g) => {
    const xs = g
      .map((c) => values[c.id])
      .filter(Boolean)
      .map(Number)
    return xs.length !== new Set(xs).size
  })
  const changed = childPersons.some(
    (c) => values[c.id] !== (c.birth_order?.toString() ?? '')
  )
  async function save() {
    if (busy || duplicate || !changed) return
    setBusy(true)
    setError('')
    try {
      const updates = childPersons
        .filter((c) => values[c.id] !== (c.birth_order?.toString() ?? ''))
        .map((c) => ({
          id: c.id,
          old: c.birth_order,
          order: values[c.id] ? Number(values[c.id]) : null
        }))
      const { error: err } = await supabase.rpc('vippro2_set_child_orders', {
        p_parent: personId,
        p_updates: updates
      })
      if (err) {
        setError(
          [
            'vip2DuplicateOrder',
            'vip2StaleOrder',
            'relationshipInvalidBirthOrder',
            'vipInvalidParents'
          ].includes(err.message)
            ? t(err.message as TranslationKey)
            : err.message
        )
        return
      }
      onSaved()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section
      className='space-y-3 rounded-xl border border-stone-200 p-4 print:hidden'
      aria-label={t('vip2OrderEdit')}>
      <h4 className='font-semibold'>{t('vip2OrderEdit')}</h4>
      <p className='text-sm text-stone-600'>{t('vip2OrderHint')}</p>
      {loading ? (
        <p role='status'>{t('loadingFamilyInfo')}</p>
      ) : (
        groups.map((g) => (
          <div
            className='space-y-2 rounded-lg border border-stone-100 p-3'
            key={g[0].id}>
            <p className='text-sm text-stone-600'>
              {t('vip2Group', {
                names:
                  links
                    .filter((r) => r.person_b === g[0].id)
                    .map((r) => r.parent?.full_name ?? '—')
                    .join(' / ') || '—'
              })}
            </p>
            {g.map((c) => (
              <label
                key={c.id}
                className='flex items-center justify-between gap-3 text-sm'>
                <span>{c.full_name}</span>
                <input
                  aria-label={t('birthOrder') + ' ' + c.full_name}
                  className='w-24 rounded border border-stone-300 p-2'
                  type='number'
                  min={1}
                  max={2147483647}
                  placeholder='—'
                  value={values[c.id] ?? ''}
                  disabled={busy}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, [c.id]: e.target.value }))
                  }
                />
              </label>
            ))}
          </div>
        ))
      )}
      {duplicate && (
        <p role='alert' className='text-sm text-red-700'>
          {t('vip2DuplicateOrder')}
        </p>
      )}
      {error && (
        <p role='alert' className='text-sm text-red-700'>
          {error}
        </p>
      )}
      <div className='flex gap-2'>
        <button
          type='button'
          className='btn-primary flex-1'
          disabled={
            loading ||
            busy ||
            !changed ||
            duplicate ||
            Boolean(error === t('vipLoadError')) ||
            Object.values(values).some((v) => !validOrder(v))
          }
          onClick={save}>
          {busy ? t('saving') : t('save')}
        </button>
        <button
          type='button'
          className='btn'
          disabled={busy}
          onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </section>
  )
}
