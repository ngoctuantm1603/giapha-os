import { describe, expect, test } from 'bun:test'

import type { SupabaseClient } from '@supabase/supabase-js'

import { fetchPrivateDetails } from '@/utils/privateDetails'
import { fakeSupabase } from '@/utils/testing/fakeSupabase'

describe('fetchPrivateDetails', () => {
  test('returns the stored row', async () => {
    const { client, calls } = fakeSupabase(() => ({
      data: { phone_number: '0901' }
    }))
    expect(await fetchPrivateDetails(client, 'p1')).toEqual({
      phone_number: '0901'
    })
    expect(calls[0].table).toBe('person_details_private')
    expect(calls[0].filters).toEqual([['eq', 'person_id', 'p1']])
  })

  test('does not read columns that would replace the person’s own', async () => {
    let columns = ''
    const query = {
      select: (c: string) => ((columns = c), query),
      eq: () => query,
      maybeSingle: async () => ({ data: null, error: null })
    }
    await fetchPrivateDetails(
      { from: () => query } as unknown as SupabaseClient,
      'p1'
    )
    expect(columns.split(', ').sort()).toEqual([
      'current_residence',
      'occupation',
      'phone_number'
    ])
  })

  test('no row is null, not an error', async () => {
    const { client } = fakeSupabase(() => ({ data: null }))
    expect(await fetchPrivateDetails(client, 'p1')).toBeNull()
  })

  test('a failed read throws instead of looking empty', async () => {
    const { client } = fakeSupabase(() => ({
      data: null,
      error: { message: 'network down' }
    }))
    await expect(fetchPrivateDetails(client, 'p1')).rejects.toMatchObject({
      message: 'network down'
    })
  })
})
