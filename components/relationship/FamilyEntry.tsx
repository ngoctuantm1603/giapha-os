'use client'

import { useEffect, useId, useMemo, useState } from 'react'

import type { TranslationKey } from '@/lib/i18n/messages'
import { useI18n } from '@/lib/i18n/useI18n'
import type { Person } from '@/types'
import {
  defaultOtherParent,
  defaultSharedParents,
  validOrder,
  type FamilyKind,
  type ParentLink,
  type ParentSpec,
  type SiblingDraft,
  type SiblingLabel
} from '@/utils/familyEntryHelpers'
import { PERSON_PICKER_COLUMNS } from '@/utils/personColumns'
import { normalizeSearchText, searchPersons } from '@/utils/search'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows } from '@/utils/supabase/fetchAll'

import type { PickerPerson } from './AddRelationshipForm'
import InlineParentPicker from './InlineParentPicker'
import type { EnrichedRelationship } from './relationshipTypes'

const KINDS = [
  ['father', 'vipFather'],
  ['mother', 'vipMother'],
  ['spouse', 'relationSpouse'],
  ['child', 'vipChild'],
  ['sibling', 'vipSibling']
] as const
type Kind = FamilyKind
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
  'vipDuplicatePerson',
  'vip2DuplicateOrder',
  'relationshipInvalidBirthOrder',
  'vip2StaleOrder'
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
  initialKind?: Kind
  draft?: SiblingDraft
  onCancel: () => void
  onBulk: (kind: 'child' | 'sibling') => void
  onSaved: (warning?: string) => void
}

export default function FamilyEntry({
  person,
  relationships,
  initialKind = 'child',
  draft,
  onCancel,
  onBulk,
  onSaved
}: Props) {
  const { t } = useI18n()
  const [supabase] = useState(createClient)
  const id = useId()
  const [kind, setKind] = useState<Kind>(draft ? 'sibling' : initialKind)
  const [mode, setMode] = useState<'existing' | 'new'>(
    draft?.proposed ? 'new' : 'existing'
  )
  const [people, setPeople] = useState<PickerPerson[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState('')
  const [targetId, setTargetId] = useState<string | null>(
    draft?.target_id ?? null
  )
  const [name, setName] = useState(draft?.proposed?.full_name ?? '')
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(
    draft?.proposed?.gender ??
      (initialKind === 'mother'
        ? 'female'
        : initialKind === 'spouse' && person.gender === 'male'
          ? 'female'
          : 'male')
  )
  const [year, setYear] = useState(
    draft?.proposed?.birth_year?.toString() ?? ''
  )
  const [order, setOrder] = useState(
    draft?.proposed?.birth_order?.toString() ?? ''
  )
  const [parentIds, setParentIds] = useState<string[]>(
    draft || initialKind === 'sibling'
      ? defaultSharedParents(relationships)
      : []
  )
  const [otherChoice, setOtherChoice] = useState<string | null>(null)
  const [knownParents, setKnownParents] = useState<{
    target: string
    links: ParentLink[]
    error: boolean
  } | null>(null)
  const [fatherPending, setFatherPending] = useState(false)
  const [motherPending, setMotherPending] = useState(false)
  const [extraFather, setExtraFather] = useState<ParentSpec | undefined>()
  const [extraMother, setExtraMother] = useState<ParentSpec | undefined>()
  const [siblingLabel, setSiblingLabel] = useState<SiblingLabel>(
    draft?.relation_label ?? 'sibling'
  )

  const [type, setType] = useState<'biological_child' | 'adopted_child'>(
    draft?.relationship_type ?? 'biological_child'
  )
  const [note, setNote] = useState(draft?.note ?? '')
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [marriageConflict, setMarriageConflict] = useState(false)
  const [marriagePolicy, setMarriagePolicy] = useState<'auto' | 'yes' | 'no'>(
    'auto'
  )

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
  useEffect(() => {
    if (kind !== 'child' || mode !== 'existing' || !targetId) return
    let active = true
    supabase
      .from('relationships')
      .select('person_a,person_b,type')
      .eq('person_b', targetId)
      .in('type', ['biological_child', 'adopted_child'])
      .then(({ data, error }) => {
        if (active)
          setKnownParents({
            target: targetId,
            links: (data ?? []) as ParentLink[],
            error: Boolean(error)
          })
      })
    return () => {
      active = false
    }
  }, [kind, mode, targetId, supabase])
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
  const loadedTarget =
    mode === 'existing' && kind === 'child' && targetId !== null
      ? knownParents?.target === targetId
        ? knownParents
        : null
      : null
  const parentsLoading =
    kind === 'child' &&
    mode === 'existing' &&
    Boolean(targetId) &&
    !loadedTarget
  const known = loadedTarget?.links ?? []
  const suggested = defaultOtherParent(
    person,
    parentOptions,
    known,
    person.id,
    type
  )
  const chosen = otherChoice ?? suggested
  const otherSpec = person.gender === 'female' ? extraFather : extraMother
  const effectiveParents =
    kind === 'child'
      ? chosen && chosen !== 'unknown' && chosen !== 'other'
        ? [chosen]
        : chosen === 'other' && otherSpec?.target_id
          ? [otherSpec.target_id]
          : []
      : kind === 'sibling'
        ? parentIds
        : []
  const extras =
    kind === 'sibling'
      ? [extraFather, extraMother].filter((p): p is ParentSpec => Boolean(p))
      : kind === 'child' && chosen === 'other' && otherSpec?.new
        ? [otherSpec]
        : []
  const selectedParentNames = [
    ...effectiveParents.map(
      (pid) =>
        people.find((p) => p.id === pid)?.full_name ??
        parentOptions.find((r) => r.targetPerson.id === pid)?.targetPerson
          .full_name ??
        ''
    ),
    ...extras.map(
      (p) =>
        p.new?.full_name ??
        people.find((x) => x.id === p.target_id)?.full_name ??
        ''
    )
  ].filter(Boolean)
  const baseReady = !loading && !loadError && !processing
  const genderMatches =
    siblingLabel === 'sibling' ||
    (mode === 'existing' ? selected?.gender : gender) ===
      (siblingLabel.endsWith('brother') ? 'male' : 'female')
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
    (!['child', 'sibling'].includes(kind) || validOrder(order)) &&
    (kind !== 'child' ||
      (!parentsLoading &&
        !loadedTarget?.error &&
        Boolean(chosen) &&
        (chosen !== 'other' || Boolean(otherSpec)))) &&
    (kind !== 'sibling' ||
      (!fatherPending &&
        !motherPending &&
        genderMatches &&
        parentIds.length + extras.length > 0))
  const resetWarning = () => {
    setError(null)
    setWarning(null)
    setMarriageConflict(false)
    setMarriagePolicy('auto')
  }
  const chooseKind = (next: Kind) => {
    setKind(next)
    setTargetId(null)
    setQuery('')
    setParentIds(next === 'sibling' ? defaultSharedParents(relationships) : [])
    setOtherChoice(null)
    setExtraFather(undefined)
    setExtraMother(undefined)
    setFatherPending(false)
    setMotherPending(false)
    setOrder('')
    setSiblingLabel('sibling')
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
    setOtherChoice(null)
    setQuery(p.full_name)
    setAllowDuplicate(false)
    resetWarning()
  }
  const save = async (acceptWarning = false, policy = marriagePolicy) => {
    if (!ready) return
    setProcessing(true)
    setError(null)
    setWarning(null)
    setMarriageConflict(false)
    setMarriagePolicy(policy)
    try {
      const { data, error: err } = await supabase.rpc('vippro21_add_relative', {
        p_parent_marriage: policy,
        p_anchor: person.id,
        p_kind: kind,
        p_target: mode === 'existing' ? targetId : null,
        p_new:
          mode === 'new'
            ? {
                full_name: name.trim(),
                gender,
                birth_year: year ? Number(year) : null,
                birth_order:
                  ['child', 'sibling'].includes(kind) && order
                    ? Number(order)
                    : null
              }
            : null,
        p_parent_ids: effectiveParents,
        p_extra_parents: extras,
        p_draft: draft?.id ?? null,
        p_type: type,
        p_note: note.trim(),
        p_allow_duplicate: allowDuplicate,
        p_accept_warning: acceptWarning
      })
      if (err) {
        if (err.message === 'vip21MarriageConflict') {
          setMarriageConflict(true)
          return
        }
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
        data?.marriage_created
          ? t('vip21MarriageSaved')
          : person.generation == null ||
              ((kind === 'father' || kind === 'mother') &&
                person.generation === 1)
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

  const draftReady =
    baseReady &&
    kind === 'sibling' &&
    !fatherPending &&
    !motherPending &&
    Boolean(targetName) &&
    genderMatches &&
    validOrder(order) &&
    (mode === 'existing'
      ? Boolean(selected)
      : validYear && (duplicates.length === 0 || allowDuplicate))
  const saveDraft = async () => {
    if (!draftReady) return
    setProcessing(true)
    setError(null)
    try {
      const payload = {
        anchor_id: person.id,
        target_id: mode === 'existing' ? targetId : null,
        proposed:
          mode === 'new'
            ? {
                full_name: name.trim(),
                gender,
                birth_year: year ? Number(year) : null,
                birth_order: order ? Number(order) : null
              }
            : null,
        relation_label: siblingLabel,
        relationship_type: type,
        note: note.trim()
      }
      // Existing drafts can be resumed by another editor; preserve the old draft
      // until a replacement insert/confirmed family-entry succeeds.
      const { error: err } = draft
        ? await supabase
            .from('vippro_sibling_drafts')
            .update(payload)
            .eq('id', draft.id)
            .select('id')
            .single()
        : await supabase.from('vippro_sibling_drafts').insert(payload)
      if (err) throw err
      onSaved(t('vip2DraftSaved'))
    } catch (e) {
      setError(
        t('vip2DraftError') +
          ': ' +
          (e instanceof Error
            ? e.message
            : String((e as { message?: string }).message ?? e))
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
              disabled={Boolean(draft) && k !== 'sibling'}
              className={`rounded-lg border p-2.5 text-sm font-medium ${kind === k ? 'border-amber-600 bg-amber-50 text-amber-800' : 'border-stone-200 bg-white text-stone-700'}`}>
              {t(label)}
            </button>
          ))}
        </div>
      </fieldset>
      {kind === 'sibling' && (
        <label className='block text-sm'>
          {t('vip2SiblingType')}
          <select
            className={inputClass}
            value={siblingLabel}
            onChange={(e) => {
              const value = e.target.value as SiblingLabel
              setSiblingLabel(value)
              if (value !== 'sibling')
                setGender(value.endsWith('brother') ? 'male' : 'female')
              resetWarning()
            }}>
            <option value='sibling'>{t('vipSibling')}</option>
            <option value='older_brother'>{t('vip2OlderBrother')}</option>
            <option value='older_sister'>{t('vip2OlderSister')}</option>
            <option value='younger_brother'>{t('vip2YoungerBrother')}</option>
            <option value='younger_sister'>{t('vip2YoungerSister')}</option>
          </select>
        </label>
      )}
      {(kind === 'child' || kind === 'sibling') && (
        <button
          type='button'
          className='btn'
          disabled={processing}
          onClick={() => onBulk(kind)}>
          {t(kind === 'sibling' ? 'vip21BulkSiblings' : 'vipBulk')}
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
              setOtherChoice(null)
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
              setOtherChoice(null)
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
                setOtherChoice(null)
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
                aria-label={t('vipGender')}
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
            {['child', 'sibling'].includes(kind) && (
              <label className='block text-sm'>
                {t('birthOrder')}
                <input
                  type='number'
                  min={1}
                  max={2147483647}
                  className={inputClass}
                  value={order}
                  placeholder={t('vip2UnknownOrder')}
                  onChange={(e) => {
                    setOrder(e.target.value)
                    resetWarning()
                  }}
                />
              </label>
            )}
            {kind === 'child' &&
              relationships.some((r) => r.direction === 'child') && (
                <p className='text-sm text-stone-600'>
                  {t('relationChildren')}:{' '}
                  {relationships
                    .filter((r) => r.direction === 'child')
                    .map(
                      (r) =>
                        r.targetPerson.full_name +
                        ' (' +
                        (r.targetPerson.birth_order ?? '—') +
                        ')'
                    )
                    .join(', ')}
                </p>
              )}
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
          {t('vip2ChildType')}
          <select
            disabled={processing}
            className={inputClass}
            value={type}
            onChange={(e) => {
              setType(e.target.value as typeof type)
              setOtherChoice(null)
              resetWarning()
            }}>
            <option value='biological_child'>{t('biologicalChild')}</option>
            <option value='adopted_child'>{t('adoptedChild')}</option>
          </select>
        </label>
      )}
      {kind === 'child' && (
        <fieldset
          disabled={processing || parentsLoading}
          className='space-y-2 rounded-lg border border-stone-200 p-3'>
          <legend className='text-sm font-medium'>
            {t('vipSecondParent')}
          </legend>
          {parentsLoading && <p role='status'>{t('loadingFamilyInfo')}</p>}
          {loadedTarget?.error && <p role='alert'>{t('vipLoadError')}</p>}
          {known.length > 0 && (
            <p className='text-sm text-stone-600'>
              {t('vip2RecordedOther', {
                names: known
                  .map((r) =>
                    r.person_a === person.id
                      ? person.full_name
                      : (people.find((p) => p.id === r.person_a)?.full_name ??
                        '—')
                  )
                  .join(', ')
              })}
            </p>
          )}
          {Array.from(
            new Set([
              ...parentOptions.map((r) => r.targetPerson.id),
              ...known
                .filter((r) => r.person_a !== person.id)
                .map((r) => r.person_a)
            ])
          ).map((pid) => (
            <label key={pid} className='flex gap-2 text-sm'>
              <input
                type='radio'
                name={id + 'parent'}
                checked={chosen === pid}
                onChange={() => {
                  setOtherChoice(pid)
                  resetWarning()
                }}
              />
              {people.find((p) => p.id === pid)?.full_name ??
                parentOptions.find((r) => r.targetPerson.id === pid)
                  ?.targetPerson.full_name}
              {otherChoice === null && suggested === pid && (
                <span className='text-xs text-emerald-700'>
                  ({t('vip2DefaultParent')})
                </span>
              )}
            </label>
          ))}
          <label className='flex gap-2'>
            <input
              type='radio'
              name={id + 'parent'}
              checked={chosen === 'other'}
              onChange={() => {
                setOtherChoice('other')
                resetWarning()
              }}
            />
            {t('vip2OtherParent')}
          </label>
          {chosen === 'other' && (
            <InlineParentPicker
              kind={person.gender === 'female' ? 'father' : 'mother'}
              people={people.filter((p) => p.id !== targetId)}
              value={otherSpec}
              onChange={(p) => {
                if (person.gender === 'female') setExtraFather(p)
                else setExtraMother(p)
                resetWarning()
              }}
            />
          )}
          <label className='flex gap-2'>
            <input
              type='radio'
              name={id + 'parent'}
              checked={chosen === 'unknown'}
              onChange={() => {
                setOtherChoice('unknown')
                resetWarning()
              }}
            />
            {t('vipUnknownParent')}
          </label>
          {!chosen && (
            <p className='text-sm text-amber-700'>{t('vip2ChooseParent')}</p>
          )}
        </fieldset>
      )}
      {kind === 'sibling' && (
        <fieldset
          disabled={processing}
          className='space-y-3 rounded-lg border border-stone-200 p-3'>
          <legend className='text-sm font-medium'>
            {t('vipSharedParents')}
          </legend>
          <p className='text-sm text-stone-600'>{t('vip2SharedParentHelp')}</p>
          {parentOptions.map((r) => (
            <label key={r.id} className='flex gap-2'>
              <input
                type='checkbox'
                checked={parentIds.includes(r.targetPerson.id)}
                onChange={(e) => {
                  setParentIds(
                    e.target.checked
                      ? [...parentIds, r.targetPerson.id].slice(0, 2)
                      : parentIds.filter((x) => x !== r.targetPerson.id)
                  )
                  resetWarning()
                }}
              />
              {r.targetPerson.full_name}{' '}
              {r.type === 'adopted_child' ? '(' + t('adoptedChild') + ')' : ''}
            </label>
          ))}
          {(!parentOptions.some(
            (r) =>
              r.targetPerson.gender === 'male' && r.type === 'biological_child'
          ) ||
            !parentOptions.some(
              (r) =>
                r.targetPerson.gender === 'female' &&
                r.type === 'biological_child'
            )) && (
            <div className='space-y-2'>
              <p className='text-sm font-medium'>{t('vip2AddSharedParents')}</p>
              {!parentOptions.some(
                (r) =>
                  r.targetPerson.gender === 'male' &&
                  r.type === 'biological_child'
              ) && (
                <InlineParentPicker
                  kind='father'
                  showAnchorType
                  onPendingChange={setFatherPending}
                  people={people.filter((p) => p.id !== targetId)}
                  value={extraFather}
                  onChange={(p) => {
                    setExtraFather(p)
                    resetWarning()
                  }}
                />
              )}
              {!parentOptions.some(
                (r) =>
                  r.targetPerson.gender === 'female' &&
                  r.type === 'biological_child'
              ) && (
                <InlineParentPicker
                  kind='mother'
                  showAnchorType
                  onPendingChange={setMotherPending}
                  people={people.filter((p) => p.id !== targetId)}
                  value={extraMother}
                  onChange={(p) => {
                    setExtraMother(p)
                    resetWarning()
                  }}
                />
              )}
            </div>
          )}
          {parentIds.length + extras.length === 0 && (
            <p className='text-sm text-amber-700'>{t('vip2DraftHint')}</p>
          )}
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
      {(((kind === 'father' || kind === 'mother') &&
        type === 'biological_child') ||
        (kind === 'sibling' && extras.length > 0)) && (
        <p className='text-sm text-stone-600'>{t('vip21MarriageHint')}</p>
      )}
      <div className='space-y-1 rounded-lg border border-stone-200 bg-white p-3'>
        <p className='text-sm font-medium'>{t('vipConfirm')}</p>
        <p>
          {t('vipPreview', {
            target: targetName || '—',
            relation: t(title),
            person: person.full_name
          })}
        </p>
        {selectedParentNames.length > 0 && (
          <p>
            {t('vip2ParentPreview', { names: selectedParentNames.join(', ') })}
          </p>
        )}
      </div>
      {error && (
        <p role='alert' className='text-sm text-red-700'>
          {error}
        </p>
      )}
      {marriageConflict && (
        <div
          role='alert'
          className='space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3'>
          <p>{t('vip21MarriageConflict')}</p>
          <div className='flex flex-wrap gap-2'>
            <button
              type='button'
              className='btn'
              disabled={processing}
              onClick={() => save(false, 'yes')}>
              {t('vip21LinkMarriage')}
            </button>
            <button
              type='button'
              className='btn'
              disabled={processing}
              onClick={() => save(false, 'no')}>
              {t('vip21ParentsOnly')}
            </button>
          </div>
        </div>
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
      {kind === 'sibling' && parentIds.length + extras.length === 0 && (
        <button
          type='button'
          className='btn w-full'
          disabled={!draftReady}
          onClick={saveDraft}>
          {t('vip2SaveDraft')}
        </button>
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
