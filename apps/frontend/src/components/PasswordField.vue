<script setup lang="ts">
import { ref } from 'vue'

// A password input (the diary password): a lock icon and a show/hide toggle. Every other
// `v-text-field` attribute (label, autocomplete, counter, errors, events) passes through.
defineOptions({ inheritAttrs: false })
const model = defineModel<string>({ required: true })
const visible = ref(false)
</script>

<template>
  <v-text-field
    v-model="model"
    v-bind="$attrs"
    :type="visible ? 'text' : 'password'"
    prepend-inner-icon="mdi-lock-outline"
    :append-inner-icon="visible ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
    autocapitalize="off"
    autocorrect="off"
    spellcheck="false"
    class="password"
    @click:append-inner="visible = !visible"
  />
</template>

<style scoped>
/* In a full-height flex column (the full-screen diary), don't stretch to fill it. */
.password {
  flex: none;
}
</style>
