import { sign, verify } from 'hono/jwt'
import { LIMITS } from 'utils'

// Diary encryption on the server (docs/spec.md "日記 > 暗号化"), with WebCrypto only.
// - Each entry is encrypted with AES-GCM under a key derived (HKDF) from the server's seed
//   (`DIARY_SECRET`), the user's id and the day (`yyyyMMdd`): every user and day has its own key.
// - The diary password is not part of the key, so resetting it keeps the entries readable. It's
//   stored as a PBKDF2 hash and only checked to unlock.
// - Unlocking gives a signed token (an HttpOnly cookie) for `LIMITS.diaryUnlockDays` days, so
//   decrypting reads no DB rows.

/** Name of the HttpOnly cookie that holds the diary unlock token. */
export const DIARY_COOKIE = 'diary'

export const diaryUnlockMaxAgeSeconds = LIMITS.diaryUnlockDays * 24 * 60 * 60

/** Workers' WebCrypto caps PBKDF2 at 100,000 iterations. */
const PBKDF2_ITERATIONS = 100_000

const encoder = new TextEncoder()
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length))

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

const pbkdf2 = async (password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) =>
  new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
        'deriveBits',
      ]),
      256,
    ),
  )

/** `users.diary_password`: `pbkdf2-sha256$<iterations>$<salt>$<hash>` (base64). */
export const hashDiaryPassword = async (password: string): Promise<string> => {
  const salt = random(16)
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`
}

export const verifyDiaryPassword = async (password: string, stored: string): Promise<boolean> => {
  const [scheme, iterations, salt, hash] = stored.split('$')
  if (scheme !== 'pbkdf2-sha256' || !iterations || !salt || !hash) return false
  const actual = await pbkdf2(password, fromBase64(salt), Number(iterations))
  const expected = fromBase64(hash)
  // Constant time over the whole hash.
  let diff = actual.length ^ expected.length
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ (expected[i] ?? 0)
  return diff === 0
}

export interface DiaryCipher {
  /** The stored form of an entry: base64 of IV + ciphertext. */
  encrypt: (userId: string, date: string, text: string) => Promise<string>
  /** The text of an entry; throws when it isn't this user's entry of this day. */
  decrypt: (userId: string, date: string, body: string) => Promise<string>
  /** A token unlocking the user's diary until `diaryUnlockMaxAgeSeconds` from now. */
  issueUnlock: (userId: string) => Promise<string>
  /** Whether `token` is a valid, unexpired unlock token of `userId`. */
  isUnlocked: (token: string | undefined, userId: string) => Promise<boolean>
}

/**
 * `secret`: the seed of every diary key (`DIARY_SECRET`); changing it makes every entry unreadable.
 * `signingSecret`: signs the unlock tokens (the session's secret).
 */
export const createDiaryCipher = (
  secret: string,
  signingSecret: string,
  now: () => number = () => Date.now(),
): DiaryCipher => {
  let seed: Promise<CryptoKey> | undefined
  const dayKey = async (userId: string, date: string) => {
    if (!secret) throw new Error('DIARY_SECRET is not set')
    seed ??= crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey'])
    return crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: encoder.encode(userId),
        info: encoder.encode(date.replaceAll('-', '')),
      },
      await seed,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
  }

  return {
    encrypt: async (userId, date, text) => {
      const iv = random(12)
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          await dayKey(userId, date),
          encoder.encode(text),
        ),
      )
      const body = new Uint8Array(iv.length + sealed.length)
      body.set(iv)
      body.set(sealed, iv.length)
      return toBase64(body)
    },

    decrypt: async (userId, date, body) => {
      const bytes = fromBase64(body)
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12) },
        await dayKey(userId, date),
        bytes.slice(12),
      )
      return new TextDecoder().decode(plain)
    },

    issueUnlock: (userId) =>
      sign(
        {
          sub: userId,
          typ: 'diary',
          exp: Math.floor(now() / 1000) + diaryUnlockMaxAgeSeconds,
        },
        signingSecret,
        'HS256',
      ),

    isUnlocked: async (token, userId) => {
      if (!token) return false
      try {
        const payload = await verify(token, signingSecret, 'HS256')
        return payload.typ === 'diary' && payload.sub === userId
      } catch {
        return false
      }
    },
  }
}
