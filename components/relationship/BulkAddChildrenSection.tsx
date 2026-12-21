'use client'

import { useEffect, useState } from 'react'

import BulkAddChildrenForm from '@/components/relationship/BulkAddChildrenForm'
import {
  BulkChildRow,
  emptyBulkChildRow,
  EnrichedRelationship
} from '@/components/relationship/relationshipTypes'
import type { TranslationKey } from '@/lib/i18n/messages'
import { useI18n } from '@/lib/i18n/useI18n'
import { Person } from '@/types'
import {
  childrenOfParentGroup,
  suggestedChildOrders
} from '@/utils/bulkChildOrder'
import {
  defaultOtherParent,
  validOrder,
  type ParentLink,
  type ParentSpec
} from '@/utils/familyEntryHelpers'
import { PERSON_PICKER_COLUMNS } from '@/utils/personColumns'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows, fetchInChunks } from '@/utils/supabase/fetchAll'

import type { PickerPerson } from './AddRelationshipForm'
import InlineParentPicker from './InlineParentPicker'

interface BulkAddChildrenSectionProps {
  person: Person
  spouseOptions: EnrichedRelationship[]
  childPersons: Person[]
  open: boolean
  onClose: () => void
  onSaved: () => void
}

export default function BulkAddChildrenSection({
  person,
  spouseOptions,
  childPersons,
  open,
  onClose,
  onSaved
}: BulkAddChildrenSectionProps) {
  const { t } = useI18n()
  const [supabase] = useState(createClient)
  const personId = person.id

  const [selectedSpouseId, setSelectedSpouseId] = useState<string>(() =>
    defaultOtherParent(person, spouseOptions)
  )
  const [bulkChildren, setBulkChildren] = useState<BulkChildRow[]>([
    emptyBulkChildRow()
  ])
  const [other, setOther] = useState<ParentSpec | undefined>()
  const [people, setPeople] = useState<PickerPerson[]>([])
  const [peopleError, setPeopleError] = useState(false)
  useEffect(() => {
    if (selectedSpouseId !== 'other') return
    let active = true
    fetchAllRows<PickerPerson>((from, to) =>
      supabase
        .from('persons')
        .select(PERSON_PICKER_COLUMNS)
        .neq('id', personId)
        .order('full_name')
        .order('id')
        .range(from, to)
    )
      .then((r) => {
        if (active) {
          setPeople(r.data)
          setPeopleError(Boolean(r.error))
        }
      })
      .catch(() => {
        if (active) setPeopleError(true)
      })
    return () => {
      active = false
    }
  }, [selectedSpouseId, supabase, personId])
  // Only calculate ranks for the same typed parent set. Other spouse's
  // children (and children with unknown parents) have distinct sequences.
  const childIdsKey = [...new Set(childPersons.map((c) => c.id))]
    .sort()
    .join(',')
  const [groupLinks, setGroupLinks] = useState<{
    key: string
    links: ParentLink[]
    failed: boolean
  } | null>(null)
  useEffect(() => {
    if (!childIdsKey) return
    let active = true
    fetchInChunks(childIdsKey.split(','), (chunk) =>
      fetchAllRows<ParentLink>((from, to) =>
        supabase
          .from('relationships')
          .select('person_a,person_b,type')
          .in('person_b', chunk)
          .in('type', ['biological_child', 'adopted_child'])
          .order('id')
          .range(from, to)
      )
    )
      .then((r) => {
        if (active)
          setGroupLinks({
            key: childIdsKey,
            links: r.data,
            failed: Boolean(r.error)
          })
      })
      .catch(() => {
        if (active) setGroupLinks({ key: childIdsKey, links: [], failed: true })
      })
    return () => {
      active = false
    }
  }, [childIdsKey, supabase])
  const groupReady =
    !childIdsKey || (groupLinks?.key === childIdsKey && !groupLinks.failed)
  const groupError = Boolean(
    childIdsKey && groupLinks?.key === childIdsKey && groupLinks.failed
  )
  const otherId =
    selectedSpouseId === 'other'
      ? (other?.target_id ?? null)
      : selectedSpouseId === 'unknown' || !selectedSpouseId
        ? null
        : selectedSpouseId
  const parentReady = Boolean(
    selectedSpouseId && (selectedSpouseId !== 'other' || other?.target_id)
  )
  const groupChildren =
    groupReady && parentReady
      ? childrenOfParentGroup(
          childPersons,
          groupLinks?.links ?? [],
          personId,
          otherId
        )
      : []
  const displayedChildren =
    groupReady && parentReady
      ? suggestedChildOrders(bulkChildren, groupChildren)
      : bulkChildren.map((r) =>
          r.birthOrderManual ? r : { ...r, birthOrder: '' }
        )
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const showError = (message: string) => {
    setError(message)
    setTimeout(() => setError(null), 5000)
  }

  const handleSave = async () => {
    if (
      processing ||
      !groupReady ||
      !parentReady ||
      !selectedSpouseId ||
      (selectedSpouseId === 'other' && !other?.target_id)
    )
      return
    // Filter out rows without a name
    const validChildren = displayedChildren.filter((c) => c.name.trim() !== '')
    if (validChildren.length === 0) {
      showError(t('childNameRequired'))
      return
    }

    setProcessing(true)
    setError(null)

    try {
      let created = 0
      const failures: { child: BulkChildRow; error: string }[] = []
      for (const child of validChildren) {
        if (!validOrder(child.birthOrder)) {
          failures.push({ child, error: t('relationshipInvalidBirthOrder') })
          continue
        }
        const { error: err } = await supabase.rpc('vippro2_add_relative', {
          p_anchor: personId,
          p_kind: 'child',
          p_target: null,
          p_new: {
            full_name: child.name.trim(),
            gender: child.gender,
            birth_year: child.birthYear || null,
            birth_order: child.birthOrder || null
          },
          p_parent_ids:
            selectedSpouseId === 'other' && other?.target_id
              ? [other.target_id]
              : spouseOptions.some(
                    (r) => r.targetPerson.id === selectedSpouseId
                  )
                ? [selectedSpouseId]
                : [],
          p_type: 'biological_child',
          p_note: '',
          p_allow_duplicate: false,
          p_accept_warning: false
        })
        if (err) {
          const key = err.message
          failures.push({
            child,
            error:
              key.startsWith('relationship') ||
              key.startsWith('vip') ||
              key === 'invalidProfile'
                ? t(key as TranslationKey)
                : key
          })
        } else created++
      }
      if (failures.length === 0) {
        onClose()
        onSaved()
        return
      }
      setBulkChildren(
        failures.map((f) => ({ ...f.child, birthOrderManual: true }))
      )
      setError(
        [
          t('bulkAddPartial', {
            success: created,
            total: validChildren.length
          }),
          ...failures.map((f) => f.child.name + ': ' + f.error),
          t('bulkAddFailedRowsKept')
        ].join('\n')
      )
      if (created > 0) onSaved()
    } catch (err) {
      showError(
        t('bulkAddError', {
          error: err instanceof Error ? err.message : String(err)
        })
      )
    } finally {
      setProcessing(false)
    }
  }

  if (!open) return null

  return (
    <>
      {error && (
        <div
          role='alert'
          className='animate-in fade-in slide-in-from-top-1 mt-2 flex items-start gap-2 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600'>
          <svg
            className='mt-0.5 h-4 w-4 shrink-0'
            fill='none'
            viewBox='0 0 24 24'
            stroke='currentColor'>
            <path
              strokeLinecap='round'
              strokeLinejoin='round'
              strokeWidth={2}
              d='M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
            />
          </svg>
          <span className='whitespace-pre-line'>{error}</span>
        </div>
      )}
      {groupError && (
        <p role='alert' className='text-sm text-red-700'>
          {t('vip211OrderLoadError')}
        </p>
      )}
      {!groupReady && !groupError && (
        <p role='status' className='text-sm text-stone-500'>
          {t('loadingFamilyInfo')}
        </p>
      )}
      {groupChildren.length > 0 && (
        <p className='text-sm text-stone-600'>
          {t('relationChildren')}:{' '}
          {groupChildren
            .map((c) => c.full_name + ' (' + (c.birth_order ?? '—') + ')')
            .join(', ')}
        </p>
      )}
      <BulkAddChildrenForm
        spouseOptions={spouseOptions}
        bulkChildren={displayedChildren}
        onBulkChildrenChange={setBulkChildren}
        selectedSpouseId={selectedSpouseId}
        onSpouseChange={(value) => {
          setSelectedSpouseId(value)
          setOther(undefined)
        }}
        parentReady={parentReady && Boolean(groupReady)}
        otherParent={
          selectedSpouseId === 'other' ? (
            <>
              {peopleError ? (
                <p role='alert'>{t('vipLoadError')}</p>
              ) : (
                <InlineParentPicker
                  kind={person.gender === 'female' ? 'father' : 'mother'}
                  people={people}
                  value={other}
                  onChange={setOther}
                  allowNew={false}
                />
              )}
            </>
          ) : null
        }
        processing={processing}
        onSave={handleSave}
        onCancel={() => {
          onClose()
          setBulkChildren([emptyBulkChildRow()])
          setSelectedSpouseId(defaultOtherParent(person, spouseOptions))
        }}
      />
    </>
  )
}
