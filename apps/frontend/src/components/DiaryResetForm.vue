<script setup lang="ts">
import { LIMITS, charLength } from 'utils'
import { computed, ref } from 'vue'

import { useDiaryMutations } from '../composables/useDiaryMutations.ts'
import { googleClientId, useGoogleButton } from '../composables/useGoogleButton.ts'
import { diaryPasswordError } from '../lib/diary.ts'
import { useNotificationStore } from '../stores/notification.ts'
import PasswordField from './PasswordField.vue'

// A forgotten diary password (docs/spec.md "日記 > パスワードのリセット"): a new password, then
// signing in to Google again as the same account proves it's the user. The entries stay readable.
const emit = defineEmits<{ done: []; cancel: [] }>()
const { resetPassword } = useDiaryMutations()
const notification = useNotificationStore()

const password = ref('')
const confirmation = ref('')
const passwordError = computed(() => diaryPasswordError(password.value))
const confirmationError = computed(() =>
  confirmation.value && confirmation.value !== password.value ? 'パスワードが一致しません' : null,
)
const ready = computed(() => !passwordError.value && confirmation.value === password.value)

// The official button can't be disabled, so a press before the passwords are ready is refused here.
const onCredential = async (credential: string) => {
  if (!ready.value) {
    notification.show('先に新しいパスワードを入力してください')
    return
  }
  await resetPassword.mutateAsync({ credential, password: password.value })
  notification.show('日記のパスワードを再設定しました', 'info')
  emit('done')
}

const buttonContainer = ref<HTMLElement | null>(null)
useGoogleButton(
  buttonContainer,
  (credential) => void onCredential(credential),
  () => notification.show('Googleのログインを読み込めませんでした'),
)

// Development login, as on the login screen (only in `vp dev` without a client id).
const devLogin = !googleClientId && import.meta.env.DEV
const devName = ref('alice')
</script>

<template>
  <div class="reset">
    <p>
      新しいパスワードを入力し、このアプリにログインしているGoogleアカウントでログインし直してください。本人確認ができると、パスワードを再設定できます（日記はそのまま読めます）。
    </p>
    <v-alert
      type="warning"
      variant="tonal"
      density="compact"
      text="家族と共用の端末では、Googleにログインしたままだと他の人も再設定できてしまいます。共用の端末ではGoogleからログアウトしておいてください。"
    />
    <PasswordField
      v-model="password"
      label="新しいパスワード"
      autocomplete="new-password"
      :counter="LIMITS.diaryPasswordMaxLength"
      :counter-value="charLength"
      :error-messages="password ? (passwordError ?? undefined) : undefined"
    />
    <PasswordField
      v-model="confirmation"
      label="新しいパスワード（確認）"
      autocomplete="new-password"
      :error-messages="confirmationError ?? undefined"
    />
    <div v-if="googleClientId" ref="buttonContainer" class="reset__google" />
    <template v-else-if="devLogin">
      <v-text-field v-model="devName" label="開発用ログイン（アカウント名）" hide-details />
      <v-btn
        color="primary"
        text="開発用ログインで本人確認"
        :loading="resetPassword.isPending.value"
        @click="onCredential(`dev:${devName}`)"
      />
    </template>
    <p v-else class="text-medium-emphasis">Googleログインが設定されていないため再設定できません</p>
    <v-btn variant="text" text="戻る" @click="emit('cancel')" />
  </div>
</template>

<style scoped>
.reset {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* The Google button is rendered at this element's width. */
.reset__google {
  display: flex;
  justify-content: center;
  width: 100%;
  min-height: 40px;
}
</style>
