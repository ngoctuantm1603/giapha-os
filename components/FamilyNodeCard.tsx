'use client'

import Image from 'next/image'
import { memo } from 'react'

import { useAvatarUrl } from '@/context/AvatarUrlContext'
import { useMemberListView } from '@/context/useMemberListView'
import { Person } from '@/types'
import type { SiblingBadge } from '@/utils/siblingRank'
import { getAvatarBg } from '@/utils/styleHelpers'

import DefaultAvatar from './DefaultAvatar'
import SiblingTag from './SiblingTag'

interface FamilyNodeCardProps {
  person: Person
  role?: string // e.g., "Con dâu", "Con rể", "Vợ"
  /** Married into the line: drawn smaller and lighter. */
  isSpouse?: boolean
  badge?: SiblingBadge | null
  note?: string | null
  onClickCard?: () => void
  onClickName?: (e: React.MouseEvent) => void
  isRingVisible?: boolean
  level: number
}

function PersonAvatar({ person, small }: { person: Person; small: boolean }) {
  const avatarUrl = useAvatarUrl()
  return (
    <div className='relative z-10 mb-1.5 sm:mb-2'>
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm text-white shadow-lg ring-2 ring-white transition-transform duration-300 group-hover:scale-105 ${small ? 'opacity-75 sm:size-10' : 'sm:h-12 sm:w-12 md:h-14 md:w-14'} ${getAvatarBg(person.gender)} `}>
        {avatarUrl(person.avatar_url) ? (
          <Image
            unoptimized
            src={avatarUrl(person.avatar_url)!}
            alt=''
            className='h-full w-full object-cover'
            width={64}
            height={64}
          />
        ) : (
          <DefaultAvatar gender={person.gender} size={64} />
        )}
      </div>
    </div>
  )
}

function PersonName({
  person,
  showAvatar,
  isSpouse,
  onClickName
}: {
  person: Person
  showAvatar: boolean
  isSpouse: boolean
  onClickName?: (e: React.MouseEvent) => void
}) {
  const nameText = showAvatar
    ? person.full_name
    : person.full_name.split(' ').map((word, i) => (
        <span key={`${word}-${i}`} className='block'>
          {word}
        </span>
      ))

  if (onClickName) {
    return (
      <button
        type='button'
        className={`cursor-pointer text-center leading-tight ${isSpouse ? 'text-xs font-normal text-stone-600' : 'text-sm font-semibold text-stone-900'} transition-colors group-hover:text-amber-700 hover:underline`}
        title={person.full_name}
        onClick={(e) => {
          e.stopPropagation()
          e.preventDefault()
          onClickName(e)
        }}>
        {nameText}
      </button>
    )
  }

  return (
    <div
      className={`cursor-pointer text-center leading-tight ${isSpouse ? 'text-xs font-normal text-stone-600' : 'text-sm font-semibold text-stone-900'} transition-colors group-hover:text-amber-800`}
      title={person.full_name}>
      {nameText}
    </div>
  )
}

function CornerBadge({ symbol }: { symbol: string }) {
  return (
    <div className='absolute top-[15%] -left-2.5 z-100 flex size-5 items-center justify-center rounded-full bg-white text-sm font-medium text-stone-500 shadow-sm sm:-left-3.5 sm:size-6 sm:text-sm'>
      <span className='leading-none'>{symbol}</span>
    </div>
  )
}

function FamilyNodeCard({
  person,
  onClickCard,
  onClickName,
  note,
  role,
  isSpouse = false,
  badge,
  isRingVisible = false
}: FamilyNodeCardProps) {
  const { showAvatar, setMemberModalId } = useMemberListView()

  const isDeceased = person.is_deceased

  // Deceased is greyed inside the card, so the frame keeps its colour.
  const faded = isDeceased ? 'opacity-80 grayscale-[0.4]' : ''
  const frame = isSpouse
    ? 'border border-dashed border-stone-300 bg-stone-50'
    : badge?.eldest
      ? 'border-[3px] border-amber-600 bg-amber-50'
      : 'border-2 border-emerald-700 bg-surface'
  const width = isSpouse ? 'w-18 sm:w-20 md:w-22' : 'w-20 sm:w-24 md:w-28'

  const content = (
    <div
      className={`group relative flex h-full flex-col items-center rounded-2xl py-2 transition-[translate,box-shadow] duration-300 hover:-translate-y-1 ${isSpouse ? 'justify-center' : 'justify-start'} ${frame} ${badge ? 'pt-3.5' : ''} ${showAvatar ? `px-1 hover:shadow-soft-hover ${width}` : 'px-3'}`}>
      {badge && (
        <div className='absolute top-0 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2'>
          <SiblingTag badge={badge} showAdopted={false} />
        </div>
      )}
      {onClickCard && (
        <button
          type='button'
          aria-label={person.full_name}
          className='absolute inset-0 z-20 rounded-3xl'
          onClick={onClickCard}
        />
      )}
      {isRingVisible && <CornerBadge symbol='💍' />}

      {/* 1. Avatar */}
      {showAvatar && (
        <div className={faded}>
          <PersonAvatar person={person} small={isSpouse} />
        </div>
      )}

      {/* 2. Gender Icon + Name */}
      <div
        className={`relative z-30 flex w-full flex-col items-center justify-center gap-1 px-0.5 sm:px-1 ${faded}`}>
        <PersonName
          person={person}
          showAvatar={showAvatar}
          isSpouse={isSpouse}
          onClickName={onClickName}
        />
        {role && <span className='text-xs text-stone-500 italic'>{role}</span>}
        {note && (
          <span
            className='max-w-full truncate text-xs text-amber-700'
            title={note}>
            {note}
          </span>
        )}
      </div>
    </div>
  )

  if (onClickCard || onClickName) {
    return content
  }

  return (
    <button
      type='button'
      onClick={() => setMemberModalId(person.id)}
      className='block w-fit rounded-3xl'>
      {content}
    </button>
  )
}

export default memo(FamilyNodeCard)
