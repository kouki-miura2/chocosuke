import { LIMITS } from 'utils'
import { expect, test } from 'vite-plus/test'

import { diaryPasswordError, diaryTextError } from './diary.ts'

test('a diary password is 1 to diaryPasswordMaxLength characters, spaces included', () => {
  expect(diaryPasswordError('')).toBe('入力してください')
  expect(diaryPasswordError(' ')).toBeNull()
  expect(diaryPasswordError('🔑'.repeat(LIMITS.diaryPasswordMaxLength))).toBeNull()
  expect(diaryPasswordError('a'.repeat(LIMITS.diaryPasswordMaxLength + 1))).not.toBeNull()
})

test('a diary text is counted after trimming', () => {
  expect(diaryTextError(`  ${'あ'.repeat(LIMITS.diaryMaxLength)}  `)).toBeNull()
  expect(diaryTextError('あ'.repeat(LIMITS.diaryMaxLength + 1))).not.toBeNull()
})
