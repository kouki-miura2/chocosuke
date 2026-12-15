import { isDateString, selectableDateRange } from 'utils'

import { type DiaryCipher, hashDiaryPassword, verifyDiaryPassword } from '../diary/cipher.ts'
import { AppError } from '../errors.ts'
import { type StoreRepository, insert, softDelete, update } from '../repository/store.repository.ts'
import { type Runtime, personalOwner, requireUser } from './context.ts'

export interface DiaryService {
  /**
   * Sets the diary password; once one is set, `currentPassword` must match it. Resolves to an
   * unlock token for this device.
   */
  setPassword: (userId: string, password: string, currentPassword: string | null) => Promise<string>
  /**
   * Resets a forgotten diary password once the user signed in to Google again (`googleSub`, from a
   * verified ID token) as the same account. The entries stay readable: the password isn't part of
   * their key. Resolves to an unlock token for this device.
   */
  resetPassword: (userId: string, googleSub: string, password: string) => Promise<string>
  /** Checks the diary password; resolves to an unlock token for this device. */
  unlock: (userId: string, password: string) => Promise<string>
  /** Whether `token` unlocks the user's diary. Reads no DB rows. */
  isUnlocked: (userId: string, token: string | undefined) => Promise<boolean>
  /** Encrypts and saves the day's entry, creating or replacing it. */
  saveDiary: (userId: string, date: string, text: string) => Promise<void>
  deleteDiary: (userId: string, date: string) => Promise<void>
  /** The text of a stored entry the device sent back. Reads no DB rows. */
  decrypt: (userId: string, date: string, body: string) => Promise<string>
}

/**
 * Diaries (docs/spec.md "日記"): personal data, encrypted here with a key from the server's seed,
 * the user and the day. The routes only let unlocked devices (`isUnlocked`) save, delete and decrypt.
 */
export const createDiaryService = (
  store: StoreRepository,
  cipher: DiaryCipher,
  runtime: Runtime,
): DiaryService => {
  const assertDate = (date: string) => {
    const range = selectableDateRange(new Date(runtime.now()))
    if (!isDateString(date) || date < range.min || date > range.max) {
      throw new AppError('VALIDATION')
    }
  }

  return {
    setPassword: async (userId, password, currentPassword) => {
      const user = await requireUser(store, userId)
      if (
        user.diaryPassword !== null &&
        !(
          currentPassword !== null &&
          (await verifyDiaryPassword(currentPassword, user.diaryPassword))
        )
      ) {
        throw new AppError('DIARY_PASSWORD_WRONG')
      }
      // Conditional on the stored hash, so a change made meanwhile elsewhere isn't overwritten.
      const [changed] = await store.commit(
        [personalOwner(user)],
        [
          update(
            'users',
            { id: user.id, diaryPassword: user.diaryPassword },
            { diaryPassword: await hashDiaryPassword(password) },
          ),
        ],
      )
      if (changed === 0) throw new AppError('DIARY_PASSWORD_CHANGED')
      return cipher.issueUnlock(user.id)
    },

    resetPassword: async (userId, googleSub, password) => {
      const user = await requireUser(store, userId)
      if (user.googleSub !== googleSub) throw new AppError('REAUTH_FAILED')
      await store.commit(
        [personalOwner(user)],
        [update('users', { id: user.id }, { diaryPassword: await hashDiaryPassword(password) })],
      )
      return cipher.issueUnlock(user.id)
    },

    unlock: async (userId, password) => {
      const user = await requireUser(store, userId)
      if (user.diaryPassword === null) throw new AppError('VALIDATION')
      if (!(await verifyDiaryPassword(password, user.diaryPassword))) {
        throw new AppError('DIARY_PASSWORD_WRONG')
      }
      return cipher.issueUnlock(user.id)
    },

    isUnlocked: (userId, token) => cipher.isUnlocked(token, userId),

    saveDiary: async (userId, date, text) => {
      const user = await requireUser(store, userId)
      assertDate(date)
      if (user.diaryPassword === null) throw new AppError('VALIDATION')
      const body = await cipher.encrypt(user.id, date, text)
      const now = runtime.now()
      const owner = personalOwner(user)
      const write = async () => {
        const existing = await store.findDiary(user.id, date)
        await store.commit(
          [owner],
          [
            existing
              ? update('diaries', { id: existing.id }, { body, updatedAt: now }, owner)
              : insert(
                  'diaries',
                  {
                    id: runtime.newId(),
                    ownerId: user.id,
                    date,
                    body,
                    createdAt: now,
                    updatedAt: now,
                  },
                  owner,
                ),
          ],
        )
      }
      try {
        await write()
      } catch (error) {
        // Another device created the day's entry meanwhile (unique index): replace that one.
        if (!(await store.findDiary(user.id, date))) throw error
        await write()
      }
    },

    deleteDiary: async (userId, date) => {
      const user = await requireUser(store, userId)
      const existing = await store.findDiary(user.id, date)
      if (!existing) throw new AppError('NOT_FOUND')
      const owner = personalOwner(user)
      await store.commit(
        [owner],
        [softDelete('diaries', { id: existing.id }, runtime.now(), owner)],
      )
    },

    decrypt: async (userId, date, body) => {
      try {
        return await cipher.decrypt(userId, date, body)
      } catch {
        // Not this user's entry of this day (or not a ciphertext at all).
        throw new AppError('VALIDATION')
      }
    },
  }
}
