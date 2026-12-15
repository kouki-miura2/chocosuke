<script setup lang="ts">
import { LIMITS, charLength } from 'utils'
import { computed, ref, watch } from 'vue'

import { useDiaryMutations } from '../composables/useDiaryMutations.ts'
import { diaryPasswordError } from '../lib/diary.ts'
import { useNetworkStore } from '../stores/network.ts'
import { useNotificationStore } from '../stores/notification.ts'
import PasswordField from './PasswordField.vue'

// Changing the diary password (docs/spec.md "日記"): the current one first (checked by the API),
// then the new one. The entries stay as they are: the password isn't part of their key.
const open = defineModel<boolean>({ required: true })
const { setPassword, unlock } = useDiaryMutations()
const network = useNetworkStore()
const notification = useNotificationStore()

const step = ref<'current' | 'new'>('current')
const current = ref('')
const next = ref('')
const confirmation = ref('')
watch(open, (isOpen) => {
  if (!isOpen) return
  step.value = 'current'
  current.value = next.value = confirmation.value = ''
})

const nextError = computed(() => diaryPasswordError(next.value))
const confirmationError = computed(() =>
  confirmation.value && confirmation.value !== next.value ? 'パスワードが一致しません' : null,
)

const verify = async () => {
  if (!current.value) return
  await unlock.mutateAsync(current.value)
  step.value = 'new'
}

const change = async () => {
  if (nextError.value || confirmation.value !== next.value) return
  await setPassword.mutateAsync({ password: next.value, currentPassword: current.value })
  open.value = false
  notification.show('日記のパスワードを変更しました', 'info')
}
</script>

<template>
  <v-dialog v-model="open" max-width="400">
    <v-card title="日記のパスワードを変更">
      <v-card-text v-if="step === 'current'">
        <PasswordField
          v-model="current"
          label="現在のパスワード"
          autocomplete="current-password"
          autofocus
          @keyup.enter="verify"
        />
      </v-card-text>
      <v-card-text v-else>
        <PasswordField
          v-model="next"
          label="新しいパスワード"
          autocomplete="new-password"
          autofocus
          :counter="LIMITS.diaryPasswordMaxLength"
          :counter-value="charLength"
          :error-messages="next ? (nextError ?? undefined) : undefined"
        />
        <PasswordField
          v-model="confirmation"
          label="新しいパスワード（確認）"
          autocomplete="new-password"
          :error-messages="confirmationError ?? undefined"
          @keyup.enter="change"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text="キャンセル" @click="open = false" />
        <v-btn
          v-if="step === 'current'"
          color="primary"
          text="次へ"
          :disabled="!current || network.offline"
          :loading="unlock.isPending.value"
          @click="verify"
        />
        <v-btn
          v-else
          color="primary"
          text="変更"
          :disabled="!!nextError || confirmation !== next || network.offline"
          :loading="setPassword.isPending.value"
          @click="change"
        />
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
