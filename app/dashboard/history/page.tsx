import Link from 'next/link'
import { redirect } from 'next/navigation'

import { getServerTranslations } from '@/lib/i18n/server'
import { getIsAdmin, getSupabase } from '@/utils/supabase/queries'

type Entry = {
  id: number
  occurred_at: string
  actor_id: string | null
  actor_role: string | null
  entity: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  before_data: Record<string, unknown> | null
  after_data: Record<string, unknown> | null
}

export default async function HistoryPage({
  searchParams
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const [{ t, locale }, isAdmin, supabase, params] = await Promise.all([
    getServerTranslations(),
    getIsAdmin(),
    getSupabase(),
    searchParams
  ])
  if (!isAdmin) redirect('/dashboard')
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number(params.page) || 1))
  )
  const pageSize = 50
  const [history, users] = await Promise.all([
    supabase
      .from('vippro_history')
      .select('*', { count: 'exact' })
      .order('id', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1),
    supabase.rpc('get_admin_users')
  ])
  const labels = new Map<string, string>(
    (users.data ?? []).map((u: { id: string; email: string }) => [
      u.id,
      u.email
    ])
  )
  const entries = (history.data ?? []) as Entry[]
  const operationLabels = {
    INSERT: t('vipHistoryInsert'),
    UPDATE: t('vipHistoryUpdate'),
    DELETE: t('vipHistoryDelete')
  }
  return (
    <main className='mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-8'>
      <Link className='btn' href='/dashboard'>
        {t('dashboard')}
      </Link>
      <h1 className='title'>{t('vipHistory')}</h1>
      {history.error ? (
        <p role='alert' className='text-red-600'>
          {t('vipHistoryLoadError')}
        </p>
      ) : entries.length === 0 ? (
        <p>{t('vipHistoryEmpty')}</p>
      ) : (
        entries.map((entry) => (
          <details
            key={entry.id}
            className='rounded-xl border border-stone-200 bg-white p-4'>
            <summary className='cursor-pointer text-sm'>
              <span className='font-medium'>
                {operationLabels[entry.operation]}
              </span>{' '}
              · {entry.entity}
              {' · '}
              {String(
                entry.after_data?.full_name ??
                  entry.before_data?.full_name ??
                  entry.after_data?.title ??
                  entry.before_data?.title ??
                  ''
              )}
              <span className='block text-stone-500'>
                {new Date(entry.occurred_at).toLocaleString(
                  locale === 'vi' ? 'vi-VN' : 'en-US',
                  { timeZone: 'Asia/Ho_Chi_Minh' }
                )}{' '}
                · {t('vipHistoryActor')}:{' '}
                {entry.actor_id
                  ? (labels.get(entry.actor_id) ?? entry.actor_id)
                  : t('vipHistorySystem')}{' '}
                ({entry.actor_role ?? '—'})
              </span>
            </summary>
            <div className='mt-3 grid gap-3 sm:grid-cols-2'>
              <div className='min-w-0'>
                <h2 className='text-base font-semibold'>
                  {t('vipHistoryBefore')}
                </h2>
                <pre className='overflow-auto rounded-lg bg-stone-50 p-3 text-sm break-all whitespace-pre-wrap'>
                  {JSON.stringify(entry.before_data, null, 2)}
                </pre>
              </div>
              <div className='min-w-0'>
                <h2 className='text-base font-semibold'>
                  {t('vipHistoryAfter')}
                </h2>
                <pre className='overflow-auto rounded-lg bg-stone-50 p-3 text-sm break-all whitespace-pre-wrap'>
                  {JSON.stringify(entry.after_data, null, 2)}
                </pre>
              </div>
            </div>
          </details>
        ))
      )}
      <div className='flex gap-2'>
        {page > 1 && (
          <Link
            href={'/dashboard/history?page=' + (page - 1)}
            className='btn'
            aria-label={t('vipHistoryBefore')}>
            {page - 1}
          </Link>
        )}
        <span className='btn'>{page}</span>
        {(history.count ?? 0) > page * pageSize && (
          <Link
            href={'/dashboard/history?page=' + (page + 1)}
            className='btn'
            aria-label={t('vipHistoryAfter')}>
            {page + 1}
          </Link>
        )}
      </div>
    </main>
  )
}
