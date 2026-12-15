<script setup lang="ts">
import { LIMITS, charLength, isDateString } from 'utils'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import ConfirmDialog from '../components/ConfirmDialog.vue'
import DiaryResetForm from '../components/DiaryResetForm.vue'
import PasswordField from '../components/PasswordField.vue'
import { useAppData } from '../composables/useAppData.ts'
import {
  useDiaryMutations,
  useDiaryTextQuery,
  useDiaryUnlockQuery,
} from '../composables/useDiaryMutations.ts'
import { diaryPasswordError, diaryTextError } from '../lib/diary.ts'
import { formatYmdWeekday } from '../lib/format.ts'
import { useNetworkStore } from '../stores/network.ts'
import { useNotificationStore } from '../stores/notification.ts'

// The diary of one day (docs/spec.md "日記"), full screen: set the password the first time, enter
// it when this device isn't unlocked, then read and write the day's entry. The API decrypts the
// entry the device holds, so reading needs a connection.
const props = defineProps<{ date: string }>()
const router = useRouter()
const app = useAppData()
const { setPassword, unlock, save, remove } = useDiaryMutations()
const network = useNetworkStore()
const notification = useNotificationStore()

const validDate = computed(() => isDateString(props.date))
const passwordSet = computed(() => app.data.value.diaryPasswordSet)
const entry = computed(() => app.data.value.diaries.find((d) => d.date === props.date))

const unlockQuery = useDiaryUnlockQuery()
const unlocked = computed(() => unlockQuery.data.value?.unlocked === true)
const textQuery = useDiaryTextQuery(
  () => props.date,
  () => entry.value?.body ?? null,
  unlocked,
)

const mode = computed(() => {
  if (!validDate.value) return 'invalid'
  if (network.offline) return 'offline'
  if (!passwordSet.value) return 'setup'
  if (unlockQuery.isPending.value) return 'loading'
  if (unlockQuery.isError.value) return 'error'
  return unlocked.value ? 'open' : 'locked'
})

// Password forms: setting the first one (with confirmation), or unlocking.
const password = ref('')
const confirmation = ref('')
const passwordError = computed(() => diaryPasswordError(password.value))
const confirmationError = computed(() =>
  confirmation.value && confirmation.value !== password.value ? 'パスワードが一致しません' : null,
)
const canSetUp = computed(() => !passwordError.value && confirmation.value === password.value)

const setUp = async () => {
  if (!canSetUp.value) return
  await setPassword.mutateAsync({ password: password.value, currentPassword: null })
  password.value = confirmation.value = ''
}
// A forgotten password is reset from the locked screen (Google sign-in again).
const resetting = ref(false)

const open = async () => {
  if (!password.value) return
  await unlock.mutateAsync(password.value)
  password.value = ''
}

// The entry: filled once from the decrypted text (an empty editor for a day without one).
const text = ref('')
const loaded = ref(false)
watch(
  [unlocked, entry, () => textQuery.data.value],
  ([isUnlocked, stored, decrypted]) => {
    if (loaded.value || !isUnlocked) return
    if (stored && decrypted === undefined) return
    text.value = decrypted ?? ''
    loaded.value = true
  },
  { immediate: true },
)

const textError = computed(() => diaryTextError(text.value))

const close = () => (window.history.state?.back ? router.back() : router.replace('/'))

// Saving an empty entry deletes the day's one.
const submit = async () => {
  if (textError.value) {
    notification.show(textError.value)
    return
  }
  const trimmed = text.value.trim()
  if (trimmed) await save.mutateAsync({ date: props.date, text: trimmed })
  else if (entry.value) await remove.mutateAsync(props.date)
  close()
}

const confirming = ref(false)
const confirmDelete = async () => {
  await remove.mutateAsync(props.date)
  confirming.value = false
  close()
}
</script>

<template>
  <!-- Like the event editor: the route is the dialog, and back (× or the device's) closes it. -->
  <v-dialog
    :model-value="true"
    fullscreen
    persistent
    :close-on-back="false"
    :scrim="false"
    transition="dialog-bottom-transition"
  >
    <v-card>
      <v-toolbar color="surface" density="comfortable">
        <v-btn icon="mdi-close" aria-label="閉じる" @click="close" />
        <v-toolbar-title>{{ validDate ? formatYmdWeekday(date) : '日記' }}</v-toolbar-title>
        <v-btn
          v-if="mode === 'open'"
          color="primary"
          variant="flat"
          class="mr-2"
          text="保存"
          :loading="save.isPending.value || remove.isPending.value"
          :disabled="!loaded"
          @click="submit"
        />
      </v-toolbar>

      <v-card-text v-if="mode === 'invalid'" class="text-center text-medium-emphasis">
        日付が正しくありません
      </v-card-text>
      <v-card-text v-else-if="mode === 'offline'" class="diary__message">
        <v-icon icon="mdi-wifi-off" size="32" />
        <p>オフラインでは日記を表示・編集できません。接続を確認してください。</p>
      </v-card-text>
      <v-card-text v-else-if="mode === 'error'" class="diary__message">
        <p>日記を開けませんでした。</p>
        <v-btn variant="tonal" text="再試行" @click="unlockQuery.refetch()" />
      </v-card-text>
      <v-card-text v-else-if="mode === 'loading'" class="text-center">
        <v-progress-circular indeterminate color="primary" />
      </v-card-text>

      <v-card-text v-else-if="mode === 'setup'" class="diary diary--form">
        <p>はじめに日記のパスワードを設定してください。日記を書く・読むときに入力します。</p>
        <PasswordField
          v-model="password"
          label="パスワード"
          autocomplete="new-password"
          :counter="LIMITS.diaryPasswordMaxLength"
          :counter-value="charLength"
          :error-messages="password ? (passwordError ?? undefined) : undefined"
        />
        <PasswordField
          v-model="confirmation"
          label="パスワード（確認）"
          autocomplete="new-password"
          :error-messages="confirmationError ?? undefined"
          @keyup.enter="setUp"
        />
        <v-btn
          color="primary"
          text="パスワードを設定"
          :disabled="!canSetUp"
          :loading="setPassword.isPending.value"
          @click="setUp"
        />
      </v-card-text>

      <v-card-text v-else-if="mode === 'locked' && resetting" class="diary diary--form">
        <DiaryResetForm @done="resetting = false" @cancel="resetting = false" />
      </v-card-text>
      <v-card-text v-else-if="mode === 'locked'" class="diary diary--form">
        <p>
          日記のパスワードを入力してください。この端末では{{
            LIMITS.diaryUnlockDays
          }}日間、再入力が不要になります。
        </p>
        <PasswordField
          v-model="password"
          label="パスワード"
          autocomplete="current-password"
          autofocus
          @keyup.enter="open"
        />
        <v-btn
          color="primary"
          text="開く"
          :disabled="!password"
          :loading="unlock.isPending.value"
          @click="open"
        />
        <v-btn variant="text" text="パスワードを忘れた場合" @click="resetting = true" />
      </v-card-text>

      <v-card-text v-else-if="textQuery.isError.value" class="diary__message">
        <p>この日記を読めませんでした。</p>
        <v-btn variant="tonal" text="再試行" @click="textQuery.refetch()" />
      </v-card-text>
      <v-card-text v-else-if="loaded" class="diary">
        <v-textarea
          v-model="text"
          label="日記"
          auto-grow
          rows="16"
          autofocus
          :hint="`${charLength(text.trim())} / ${LIMITS.diaryMaxLength}`"
          persistent-hint
          :error="!!textError"
        />
        <v-btn
          v-if="entry"
          block
          variant="text"
          color="error"
          prepend-icon="mdi-delete-outline"
          text="この日記を削除"
          @click="confirming = true"
        />
      </v-card-text>
      <v-card-text v-else class="text-center">
        <v-progress-circular indeterminate color="primary" />
      </v-card-text>
    </v-card>
  </v-dialog>
  <ConfirmDialog
    v-model="confirming"
    title="この日記を削除しますか？"
    confirm-text="削除"
    danger
    :loading="remove.isPending.value"
    @confirm="confirmDelete"
  />
</template>

<style scoped>
.diary {
  display: flex;
  /* Only as tall as its content: the full-screen card would otherwise stretch the inputs. */
  flex: none;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 640px;
  margin: 0 auto;
}

/* Password forms: a narrow column, like a sign-in form. */
.diary--form {
  max-width: 400px;
  padding-top: 32px;
}

.diary__message {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  color: rgba(0, 0, 0, 0.6);
  text-align: center;
}
</style>
