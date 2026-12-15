<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import { version } from '../../../../package.json'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import CsvDialog from '../components/CsvDialog.vue'
import DiaryPasswordDialog from '../components/DiaryPasswordDialog.vue'
import { useAccountMutations } from '../composables/useAccountMutations.ts'
import { useAppData } from '../composables/useAppData.ts'
import { useAuth } from '../composables/useAuth.ts'
import { needsHomeScreen, pushSupported, usePush, vapidPublicKey } from '../composables/usePush.ts'
import { usePwaInstall } from '../composables/usePwaInstall.ts'
import type { InstallGuide } from '../lib/install.ts'
import { useNetworkStore } from '../stores/network.ts'
import { useNotificationStore } from '../stores/notification.ts'
import { useViewStateStore } from '../stores/view-state.ts'

// Settings (docs/spec.md "設定 > 画面").
const router = useRouter()
const viewState = useViewStateStore()
const notification = useNotificationStore()
const network = useNetworkStore()
const { signOut } = useAuth()
const { clearDevice, withdraw } = useAccountMutations()
const push = usePush()

// iPhone/iPad in a browser tab: the switch gives way to the install guide.
const homeScreenFirst = !!vapidPublicKey && needsHomeScreen()
const pushNote = computed(() => {
  if (!vapidPublicKey) return 'このアプリでは通知を設定できません（未設定）'
  if (homeScreenFirst) return 'iPhone・iPadでは、ホーム画面に追加したアプリで通知を受け取れます'
  if (!pushSupported()) return 'このブラウザは通知に対応していません'
  if (push.permission.value === 'denied')
    return '通知がブロックされています。ブラウザの設定で許可してください'
  return 'この端末でイベントの通知を受け取ります'
})
const togglePush = async (on: boolean | null) => {
  try {
    await push.toggle(!!on)
  } catch {
    notification.show('通知の設定を変更できませんでした')
  }
}

// Install: the browser's prompt where there is one, else a dialog on how to add the app by hand.
const pwa = usePwaInstall()
const installGuide = ref<InstallGuide | null>(null)
const install = async () => {
  installGuide.value = await pwa.install()
}

const csvOpen = ref(false)
const app = useAppData()
const diaryPasswordSet = computed(() => app.data.value.diaryPasswordSet)
const diaryPasswordOpen = ref(false)
const confirming = ref<'logout' | 'clear' | 'withdraw' | null>(null)

const logout = async () => {
  await signOut.mutateAsync()
  confirming.value = null
  await router.replace({ name: 'login' })
}
const clear = async () => {
  await clearDevice.mutateAsync()
  confirming.value = null
  await router.replace({ name: 'login' })
}
const leave = async () => {
  await withdraw.mutateAsync()
  confirming.value = null
  await router.replace({ name: 'login' })
}
</script>

<template>
  <v-container class="settings">
    <h1 class="text-h6 font-weight-bold mb-2">設定</h1>

    <h2 class="settings__heading">表示</h2>
    <v-list class="settings__group">
      <v-list-item title="月表示のイベント">
        <template #append>
          <v-btn-toggle v-model="viewState.monthStyle" mandatory density="compact">
            <v-btn value="bar" text="バー" />
            <v-btn value="dot" text="ドット" />
          </v-btn-toggle>
        </template>
      </v-list-item>
      <v-list-item title="週の始まり">
        <template #append>
          <v-btn-toggle v-model="viewState.weekStart" mandatory density="compact">
            <v-btn :value="0" text="日曜日" />
            <v-btn :value="1" text="月曜日" />
          </v-btn-toggle>
        </template>
      </v-list-item>
    </v-list>

    <h2 class="settings__heading">通知</h2>
    <v-list class="settings__group">
      <v-list-item title="この端末で通知を受け取る" :subtitle="pushNote" lines="two">
        <template #append>
          <v-btn
            v-if="homeScreenFirst"
            text="インストール"
            variant="tonal"
            color="primary"
            @click="installGuide = 'ios'"
          />
          <v-switch
            v-else
            :model-value="push.enabled.value"
            :disabled="
              !vapidPublicKey ||
              !pushSupported() ||
              push.permission.value === 'denied' ||
              network.offline
            "
            :loading="push.busy.value"
            color="primary"
            hide-details
            inset
            @update:model-value="togglePush"
          />
        </template>
      </v-list-item>
    </v-list>

    <h2 class="settings__heading">日記</h2>
    <v-list class="settings__group">
      <v-list-item title="日記機能を使用する" subtitle="この端末のカレンダーに日記を表示します">
        <template #append>
          <v-switch v-model="viewState.diaryEnabled" color="primary" hide-details inset />
        </template>
      </v-list-item>
      <v-list-item
        v-if="viewState.diaryEnabled"
        prepend-icon="mdi-lock-reset"
        title="日記のパスワードを変更"
        :subtitle="diaryPasswordSet ? undefined : 'パスワードは初めて日記を書くときに設定します'"
        :disabled="!diaryPasswordSet || network.offline"
        @click="diaryPasswordOpen = true"
      />
    </v-list>

    <h2 class="settings__heading">データ</h2>
    <v-list class="settings__group">
      <v-list-item
        prepend-icon="mdi-file-delimited-outline"
        title="CSVダウンロード"
        @click="csvOpen = true"
      />
    </v-list>

    <h2 class="settings__heading">このアプリについて</h2>
    <v-list class="settings__group">
      <v-list-item
        v-if="!pwa.installed.value"
        prepend-icon="mdi-cellphone-arrow-down"
        title="アプリをインストール"
        subtitle="ホーム画面から全画面で開けます"
        @click="install"
      />
      <v-list-item prepend-icon="mdi-file-document-outline" title="利用規約" to="/terms" />
      <v-list-item
        prepend-icon="mdi-shield-account-outline"
        title="プライバシーポリシー"
        to="/privacy"
      />
      <v-list-item prepend-icon="mdi-information-outline" title="バージョン">
        <template #append>
          <span class="settings__version">{{ version }}</span>
        </template>
      </v-list-item>
    </v-list>

    <h2 class="settings__heading">アカウント</h2>
    <v-list class="settings__group">
      <v-list-item
        prepend-icon="mdi-logout"
        title="ログアウト"
        :disabled="network.offline"
        @click="confirming = 'logout'"
      />
      <v-list-item
        prepend-icon="mdi-cellphone-remove"
        title="この端末のデータを消去"
        :disabled="network.offline"
        @click="confirming = 'clear'"
      />
      <v-list-item
        prepend-icon="mdi-account-remove-outline"
        title="退会"
        base-color="error"
        :disabled="network.offline"
        @click="confirming = 'withdraw'"
      />
    </v-list>

    <CsvDialog v-model="csvOpen" />
    <DiaryPasswordDialog v-model="diaryPasswordOpen" />
    <v-dialog
      :model-value="installGuide !== null"
      max-width="400"
      @update:model-value="installGuide = null"
    >
      <v-card title="ホーム画面に追加する">
        <v-card-text v-if="installGuide === 'ios'">
          Safari の共有ボタン（<v-icon
            icon="mdi-export-variant"
            size="18"
          />）をタップし、「ホーム画面に追加」を選んでください。「Webアプリとして開く」はオンのままにします。
        </v-card-text>
        <v-card-text v-else>
          ブラウザのメニューから「アプリをインストール」または「ホーム画面に追加」を選んでください。見つからない場合は、Chrome・Edge・Safari
          で開いてください。
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text="閉じる" @click="installGuide = null" />
        </v-card-actions>
      </v-card>
    </v-dialog>
    <ConfirmDialog
      :model-value="confirming === 'logout'"
      title="ログアウトしますか？"
      text="この端末に保存したデータは残ります。共用の端末では「この端末のデータを消去」を使ってください。"
      confirm-text="ログアウト"
      :loading="signOut.isPending.value"
      @update:model-value="confirming = null"
      @confirm="logout"
    />
    <ConfirmDialog
      :model-value="confirming === 'clear'"
      title="この端末のデータを消去"
      text="この端末に保存したデータを消去してログアウトします。サーバーのデータは消えません。"
      confirm-text="消去"
      danger
      :loading="clearDevice.isPending.value"
      @update:model-value="confirming = null"
      @confirm="clear"
    />
    <ConfirmDialog
      :model-value="confirming === 'withdraw'"
      title="退会しますか？"
      text="個人の予定・トピック・イベント・画像を削除し、グループから脱退します。作成者の場合は、参加が最も古いメンバーが作成者になります（ほかにメンバーがいなければグループを削除します）。この操作は取り消せません。"
      confirm-text="退会"
      danger
      :loading="withdraw.isPending.value"
      @update:model-value="confirming = null"
      @confirm="leave"
    />
  </v-container>
</template>

<style scoped>
.settings {
  max-width: 720px;
}

.settings__heading {
  margin: 20px 4px 8px;
  color: #5b5f68;
  font-size: 13px;
  font-weight: 700;
}

/* Each group is one outlined card, its rows split by a line. */
.settings__group {
  padding: 0;
  border: 1px solid #e3e5ea;
  border-radius: 12px;
}

.settings__group :deep(.v-list-item + .v-list-item) {
  border-top: 1px solid #e3e5ea;
}

.settings__version {
  color: #5b5f68;
  font-size: 14px;
}
</style>
