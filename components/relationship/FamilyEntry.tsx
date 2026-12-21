'use client'

import { useEffect, useId, useMemo, useState } from 'react'

import type { TranslationKey } from '@/lib/i18n/messages'
import { useI18n } from '@/lib/i18n/useI18n'
import type { Person } from '@/types'
import { PERSON_PICKER_COLUMNS } from '@/utils/personColumns'
import { normalizeSearchText, searchPersons } from '@/utils/search'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows } from '@/utils/supabase/fetchAll'

import type { PickerPerson } from './AddRelationshipForm'
import type { EnrichedRelationship } from './relationshipTypes'

const KINDS = [
  ['father', 'vipFather'],
  ['mother', 'vipMother'],
  ['spouse', 'relationSpouse'],
  ['child', 'vipChild'],
  ['sibling', 'vipSibling']
] as const
type Kind = (typeof KINDS)[number][0]
const hardErrors = new Set([
  'accessDenied',
  'invalidProfile',
  'relationshipSelfLink',
  'relationshipDuplicateSpouse',
  'relationshipDuplicateParent',
  'relationshipTooManyParents',
  'relationshipCycle',
  'relationshipChildOlderThanParent',
  'relationshipMotherDiedBeforeBirth',
  'relationshipInvalidBirthYear',
  'vipInvalidParents',
  'vipInvalidGender',
  'vipDuplicatePerson'
])
const warnErrors = new Set([
  'vipWarningMarriage',
  'relationshipFatherDiedLongBeforeBirth'
])
const inputClass =
  'w-full rounded-lg border border-stone-300 bg-white p-2.5 text-sm focus:border-amber-500 focus:ring-amber-500'

interface Props {
  person: Person
  relationships: EnrichedRelationship[]
  onCancel: () => void
  onBulk: () => void
  onSaved: (warning?: string) => void
}

export default function FamilyEntry({
  person,
  relationships,
  onCancel,
  onBulk,
  onSaved
}: Props) {
  const { t } = useI18n()
  const [supabase] = useState(createClient)
  const id = useId()
  const [kind, setKind] = useState<Kind>('child')
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [people, setPeople] = useState<PickerPerson[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState('')
  const [targetId, setTargetId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male')
  const [year, setYear] = useState('')
  const [parentIds, setParentIds] = useState<string[]>([])
  const [type, setType] = useState<'biological_child' | 'adopted_child'>(
    'biological_child'
  )
  const [note, setNote] = useState('')
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    fetchAllRows<PickerPerson>((from, to) =>
      supabase
        .from('persons')
        .select(PERSON_PICKER_COLUMNS)
        .neq('id', person.id)
        .order('full_name')
        .order('id')
        .range(from, to)
    )
      .then((result) => {
        if (!live) return
        setPeople(result.data ?? [])
        setLoadError(Boolean(result.error))
        setLoading(false)
      })
      .catch(() => {
        if (live) {
          setLoadError(true)
          setLoading(false)
        }
      })
    return () => {
      live = false
    }
  }, [person.id, supabase])
  const eligible = useMemo(
    () =>
      people.filter((p) =>
        kind === 'father'
          ? p.gender !== 'female'
          : kind === 'mother'
            ? p.gender !== 'male'
            : true
      ),
    [people, kind]
  )
  const matches = useMemo(
    () =>
      query.trim() ? searchPersons(eligible, query) : eligible.slice(0, 10),
    [eligible, query]
  )
  const selected = eligible.find((p) => p.id === targetId)
  const duplicates = useMemo(
    () =>
      mode === 'new' && name.trim()
        ? people.filter(
            (p) =>
              normalizeSearchText(p.full_name) === normalizeSearchText(name) &&
              (!year || p.birth_year === null || p.birth_year === Number(year))
          )
        : [],
    [people, mode, name, year]
  )
  const parentOptions = relationships.filter((r) =>
    kind === 'child'
      ? r.direction === 'spouse'
      : kind === 'sibling'
        ? r.direction === 'parent'
        : false
  )
  const targetName = mode === 'existing' ? selected?.full_name : name.trim()
  const title = KINDS.find(([k]) => k === kind)![1]
  const validYear =
    !year ||
    (/^\d{1,4}$/.test(year) &&
      Number(year) > 0 &&
      Number(year) <= new Date().getFullYear())
  const ready =
    !loading &&
    !loadError &&
    !processing &&
    Boolean(targetName) &&
    (mode === 'existing'
      ? Boolean(selected)
      : validYear && (duplicates.length === 0 || allowDuplicate)) &&
    (kind !== 'sibling' || parentIds.length > 0)
  const resetWarning = () => {
    setError(null)
    setWarning(null)
  }
  const chooseKind = (next: Kind) => {
    setKind(next)
    setTargetId(null)
    setQuery('')
    setParentIds([])
    setAllowDuplicate(false)
    resetWarning()
    if (next === 'father') setGender('male')
    else if (next === 'mother') setGender('female')
    else if (next === 'spouse')
      setGender(person.gender === 'male' ? 'female' : 'male')
  }
  const selectExisting = (p: PickerPerson) => {
    setMode('existing')
    setTargetId(p.id)
    setQuery(p.full_name)
    setAllowDuplicate(false)
    resetWarning()
  }
  const save = async (acceptWarning = false) => {
    if (!ready) return
    setProcessing(true)
    setError(null)
    setWarning(null)
    try {
      const { error: err } = await supabase.rpc('vippro_add_relative', {
        p_anchor: person.id,
        p_kind: kind,
        p_target: mode === 'existing' ? targetId : null,
        p_new:
          mode === 'new'
            ? {
                full_name: name.trim(),
                gender,
                birth_year: year ? Number(year) : null
              }
            : null,
        p_parent_ids: parentIds,
        p_type: type,
        p_note: note.trim(),
        p_allow_duplicate: allowDuplicate,
        p_accept_warning: acceptWarning
      })
      if (err) {
        if (warnErrors.has(err.message)) {
          setWarning(t(err.message as TranslationKey))
          return
        }
        setError(
          hardErrors.has(err.message)
            ? t(err.message as TranslationKey)
            : t('relationshipAddError', { error: err.message })
        )
        return
      }
      onSaved(
        person.generation == null ||
          ((kind === 'father' || kind === 'mother') && person.generation === 1)
          ? t('vipGenerationHint')
          : undefined
      )
    } catch (e) {
      setError(
        t('relationshipAddError', {
          error: e instanceof Error ? e.message : String(e)
        })
      )
    } finally {
      setProcessing(false)
    }
  }

  return (
    <section
      className='space-y-4 rounded-xl border border-stone-200 bg-stone-50/50 p-4 print:hidden'
      aria-label={t('vipAddRelative')}>
      <h4 className='text-base font-semibold'>
        {t('vipAddRelative')} · {person.full_name}
      </h4>
      <fieldset disabled={processing} className='space-y-2'>
        <legend className='text-sm font-medium'>
          {t('vipChooseRelation')}
        </legend>
        <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
          {KINDS.map(([k, label]) => (
            <button
              key={k}
              type='button'
              aria-pressed={kind === k}
              onClick={() => chooseKind(k)}
              className={`rounded-lg border p-2.5 text-sm font-medium ${kind === k ? 'border-amber-600 bg-amber-50 text-amber-800' : 'border-stone-200 bg-white text-stone-700'}`}>
              {t(label)}
            </button>
          ))}
        </div>
      </fieldset>
      {kind === 'child' && (
        <button
          type='button'
          className='btn'
          disabled={processing}
          onClick={onBulk}>
          {t('vipBulk')}
        </button>
      )}
      <fieldset disabled={processing} className='space-y-3'>
        <legend className='text-sm font-medium'>{t('vipChooseProfile')}</legend>
        <label className='flex items-center gap-2'>
          <input
            type='radio'
            name={id + 'mode'}
            checked={mode === 'existing'}
            onChange={() => {
              setMode('existing')
              resetWarning()
            }}
          />
          {t('vipExisting')}
        </label>
        <label className='flex items-center gap-2'>
          <input
            type='radio'
            name={id + 'mode'}
            checked={mode === 'new'}
            onChange={() => {
              setMode('new')
              resetWarning()
            }}
          />
          {t('vipNew')}
        </label>
        {loading && <p role='status'>{t('loadingFamilyInfo')}</p>}
        {loadError && (
          <p role='alert' className='text-red-600'>
            {t('vipLoadError')}
          </p>
        )}
        {mode === 'existing' ? (
          <>
            <label className='block' htmlFor={id + 'query'}>
              {t('searchRelative')}
            </label>
            <input
              id={id + 'query'}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setTargetId(null)
                resetWarning()
              }}
              placeholder={t('searchRelativePlaceholder')}
              className={inputClass}
            />
            {selected ? (
              <p className='text-sm text-amber-800'>
                {t('selectedPerson', { name: selected.full_name })} ·{' '}
                {selected.birth_year ?? '—'}
              </p>
            ) : (
              <div className='max-h-60 overflow-auto rounded-lg border border-stone-200 bg-white'>
                {matches.map((p) => (
                  <button
                    key={p.id}
                    type='button'
                    onClick={() => selectExisting(p)}
                    className='flex w-full justify-between gap-2 border-b border-stone-100 p-3 text-left text-sm last:border-0 hover:bg-amber-50'>
                    <span>{p.full_name}</span>
                    <span className='text-stone-500'>
                      {p.birth_year ?? '—'}
                    </span>
                  </button>
                ))}
                {!loading && matches.length === 0 && (
                  <p className='p-3 text-sm text-stone-500'>
                    {t('vipNoResults')}
                  </p>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <label className='block'>
              {t('vipFullName')}
              <input
                className={inputClass}
                maxLength={200}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setAllowDuplicate(false)
                  resetWarning()
                }}
              />
            </label>
            <label className='block'>
              {t('vipGender')}
              <select
                className={inputClass}
                value={gender}
                disabled={kind === 'father' || kind === 'mother'}
                onChange={(e) => {
                  setGender(e.target.value as typeof gender)
                  resetWarning()
                }}>
                <option value='male'>{t('male')}</option>
                <option value='female'>{t('female')}</option>
                <option value='other'>{t('vipOther')}</option>
              </select>
            </label>
            <label className='block'>
              {t('vipBirthYear')}
              <input
                className={inputClass}
                type='number'
                min='1'
                max={new Date().getFullYear()}
                value={year}
                onChange={(e) => {
                  setYear(e.target.value)
                  setAllowDuplicate(false)
                  resetWarning()
                }}
              />
            </label>
            {year && !validYear && (
              <p role='alert' className='text-red-600'>
                {t('relationshipInvalidBirthYear')}
              </p>
            )}
            {duplicates.length > 0 && (
              <div className='space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3'>
                <p>{t('vipDuplicatePerson')}</p>
                {duplicates.map((p) => (
                  <button
                    key={p.id}
                    type='button'
                    className='block text-left underline'
                    onClick={() => selectExisting(p)}>
                    {p.full_name} · {p.birth_year ?? '—'}
                  </button>
                ))}
                <label className='flex items-start gap-2'>
                  <input
                    type='checkbox'
                    checked={allowDuplicate}
                    onChange={(e) => {
                      setAllowDuplicate(e.target.checked)
                      resetWarning()
                    }}
                  />
                  {t('vipDifferentPerson')}
                </label>
              </div>
            )}
          </>
        )}
      </fieldset>
      {kind !== 'spouse' && (
        <label className='block text-sm'>
          {t('relationshipDetails')}
          <select
            disabled={processing}
            className={inputClass}
            value={type}
            onChange={(e) => {
              setType(e.target.value as typeof type)
              resetWarning()
            }}>
            <option value='biological_child'>{t('biologicalChild')}</option>
            <option value='adopted_child'>{t('adoptedChild')}</option>
          </select>
        </label>
      )}
      {(kind === 'child' || kind === 'sibling') && (
        <fieldset
          disabled={processing}
          className='space-y-2 rounded-lg border border-stone-200 p-3'>
          <legend className='text-sm font-medium'>
            {t(kind === 'child' ? 'vipSecondParent' : 'vipSharedParents')}
          </legend>
          {parentOptions.map((r) => (
            <label key={r.id} className='flex gap-2'>
              <input
                type={kind === 'child' ? 'radio' : 'checkbox'}
                name={id + 'parent'}
                checked={parentIds.includes(r.targetPerson.id)}
                onChange={(e) => {
                  const pid = r.targetPerson.id
                  setParentIds(
                    kind === 'child'
                      ? [pid]
                      : e.target.checked
                        ? [...parentIds, pid].slice(0, 2)
                        : parentIds.filter((x) => x !== pid)
                  )
                  resetWarning()
                }}
              />
              {r.targetPerson.full_name}
            </label>
          ))}
          {kind === 'child' ? (
            <label className='flex gap-2'>
              <input
                type='radio'
                name={id + 'parent'}
                checked={parentIds.length === 0}
                onChange={() => {
                  setParentIds([])
                  resetWarning()
                }}
              />
              {t('vipUnknownParent')}
            </label>
          ) : parentOptions.length === 0 ? (
            <p>{t('vipAddParentFirst')}</p>
          ) : null}
        </fieldset>
      )}
      <label className='block'>
        {t('relationshipNote')}
        <input
          className={inputClass}
          disabled={processing}
          value={note}
          maxLength={1000}
          onChange={(e) => {
            setNote(e.target.value)
            resetWarning()
          }}
        />
      </label>
      <div className='space-y-1 rounded-lg border border-stone-200 bg-white p-3'>
        <p className='text-sm font-medium'>{t('vipConfirm')}</p>
        <p>
          {t('vipPreview', {
            target: targetName || '—',
            relation: t(title),
            person: person.full_name
          })}
        </p>
        {parentIds.length > 0 && (
          <p>
            {t('vipParentsPreview', {
              names: parentOptions
                .filter((r) => parentIds.includes(r.targetPerson.id))
                .map((r) => r.targetPerson.full_name)
                .join(', ')
            })}
          </p>
        )}
      </div>
      {error && (
        <p role='alert' className='text-sm text-red-700'>
          {error}
        </p>
      )}
      {warning && (
        <div
          role='alert'
          className='rounded-lg border border-amber-300 bg-amber-50 p-3'>
          <p>{warning}</p>
          <button
            className='btn mt-2'
            type='button'
            disabled={processing}
            onClick={() => save(true)}>
            {t('continueAction')}
          </button>
        </div>
      )}
      <div className='flex gap-2'>
        <button
          type='button'
          className='btn-primary flex-1 disabled:opacity-50'
          disabled={!ready}
          onClick={() => save()}>
          {processing ? t('saving') : t('save')}
        </button>
        <button
          type='button'
          className='btn'
          disabled={processing}
          onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </section>
  )
}
