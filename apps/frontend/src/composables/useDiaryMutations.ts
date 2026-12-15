import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { type MaybeRefOrGetter, computed, toValue } from 'vue'

import { call } from '../api/call.ts'
import { apiClient } from '../api/client.ts'
import { useNetworkStore } from '../stores/network.ts'
import { useSyncingMutation } from './useSyncingMutation.ts'

// Diaries (docs/spec.md "日記"): the API encrypts and decrypts. The diary password unlocks this
// device for `LIMITS.diaryUnlockDays` days through an HttpOnly cookie, which the page can't read,
// so whether it's unlocked is asked of the API (no DB read there).

const unlockKey = ['diary-unlock'] as const

/** Whether this device has unlocked the diary. Not offline: the API answers it. */
export const useDiaryUnlockQuery = () => {
  const network = useNetworkStore()
  return useQuery({
    queryKey: unlockKey,
    queryFn: () => call(apiClient.api.diaries.unlock.$get()),
    enabled: computed(() => !network.offline),
    meta: { quiet: true },
  })
}

/**
 * The text of the day's stored entry, decrypted by the API from what the device holds. Not kept
 * after the screen closes (`gcTime: 0`).
 */
export const useDiaryTextQuery = (
  date: MaybeRefOrGetter<string>,
  body: MaybeRefOrGetter<string | null>,
  enabled: MaybeRefOrGetter<boolean>,
) =>
  useQuery({
    queryKey: computed(() => ['diary-text', toValue(date), toValue(body)]),
    queryFn: async () =>
      (
        await call(
          apiClient.api.diaries[':date'].decrypt.$post({
            param: { date: toValue(date) },
            json: { body: toValue(body) ?? '' },
          }),
        )
      ).text,
    enabled: computed(() => toValue(enabled) && toValue(body) !== null),
    gcTime: 0,
    staleTime: Infinity,
    meta: { quiet: true },
  })

export const useDiaryMutations = () => {
  const queryClient = useQueryClient()
  const unlocked = () => queryClient.invalidateQueries({ queryKey: unlockKey })
  return {
    /** Sets the password (`currentPassword` once one is set); this device is unlocked after. */
    setPassword: useMutation({
      mutationFn: (json: { password: string; currentPassword: string | null }) =>
        call(apiClient.api.me['diary-password'].$put({ json })),
      onSuccess: () =>
        Promise.all([unlocked(), queryClient.invalidateQueries({ queryKey: ['sync'] })]),
    }),
    /** A forgotten password: `credential` is the ID token of signing in to Google again. */
    resetPassword: useMutation({
      mutationFn: (json: { credential: string; password: string }) =>
        call(apiClient.api.me['diary-password'].reset.$post({ json })),
      onSuccess: unlocked,
    }),
    unlock: useMutation({
      mutationFn: (password: string) =>
        call(apiClient.api.diaries.unlock.$post({ json: { password } })),
      onSuccess: unlocked,
    }),
    save: useSyncingMutation(({ date, text }: { date: string; text: string }) =>
      call(apiClient.api.diaries[':date'].$put({ param: { date }, json: { text } })),
    ),
    remove: useSyncingMutation((date: string) =>
      call(apiClient.api.diaries[':date'].$delete({ param: { date } })),
    ),
  }
}
