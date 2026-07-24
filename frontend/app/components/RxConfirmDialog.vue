<script setup lang="ts">
import { useConfirmState } from '~/composables/useConfirm'

/** useConfirm() 的宿主，在 app.vue 里挂一次即可。 */
const state = useConfirmState()
const typed = ref('')

const canConfirm = computed(() => {
  if (!state.value.requireText) return true
  return typed.value.trim() === state.value.requireText
})

const open = computed({
  get: () => state.value.open,
  set: (value: boolean) => {
    if (!value) settle(false)
  }
})

function settle(result: boolean) {
  state.value.resolve?.(result)
  state.value = { ...state.value, open: false, resolve: undefined }
  typed.value = ''
}

watch(() => state.value.open, (isOpen) => {
  if (isOpen) typed.value = ''
})
</script>

<template>
  <UModal v-model:open="open" :title="state.title">
    <template #body>
      <div class="space-y-4">
        <p v-if="state.description" class="text-sm text-muted">{{ state.description }}</p>

        <ul v-if="state.consequences?.length" class="space-y-1">
          <li
            v-for="item in state.consequences"
            :key="item"
            class="flex items-start gap-2 text-sm"
          >
            <UIcon name="i-lucide-dot" class="size-4 shrink-0 mt-0.5" />
            <span>{{ item }}</span>
          </li>
        </ul>

        <UFormField v-if="state.requireText" :label="`请输入 ${state.requireText} 以确认`">
          <UInput v-model="typed" :placeholder="state.requireText" autocomplete="off" />
        </UFormField>
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton color="neutral" variant="ghost" @click="settle(false)">
          {{ state.cancelLabel }}
        </UButton>
        <UButton :color="state.color" :disabled="!canConfirm" @click="settle(true)">
          {{ state.confirmLabel }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
