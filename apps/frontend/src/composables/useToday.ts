import { onScopeDispose, ref } from 'vue'

import { today } from '../lib/format.ts'

/**
 * Today (`YYYY-MM-DD`, app time zone) that follows the clock: a tab or installed app left open
 * overnight and brought back in the morning shows the new day, not the day it was opened on.
 * Checked when the page becomes visible again and once a minute while it stays open.
 */
export const useToday = () => {
  const value = ref(today())
  const refresh = () => {
    const now = today()
    if (now !== value.value) value.value = now
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') refresh()
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', refresh)
  const timer = setInterval(refresh, 60 * 1000)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', refresh)
    clearInterval(timer)
  })
  return value
}
