/**
 * Error codes the API returns as `{ error: code }`. The
 * frontend picks the message by code. Services throw `AppError`; only `app.ts` maps a code to an
 * HTTP status.
 */
export const ERROR_STATUS = {
  UNAUTHORIZED: 401,
  CONSENT_REQUIRED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  LIMIT_EXCEEDED: 409,
  DUPLICATE_NAME: 409,
  ALREADY_IN_GROUP: 409,
  NOT_IN_GROUP: 409,
  INVITE_INVALID: 410,
  /** The diary isn't unlocked on this device (no valid unlock cookie). */
  DIARY_LOCKED: 403,
  /** The diary password given doesn't match. */
  DIARY_PASSWORD_WRONG: 403,
  /** Resetting the diary password: the Google sign-in isn't the signed-in user's account. */
  REAUTH_FAILED: 403,
  /** The diary password was set or changed on another device in the meantime. */
  DIARY_PASSWORD_CHANGED: 409,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

export class AppError extends Error {
  readonly code: ErrorCode
  /** For `LIMIT_EXCEEDED`: the `LIMITS` entry that was exceeded. */
  readonly limit?: string

  constructor(code: ErrorCode, options: { limit?: string; message?: string } = {}) {
    super(options.message ?? code)
    this.code = code
    this.limit = options.limit
  }
}
