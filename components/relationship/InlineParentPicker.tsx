'use client'

import { useState } from 'react'

import { useI18n } from '@/lib/i18n/useI18n'
import type { ParentSpec } from '@/utils/familyEntryHelpers'
import { normalizeSearchText } from '@/utils/search'

import type { PickerPerson } from './AddRelationshipForm'

export default function InlineParentPicker({
  kind,
  people,
  value,
  onChange,
  allowNew = true,
  onPendingChange,
  showAnchorType = false
}: {
  kind: 'father' | 'mother'
  people: PickerPerson[]
  value: ParentSpec | undefined
  onChange: (value: ParentSpec | undefined) => void
  allowNew?: boolean
  onPendingChange?: (pending: boolean) => void
  showAnchorType?: boolean
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<'none' | 'existing' | 'new'>(
    value?.new ? 'new' : value?.target_id ? 'existing' : 'none'
  )
  const [name, setName] = useState(value?.new?.full_name ?? '')
  const [anchorType, setAnchorType] = useState<
    'biological_child' | 'adopted_child'
  >(value?.anchor_type ?? 'biological_child')
  const [year, setYear] = useState(value?.new?.birth_year?.toString() ?? '')
  const gender = kind === 'father' ? 'male' : 'female'
  const candidates = people
    .filter(
      (p) =>
        (p.gender === gender || p.gender === 'other') &&
        normalizeSearchText(p.full_name).includes(normalizeSearchText(query))
    )
    .slice(0, 30)
  const selected = people.find((p) => p.id === value?.target_id)
  const updateNew = (n: string, y: string) => {
    const ok =
      !y ||
      (/^\d{1,4}$/.test(y) &&
        Number(y) > 0 &&
        Number(y) <= new Date().getFullYear())
    onPendingChange?.(!n.trim() || !ok)
    onChange(
      n.trim() && ok
        ? {
            kind,
            anchor_type: anchorType,
            new: {
              full_name: n.trim(),
              gender,
              birth_year: y ? Number(y) : null
            }
          }
        : undefined
    )
  }
  return (
    <div className='space-y-2 rounded-lg border border-stone-200 p-3'>
      <label className='block text-sm font-medium'>
        {t(kind === 'father' ? 'vipFather' : 'vipMother')}
        <select
          className='mt-1 w-full rounded border border-stone-300 bg-white p-2'
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as typeof mode)
            onChange(undefined)
            onPendingChange?.(e.target.value !== 'none')
            setQuery('')
            setName('')
            setYear('')
          }}>
          <option value='none'>{t('vip2NotNow')}</option>
          <option value='existing'>{t('vipExisting')}</option>
          {allowNew && <option value='new'>{t('vipNew')}</option>}
        </select>
      </label>
      {mode === 'existing' && (
        <>
          <input
            aria-label={t('searchRelative')}
            className='w-full rounded border border-stone-300 p-2'
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              onChange(undefined)
              onPendingChange?.(true)
            }}
            placeholder={t('searchRelativePlaceholder')}
          />
          {selected ? (
            <p className='text-sm text-emerald-700'>{selected.full_name}</p>
          ) : (
            <div className='max-h-36 overflow-auto rounded border border-stone-200'>
              {candidates.map((p) => (
                <button
                  type='button'
                  key={p.id}
                  onClick={() => {
                    onChange({ kind, target_id: p.id, anchor_type: anchorType })
                    onPendingChange?.(false)
                  }}
                  className='block w-full border-b border-stone-100 p-2 text-left text-sm hover:bg-amber-50'>
                  {p.full_name} · {p.birth_year ?? '—'}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {showAnchorType && mode !== 'none' && (
        <details className='text-sm'>
          <summary className='cursor-pointer text-stone-600'>
            {t('vip2AnchorParentType')}
          </summary>
          <label className='block text-sm'>
            {t('vip2AnchorParentType')}
            <select
              className='mt-1 w-full rounded border border-stone-300 p-2'
              value={anchorType}
              onChange={(e) => {
                const next = e.target.value as typeof anchorType
                setAnchorType(next)
                if (value) onChange({ ...value, anchor_type: next })
              }}>
              <option value='biological_child'>{t('biologicalChild')}</option>
              <option value='adopted_child'>{t('adoptedChild')}</option>
            </select>
          </label>
        </details>
      )}
      {mode === 'new' && (
        <>
          <label className='block text-sm'>
            {t('vipFullName')}
            <input
              className='mt-1 w-full rounded border border-stone-300 p-2'
              value={name}
              maxLength={200}
              onChange={(e) => {
                setName(e.target.value)
                updateNew(e.target.value, year)
              }}
            />
          </label>
          <label className='block text-sm'>
            {t('vipBirthYear')}
            <input
              className='mt-1 w-full rounded border border-stone-300 p-2'
              type='number'
              min={1}
              max={new Date().getFullYear()}
              value={year}
              onChange={(e) => {
                setYear(e.target.value)
                updateNew(name, e.target.value)
              }}
            />
          </label>
        </>
      )}
    </div>
  )
}
