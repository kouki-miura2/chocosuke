import { expect, test, vi } from 'vite-plus/test'

import { createDiaryCipher, hashDiaryPassword } from '../diary/cipher.ts'
import type { Diary, StoreRepository, User } from '../repository/store.repository.ts'
import { createDiaryService } from './diary.service.ts'

const now = Date.parse('2026-10-04T01:00:00Z') // 2026-10-04 10:00 JST
const cipher = createDiaryCipher('seed', 'signing')
const storedPassword = await hashDiaryPassword('ひみつ')

const user = (fields: Partial<User> = {}): User => ({
  id: 'u1',
  googleSub: 'sub',
  agreedTermsVersion: '2026-10-01',
  groupId: null,
  memberName: null,
  joinedAt: null,
  scheduleOrder: [],
  diaryPassword: storedPassword,
  rev: 3,
  purgedRev: 0,
  createdAt: 0,
  deletedAt: null,
  ...fields,
})

const diary: Diary = {
  id: 'd1',
  ownerId: 'u1',
  date: '2026-10-04',
  body: 'b2xk',
  createdAt: 0,
  updatedAt: 0,
  rev: 1,
  deletedAt: null,
}

const setup = (me: User, stored: Diary | null = null, changes = [1]) => {
  const commit = vi.fn<StoreRepository['commit']>(async () => changes)
  const findUser = vi.fn(async () => me)
  const store = { findUser, findDiary: async () => stored, commit } as unknown as StoreRepository
  const service = createDiaryService(store, cipher, { now: () => now, newId: () => 'new-id' })
  return { service, commit, findUser }
}

test('sets the first password without a current one, and unlocks this device', async () => {
  const { service, commit } = setup(user({ diaryPassword: null }))

  const token = await service.setPassword('u1', 'new', null)

  expect(await cipher.isUnlocked(token, 'u1')).toBe(true)
  const [bumps, mutations] = commit.mock.calls[0]
  expect(bumps).toEqual([{ scope: 'personal', id: 'u1' }])
  expect(mutations[0]).toMatchObject({
    table: 'users',
    where: { id: 'u1', diary_password: null },
    set: { diary_password: expect.stringMatching(/^pbkdf2-sha256\$/) },
  })
})

test('changes the password only with the current one', async () => {
  await expect(setup(user()).service.setPassword('u1', 'new', null)).rejects.toMatchObject({
    code: 'DIARY_PASSWORD_WRONG',
  })
  await expect(setup(user()).service.setPassword('u1', 'new', 'wrong')).rejects.toMatchObject({
    code: 'DIARY_PASSWORD_WRONG',
  })
  await expect(
    setup(user(), null, [0]).service.setPassword('u1', 'new', 'ひみつ'),
  ).rejects.toMatchObject({ code: 'DIARY_PASSWORD_CHANGED' })

  const { service, commit } = setup(user())
  await service.setPassword('u1', 'new', 'ひみつ')
  expect(commit.mock.calls[0][1][0]).toMatchObject({
    where: { id: 'u1', diary_password: storedPassword },
  })
})

test('resets the password only for the signed-in user’s Google account', async () => {
  await expect(setup(user()).service.resetPassword('u1', 'other-sub', 'new')).rejects.toMatchObject(
    { code: 'REAUTH_FAILED' },
  )

  const { service, commit } = setup(user())
  const token = await service.resetPassword('u1', 'sub', 'new')
  expect(await cipher.isUnlocked(token, 'u1')).toBe(true)
  expect(commit.mock.calls[0][1][0]).toMatchObject({
    table: 'users',
    where: { id: 'u1' },
    set: { diary_password: expect.stringMatching(/^pbkdf2-sha256\$/) },
  })
})

test('unlocks with the right password only', async () => {
  const { service } = setup(user())

  expect(await cipher.isUnlocked(await service.unlock('u1', 'ひみつ'), 'u1')).toBe(true)
  await expect(service.unlock('u1', 'ちがう')).rejects.toMatchObject({
    code: 'DIARY_PASSWORD_WRONG',
  })
})

test('stores the entry encrypted, and decrypts it without reading the DB', async () => {
  const { service, commit, findUser } = setup(user())
  await service.saveDiary('u1', '2026-10-04', '今日は晴れ')

  const mutation = commit.mock.calls[0][1][0]
  expect(mutation).toMatchObject({
    kind: 'insert',
    table: 'diaries',
    values: { id: 'new-id', owner_id: 'u1', date: '2026-10-04' },
    revOf: { scope: 'personal', id: 'u1' },
  })
  const body = mutation.kind === 'insert' ? String(mutation.values.body) : ''
  expect(body).not.toContain('晴れ')

  findUser.mockClear()
  expect(await service.decrypt('u1', '2026-10-04', body)).toBe('今日は晴れ')
  expect(findUser).not.toHaveBeenCalled()
  await expect(service.decrypt('u2', '2026-10-04', body)).rejects.toMatchObject({
    code: 'VALIDATION',
  })
})

test('replaces the day’s entry', async () => {
  const { service, commit } = setup(user(), diary)
  await service.saveDiary('u1', '2026-10-04', '書き直し')
  expect(commit.mock.calls[0][1][0]).toMatchObject({
    kind: 'update',
    where: { id: 'd1' },
    set: { updated_at: now },
  })
})

test.each([
  ['without a password', user({ diaryPassword: null }), '2026-10-04'],
  ['outside the dates that can be registered', user(), '2020-12-31'],
  ['on an invalid date', user(), '2026-02-30'],
])('refuses an entry %s', async (_, me, date) => {
  const { service, commit } = setup(me)

  await expect(service.saveDiary('u1', date, 'a')).rejects.toMatchObject({ code: 'VALIDATION' })
  expect(commit).not.toHaveBeenCalled()
})

test('deletes the day’s entry, or reports it missing', async () => {
  const { service, commit } = setup(user(), diary)
  await service.deleteDiary('u1', '2026-10-04')
  expect(commit.mock.calls[0][1]).toEqual([
    expect.objectContaining({ table: 'diaries', set: { deleted_at: now, updated_at: now } }),
  ])

  await expect(setup(user()).service.deleteDiary('u1', '2026-10-04')).rejects.toMatchObject({
    code: 'NOT_FOUND',
  })
})
