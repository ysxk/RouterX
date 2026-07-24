<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  description?: string
  loading?: boolean
  submitLabel?: string
  cancelLabel?: string
  /** 提交按钮置灰。 */
  disabled?: boolean
  width?: string
}>(), {
  submitLabel: '保存',
  cancelLabel: '取消',
  width: 'max-w-lg'
})

const emit = defineEmits<{ submit: [], cancel: [] }>()

const open = defineModel<boolean>('open', { default: false })

function cancel() {
  open.value = false
  emit('cancel')
}
</script>

<template>
  <UModal v-model:open="open" :title="title" :description="description" :ui="{ content: width }">
    <template #body>
      <form class="space-y-4" @submit.prevent="emit('submit')">
        <slot />
        <!-- 隐藏的提交按钮：让回车提交生效，可见按钮在 footer 里 -->
        <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
      </form>
    </template>

    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton color="neutral" variant="ghost" :disabled="loading" @click="cancel">
          {{ cancelLabel }}
        </UButton>
        <UButton :loading="loading" :disabled="disabled" @click="emit('submit')">
          {{ submitLabel }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
