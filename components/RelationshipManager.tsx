'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'

import {
  AvatarUrlProvider,
  useInAvatarUrlProvider
} from '@/context/AvatarUrlContext'
import { FamilySkeleton } from '@/context/memberDetail/MemberDetailSkeleton'
import { MemberListContext } from '@/context/memberListViewContext'
import { useMemberListView } from '@/context/useMemberListView'
import { useI18n } from '@/lib/i18n/useI18n'
import { Person } from '@/types'
import { NO_SIGNED_AVATAR_URLS } from '@/utils/avatar'
import type { FamilyKind, SiblingDraft } from '@/utils/familyEntryHelpers'
import { createLatestGuard } from '@/utils/latestOnly'
import {
  fetchRelationshipData,
  signRelationshipAvatars
} from '@/utils/relationshipFetch'
import { deleteRelationship } from '@/utils/relationshipMutations'
import { createClient } from '@/utils/supabase/client'
import { RelationshipNotDeletedError } from '@/utils/writeErrors'

import BulkAddChildrenSection from './relationship/BulkAddChildrenSection'
import BulkAddSiblingsSection from './relationship/BulkAddSiblingsSection'
import ChildOrderEditor from './relationship/ChildOrderEditor'
import FamilyEntry from './relationship/FamilyEntry'
import RelationshipErrorBanner from './relationship/RelationshipErrorBanner'
import RelationshipList from './relationship/RelationshipList'
import {
  EnrichedRelationship,
  RelationshipStats
} from './relationship/relationshipTypes'
import SiblingSection from './relationship/SiblingSection'

interface RelationshipManagerProps {
  person: Person
  isAdmin: boolean
  canEdit?: boolean
  onStatsLoaded?: (stats: RelationshipStats) => void
}

export default function RelationshipManager({
  person,
  isAdmin,
  canEdit = false,
  onStatsLoaded
}: RelationshipManagerProps) {
  const { t } = useI18n()
  const supabase = createClient()
  const memberListContext = useContext(MemberListContext)
  const { setMemberModalId } = useMemberListView()
  const router = useRouter()
  // A page that already signed every avatar (members list, kinship) shares
  // its URLs; alone (member page) the relatives' avatars are signed here.
  const inAvatarProvider = useInAvatarUrlProvider()

  const personId = person.id

  // If inside DashboardProvider → open modal; otherwise → navigate to full page
  const handlePersonClick = (id: string) => {
    if (memberListContext !== undefined) {
      setMemberModalId(id)
    } else {
      router.push(`/dashboard/members/${id}`)
    }
  }

  const [relationships, setRelationships] = useState<EnrichedRelationship[]>([])
  const [signedAvatarUrls, setSignedAvatarUrls] = useState(
    NO_SIGNED_AVATAR_URLS
  )
  const [loading, setLoading] = useState(true)
  // Set when loading failed: show it with a retry instead of an empty list
  const [loadError, setLoadError] = useState<string | null>(null)
  // "Saved, but…" warning from the add forms
  const [saveWarning, setSaveWarning] = useState<string | null>(null)

  // Which admin form is open (mutually exclusive)
  const [isAdding, setIsAdding] = useState(false)
  const [isBulk, setIsBulk] = useState(false)
  const [bulkKind, setBulkKind] = useState<'child' | 'sibling'>('child')
  const openBulk = (kind: 'child' | 'sibling') => {
    setBulkKind(kind)
    setIsBulk(true)
  }
  const [isOrder, setIsOrder] = useState(false)
  const [initialKind, setInitialKind] = useState<FamilyKind>('child')
  const [draft, setDraft] = useState<SiblingDraft | undefined>()
  const [refresh, setRefresh] = useState(0)
  const formRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isAdding || isBulk || isOrder)
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [isAdding, isBulk, isOrder])
  const busy = isAdding || isBulk || isOrder
  const openAdd = (kind: FamilyKind) => {
    setDraft(undefined)
    setInitialKind(kind)
    setIsAdding(true)
  }

  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Only the latest fetch may update the list: when the person changes, a
  // slow response for the previous one is dropped.
  const [fetchGuard] = useState(createLatestGuard)

  // Fetch relationships
  const fetchRelationships = useCallback(async () => {
    const token = fetchGuard.begin()
    try {
      const { relationships, stats } = await fetchRelationshipData(
        supabase,
        personId,
        t
      )
      // Signed before the list shows, so no photo starts on `/api/avatar`.
      const signed = inAvatarProvider
        ? NO_SIGNED_AVATAR_URLS
        : await signRelationshipAvatars(supabase, relationships)
      if (!fetchGuard.isCurrent(token)) return
      setRelationships(relationships)
      setSignedAvatarUrls(signed)
      setLoadError(null)
      onStatsLoaded?.(stats)
    } catch (err) {
      if (!fetchGuard.isCurrent(token)) return
      console.error('Error fetching relationships:', err)
      const message = (err as Error)?.message || String(err)
      setLoadError(t('relationshipsLoadError', { error: message }))
    } finally {
      if (fetchGuard.isCurrent(token)) setLoading(false)
    }
  }, [fetchGuard, inAvatarProvider, personId, supabase, onStatsLoaded, t])

  useEffect(() => {
    const timeoutId = window.setTimeout(fetchRelationships, 0)
    return () => {
      window.clearTimeout(timeoutId)
      // Person changed or unmounted: ignore the fetch still running
      fetchGuard.invalidate()
    }
  }, [fetchGuard, fetchRelationships])

  const handleSaved = (warning?: string) => {
    setSaveWarning(warning ?? null)
    setRefresh((x) => x + 1)
    fetchRelationships()
    router.refresh()
  }

  const handleDelete = async (relId: string) => {
    const rel = relationships.find((r) => r.id === relId)
    if (
      !rel ||
      !confirm(
        t('vipDeleteLink', {
          person: person.full_name,
          relative: rel.targetPerson.full_name
        })
      )
    )
      return
    try {
      await deleteRelationship(supabase, relId)
      fetchRelationships()
      router.refresh()
    } catch (err: unknown) {
      const e = err as Error
      setDeleteError(
        err instanceof RelationshipNotDeletedError
          ? t('relationshipNotDeleted')
          : t('deleteRelationshipError', { error: e.message })
      )
      setTimeout(() => setDeleteError(null), 5000)
    }
  }

  const handleRetry = () => {
    setLoading(true)
    fetchRelationships()
  }

  if (loading)
    return (
      <div role='status'>
        <span className='sr-only'>{t('loadingFamilyInfo')}</span>
        <FamilySkeleton />
      </div>
    )

  if (loadError)
    return (
      <div
        role='alert'
        className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-600'>
        <span>{loadError}</span>
        <button type='button' onClick={handleRetry} className='btn'>
          {t('tryAgain')}
        </button>
      </div>
    )

  const relationshipList = (
    <RelationshipList
      relationships={relationships}
      isAdmin={isAdmin}
      canEdit={canEdit}
      onPersonClick={handlePersonClick}
      onDelete={handleDelete}
      onEditSpouseNote={async (id, note) => {
        const { error } = await supabase
          .from('relationships')
          .update({ note: note.trim() || null })
          .eq('id', id)
          .eq('type', 'marriage')
          .select('id')
          .single()
        if (error) throw new Error(error.message)
        handleSaved(t('vip2Saved'))
      }}
      onAdd={!busy ? openAdd : undefined}
      onBulk={!busy ? () => openBulk('child') : undefined}
      onOrder={!busy ? () => setIsOrder(true) : undefined}
    />
  )

  return (
    <div className='space-y-6'>
      {inAvatarProvider ? (
        relationshipList
      ) : (
        <AvatarUrlProvider signedUrls={signedAvatarUrls}>
          {relationshipList}
        </AvatarUrlProvider>
      )}

      <SiblingSection
        person={person}
        relationships={relationships}
        canEdit={canEdit}
        refresh={refresh}
        onPersonClick={handlePersonClick}
        onAdd={!busy ? () => openAdd('sibling') : undefined}
        onBulk={!busy ? () => openBulk('sibling') : undefined}
        onResume={(d) => {
          setInitialKind('sibling')
          setDraft(d)
          setIsAdding(true)
        }}
      />
      {canEdit &&
        relationships.filter(
          (r) => r.direction === 'parent' && r.type === 'biological_child'
        ).length === 1 && (
          <p
            role='status'
            className='rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800'>
            {t('vipMissingParent')}
          </p>
        )}
      {canEdit && relationships.length === 0 && (
        <p role='status' className='text-sm text-stone-600'>
          {t('vipOrphan')}
        </p>
      )}
      {canEdit && !busy && (
        <button
          type='button'
          onClick={() => openAdd('child')}
          className='btn-primary w-full print:hidden'>
          + {t('vipAddRelative')}
        </button>
      )}
      {canEdit && !busy && saveWarning && (
        <RelationshipErrorBanner
          tone='warning'
          error={saveWarning}
          onDismiss={() => setSaveWarning(null)}
        />
      )}
      {canEdit && !busy && deleteError && (
        <RelationshipErrorBanner
          error={deleteError}
          onDismiss={() => setDeleteError(null)}
        />
      )}
      <div ref={formRef}>
        {canEdit && isOrder && (
          <ChildOrderEditor
            personId={personId}
            childPersons={relationships
              .filter((r) => r.direction === 'child')
              .map((r) => r.targetPerson)}
            onCancel={() => setIsOrder(false)}
            onSaved={() => {
              setIsOrder(false)
              handleSaved(t('vip2Saved'))
            }}
          />
        )}
        {canEdit && isBulk && bulkKind === 'sibling' && (
          <BulkAddSiblingsSection
            person={person}
            relationships={relationships}
            onClose={() => setIsBulk(false)}
            onSaved={handleSaved}
          />
        )}
        {canEdit && isBulk && bulkKind === 'child' && (
          <BulkAddChildrenSection
            person={person}
            spouseOptions={relationships.filter(
              (r) => r.direction === 'spouse'
            )}
            childPersons={relationships
              .filter((r) => r.direction === 'child')
              .map((r) => r.targetPerson)}
            open
            onClose={() => setIsBulk(false)}
            onSaved={handleSaved}
          />
        )}
        {canEdit && isAdding && (
          <FamilyEntry
            key={personId + initialKind + (draft?.id ?? '')}
            initialKind={initialKind}
            draft={draft}
            person={person}
            relationships={relationships}
            onCancel={() => setIsAdding(false)}
            onBulk={(kind) => {
              setIsAdding(false)
              openBulk(kind)
            }}
            onSaved={(warning) => {
              setIsAdding(false)
              handleSaved(warning)
            }}
          />
        )}
      </div>
    </div>
  )
}
