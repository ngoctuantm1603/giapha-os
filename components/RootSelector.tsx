'use client'

import { useMemberListView } from '@/context/useMemberListView'
import { useI18n } from '@/lib/i18n/useI18n'
import { Person } from '@/types'
import { ROOT_STORAGE_KEY, saveChosenRoot } from '@/utils/treeRoot'

import PersonSelector from './PersonSelector'

export default function RootSelector({
  persons,
  currentRootId
}: {
  persons: Person[]
  currentRootId: string | null
}) {
  const { t } = useI18n()
  const { setRootId } = useMemberListView()

  return (
    <PersonSelector
      persons={persons}
      selectedId={currentRootId}
      onSelect={(id) => {
        setRootId(id)
        if (id) saveChosenRoot(window.localStorage, id)
        else window.localStorage.removeItem(ROOT_STORAGE_KEY)
      }}
      placeholder={t('choosePerson')}
      label={t('vip21Branch')}
      showAllOption
      allOptionLabel={t('vip21AllFamily')}
      className='w-full sm:w-72'
    />
  )
}
