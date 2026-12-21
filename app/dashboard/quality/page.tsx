import Link from 'next/link'
import { redirect } from 'next/navigation'

import { getServerTranslations } from '@/lib/i18n/server'
import type { Person, Relationship } from '@/types'
import { reviewFamily, type QualityIssue } from '@/utils/familyQuality'
import {
  PERSON_LIST_COLUMNS,
  RELATIONSHIP_COLUMNS
} from '@/utils/personColumns'
import { fetchAllRowsOrThrow } from '@/utils/supabase/fetchAll'
import { getProfile, getSupabase } from '@/utils/supabase/queries'

export default async function QualityPage() {
  const [{ t }, profile] = await Promise.all([
    getServerTranslations(),
    getProfile()
  ])
  if (!profile?.is_active || !['admin', 'editor'].includes(profile.role))
    redirect('/dashboard')
  const supabase = await getSupabase()
  const [people, links] = await Promise.all([
    fetchAllRowsOrThrow((from, to) =>
      supabase
        .from('persons')
        .select(PERSON_LIST_COLUMNS)
        .order('id')
        .range(from, to)
    ),
    fetchAllRowsOrThrow((from, to) =>
      supabase
        .from('relationships')
        .select(RELATIONSHIP_COLUMNS)
        .order('id')
        .range(from, to)
    )
  ])
  const issues = reviewFamily(
    people.data as Person[],
    links.data as Relationship[]
  )
  return (
    <main className='mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-8'>
      <h1 className='title'>{t('vip2Quality')}</h1>
      <p className='text-sm text-stone-600'>{t('vip2QualityDesc')}</p>
      {(Object.keys(issues) as QualityIssue[]).map((issue) => (
        <details
          key={issue}
          className='rounded-xl border border-stone-200 bg-white p-4'
          open={
            issues[issue].length > 0 &&
            ['vip2Cycle', 'vip2DuplicateOrder', 'vip2InvalidAge'].includes(
              issue
            )
          }>
          <summary className='cursor-pointer font-medium'>
            {t(issue)} ({issues[issue].length})
          </summary>
          {issues[issue].length === 0 ? (
            <p className='mt-2 text-sm text-stone-500'>{t('vip2NoIssues')}</p>
          ) : (
            <ul className='mt-3 grid gap-2 sm:grid-cols-2'>
              {issues[issue].map((p) => (
                <li key={p.id}>
                  <Link
                    className='block rounded-lg border border-stone-100 p-2 text-sm text-amber-800 hover:bg-amber-50'
                    href={'/dashboard/members/' + p.id}>
                    {p.full_name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
    </main>
  )
}
