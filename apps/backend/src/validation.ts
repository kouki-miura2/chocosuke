import { LIMITS, charLength, isDateString, isHttpUrl, isTimeString } from 'utils'
import { z } from 'zod'

// Request shapes. Strings are trimmed (docs/spec.md "共通ルール > 入力") and length-checked with
// `charLength`; rules across fields (dates, limits by count) are the services' job.

/** Required text: trimmed, not empty, at most `max` visible characters. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((value) => charLength(value) <= max)

/** Optional text: trimmed; empty means `null`. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .refine((value) => charLength(value) <= max)
    .nullable()
    .transform((value) => (value ? value : null))

const date = z.string().refine(isDateString)
const time = z.string().refine(isTimeString)
const id = z.string().min(1).max(64)

export const loginSchema = z.object({ credential: z.string().min(1) })

/** `termsVersion`: the terms version the user agreed to on the consent screen. */
export const registerSchema = loginSchema.extend({ termsVersion: z.string().max(10) })

export const scheduleSchema = z.object({
  scope: z.enum(['personal', 'group']),
  name: text(LIMITS.scheduleNameMaxLength),
  /** Key of one of the frontend's 12 schedule colors. */
  color: z.string().regex(/^[a-z0-9-]{1,32}$/),
})

export const scheduleUpdateSchema = scheduleSchema.omit({ scope: true })

export const scheduleOrderSchema = z.object({
  scheduleIds: z.array(id).max(LIMITS.personalSchedules + LIMITS.groupSchedules),
})

export const topicSchema = z.object({ name: text(LIMITS.topicNameMaxLength) })

export const eventSchema = z.object({
  scheduleId: id,
  topicName: optionalText(LIMITS.topicNameMaxLength),
  title: text(LIMITS.eventTitleMaxLength),
  allDay: z.boolean(),
  startDate: date,
  startTime: time.nullable(),
  endDate: date,
  endTime: time.nullable(),
  notifyMinutes: z.number().int().nullable(),
  memo: optionalText(LIMITS.eventMemoMaxLength),
  // Optional: an app installed before these fields existed sends none.
  location: optionalText(LIMITS.eventLocationMaxLength)
    .optional()
    .transform((value) => value ?? null),
  url: optionalText(LIMITS.eventUrlMaxLength)
    .refine((value) => value === null || isHttpUrl(value))
    .optional()
    .transform((value) => value ?? null),
})

export const imageQuerySchema = z.object({
  width: z.coerce.number().int().min(1).max(LIMITS.imageMaxPx),
  height: z.coerce.number().int().min(1).max(LIMITS.imageMaxPx),
})

export const groupSchema = z.object({
  name: text(LIMITS.groupNameMaxLength),
  memberName: text(LIMITS.memberNameMaxLength),
})

export const groupNameSchema = z.object({ name: text(LIMITS.groupNameMaxLength) })

export const memberNameSchema = z.object({ memberName: text(LIMITS.memberNameMaxLength) })

/** A diary password: not trimmed (spaces are part of it), 1 to `diaryPasswordMaxLength` characters. */
const diaryPassword = z
  .string()
  .min(1)
  .refine((value) => charLength(value) <= LIMITS.diaryPasswordMaxLength)

/** `currentPassword`: required once a password is set (the service checks it). */
export const diaryPasswordSchema = z.object({
  password: diaryPassword,
  currentPassword: z.string().max(256).nullable(),
})

/** `credential`: the ID token of signing in to Google again. */
export const diaryResetSchema = z.object({ credential: z.string().min(1), password: diaryPassword })

export const diaryUnlockSchema = z.object({ password: z.string().min(1).max(256) })

export const diarySchema = z.object({ text: text(LIMITS.diaryMaxLength) })

/** A stored entry as the device holds it (base64 of IV + ciphertext), to decrypt. */
export const diaryBodySchema = z.object({
  body: z
    .string()
    .max(16 * 1024)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
})

export const syncQuerySchema = z.object({
  personalRev: z.coerce.number().int().min(0).optional(),
  groupId: id.optional(),
  groupRev: z.coerce.number().int().min(0).optional(),
})

/**
 * Hosts of the browsers' push services. The server POSTs to a subscription's endpoint, so any
 * other URL is refused to keep the API from being used to send requests elsewhere.
 */
const pushServiceHosts = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
]

const pushEndpoint = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'https:' && pushServiceHosts.some((host) => host.test(url.hostname))
    } catch {
      return false
    }
  })

const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/)

export const subscriptionSchema = z.object({
  endpoint: pushEndpoint,
  p256dh: base64Url.max(128),
  auth: base64Url.max(64),
})

export const endpointSchema = z.object({ endpoint: z.string().max(2048).optional() })
