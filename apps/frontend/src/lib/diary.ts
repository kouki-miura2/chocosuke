import { LIMITS, charLength } from 'utils'

// Input rules of the diary (docs/spec.md "日記"); the API checks the same limits.

/** Why a diary password can't be used, or `null`. Not trimmed: spaces are part of a password. */
export const diaryPasswordError = (password: string): string | null => {
  if (!password) return '入力してください'
  if (charLength(password) > LIMITS.diaryPasswordMaxLength) {
    return `${LIMITS.diaryPasswordMaxLength}文字までです`
  }
  return null
}

/** Why a diary text can't be saved, or `null` (an empty one deletes the day's entry). */
export const diaryTextError = (text: string): string | null =>
  charLength(text.trim()) > LIMITS.diaryMaxLength
    ? `日記は${LIMITS.diaryMaxLength}文字までです`
    : null
