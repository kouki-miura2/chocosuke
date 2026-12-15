import { LIMITS } from 'utils'
import { expect, test } from 'vite-plus/test'

import { createDiaryCipher, hashDiaryPassword, verifyDiaryPassword } from './cipher.ts'

test('an entry decrypts only for its user and day', async () => {
  const cipher = createDiaryCipher('seed', 'signing')
  const body = await cipher.encrypt('u1', '2026-10-05', '今日は晴れ 🌞')

  expect(body).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
  expect(await cipher.decrypt('u1', '2026-10-05', body)).toBe('今日は晴れ 🌞')
  await expect(cipher.decrypt('u2', '2026-10-05', body)).rejects.toThrow()
  await expect(cipher.decrypt('u1', '2026-10-06', body)).rejects.toThrow()
  await expect(
    createDiaryCipher('other', 'signing').decrypt('u1', '2026-10-05', body),
  ).rejects.toThrow()
})

test('refuses to encrypt without a seed', async () => {
  await expect(createDiaryCipher('', 'signing').encrypt('u1', '2026-10-05', 'a')).rejects.toThrow(
    'DIARY_SECRET',
  )
})

test('a password hash verifies only that password', async () => {
  const stored = await hashDiaryPassword('ひみつ')

  expect(stored).not.toContain('ひみつ')
  expect(await verifyDiaryPassword('ひみつ', stored)).toBe(true)
  expect(await verifyDiaryPassword('ひみつ2', stored)).toBe(false)
  expect(await verifyDiaryPassword('ひみつ', 'garbage')).toBe(false)
})

test('an unlock token is its user’s, until the unlock days run out', async () => {
  const cipher = createDiaryCipher('seed', 'signing')
  const token = await cipher.issueUnlock('u1')

  expect(await cipher.isUnlocked(token, 'u1')).toBe(true)
  expect(await cipher.isUnlocked(token, 'u2')).toBe(false)
  expect(await cipher.isUnlocked(undefined, 'u1')).toBe(false)
  expect(await createDiaryCipher('seed', 'other').isUnlocked(token, 'u1')).toBe(false)

  // `verify` checks `exp` against the real clock: issue one as if unlocked the unlock days ago.
  const unlockMs = LIMITS.diaryUnlockDays * 24 * 60 * 60 * 1000
  const old = createDiaryCipher('seed', 'signing', () => Date.now() - unlockMs - 60_000)
  expect(await cipher.isUnlocked(await old.issueUnlock('u1'), 'u1')).toBe(false)
})
