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
  defaultOtherParent,
  validOrder,
  type ParentSpec
} from '@/utils/familyEntryHelpers'
import { PERSON_PICKER_COLUMNS } from '@/utils/personColumns'
import { createClient } from '@/utils/supabase/client'
import { fetchAllRows } from '@/utils/supabase/fetchAll'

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
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const showError = (message: string) => {
    setError(message)
    setTimeout(() => setError(null), 5000)
  }

  const handleSave = async () => {
    if (
      processing ||
      !selectedSpouseId ||
      (selectedSpouseId === 'other' && !other?.target_id)
    )
      return
    // Filter out rows without a name
    const validChildren = bulkChildren.filter((c) => c.name.trim() !== '')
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
      setBulkChildren(failures.map((f) => f.child))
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
      {childPersons.length > 0 && (
        <p className='text-sm text-stone-600'>
          {t('relationChildren')}:{' '}
          {childPersons
            .map((c) => c.full_name + ' (' + (c.birth_order ?? '—') + ')')
            .join(', ')}
        </p>
      )}
      <BulkAddChildrenForm
        spouseOptions={spouseOptions}
        bulkChildren={bulkChildren}
        onBulkChildrenChange={setBulkChildren}
        selectedSpouseId={selectedSpouseId}
        onSpouseChange={(value) => {
          setSelectedSpouseId(value)
          setOther(undefined)
        }}
        parentReady={selectedSpouseId !== 'other' || Boolean(other?.target_id)}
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
