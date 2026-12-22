import { useI18n } from '@/lib/i18n/useI18n'
import type { SiblingBadge } from '@/utils/siblingRank'

/** "Trưởng", "Con cả" / "Thứ n", plus "Con nuôi". */
export default function SiblingTag({
  badge,
  showAdopted = true
}: {
  badge: SiblingBadge
  showAdopted?: boolean
}) {
  const { t } = useI18n()
  const label = badge.eldest
    ? t('vip23Eldest')
    : badge.rank == null
      ? null
      : badge.rank === 1
        ? t('vip23First')
        : t('vip23Nth', { count: badge.rank })
  return (
    <span className='inline-flex items-center gap-1 whitespace-nowrap'>
      {label && (
        <span
          className={`rounded-full border px-2 py-0.5 text-xs leading-tight font-medium ${
            badge.eldest
              ? 'border-red-900 bg-white font-semibold text-red-900'
              : 'border-stone-300 bg-white text-stone-800'
          }`}>
          {label}
        </span>
      )}
      {showAdopted && badge.adopted && (
        <span className='rounded-full border border-stone-300 bg-white px-2 py-0.5 text-xs leading-tight font-medium text-stone-800'>
          {t('vip23Adopted')}
        </span>
      )}
    </span>
  )
}

/** "Con dâu" / "Con rể" / "Vợ" / "Chồng", in the same shape. */
export function SpouseTag({ label }: { label: string }) {
  return (
    <span className='rounded-full border border-stone-300 bg-white px-2 py-0.5 text-xs leading-tight font-medium whitespace-nowrap text-stone-800'>
      {label}
    </span>
  )
}
