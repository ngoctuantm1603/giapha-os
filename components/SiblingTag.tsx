import { useI18n } from '@/lib/i18n/useI18n'
import type { SiblingBadge } from '@/utils/siblingRank'

/** "Trưởng" in gold, "Con cả" / "Thứ n" in green, plus "Con nuôi". */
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
              ? 'border-amber-700 bg-amber-700 text-white'
              : 'border-emerald-700 bg-emerald-50 text-emerald-900'
          }`}>
          {label}
        </span>
      )}
      {showAdopted && badge.adopted && (
        <span className='rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs leading-tight font-medium text-violet-900'>
          {t('vip23Adopted')}
        </span>
      )}
    </span>
  )
}
