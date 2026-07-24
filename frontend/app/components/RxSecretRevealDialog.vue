<script setup lang="ts">
/**
 * 一次性明文展示。
 *
 * docs/CONSOLE.md §3.3：API Key 明文只在创建时展示一次。
 * 所以这里：默认遮罩、必须勾选「我已保存」才能关闭、禁用 Esc 和点击外部关闭、
 * 关闭时立刻清空本地引用。忘记明文只能新建或轮换。
 */
const props = withDefaults(defineProps<{
  secret: string | null
  title?: string
  description?: string
  warning?: string
}>(), {
  title: '请立即保存此密钥',
  description: '这是唯一一次显示明文的机会，关闭后无法再次查看。',
  warning: '忘记后只能重新创建或轮换 Key。'
})

const emit = defineEmits<{ close: [] }>()

const open = defineModel<boolean>('open', { default: false })

const revealed = ref(false)
const acknowledged = ref(false)

const masked = computed(() => {
  if (!props.secret) return ''
  if (revealed.value) return props.secret
  const tail = props.secret.slice(-4)
  return `${'•'.repeat(Math.max(8, props.secret.length - 4))}${tail}`
})

watch(open, (isOpen) => {
  if (isOpen) {
    revealed.value = false
    acknowledged.value = false
  }
})

function close() {
  if (!acknowledged.value) return
  open.value = false
  emit('close')
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="title"
    :dismissible="false"
    :close="false"
    :ui="{ content: 'max-w-lg' }"
  >
    <template #body>
      <div class="space-y-4">
        <UAlert
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          :description="description"
        />

        <div class="flex items-center gap-2">
          <code class="flex-1 font-mono text-xs bg-elevated px-3 py-2 rounded break-all">
            {{ masked }}
          </code>
          <UButton
            :icon="revealed ? 'i-lucide-eye-off' : 'i-lucide-eye'"
            color="neutral"
            variant="ghost"
            size="sm"
            :title="revealed ? '隐藏' : '显示'"
            @click="revealed = !revealed"
          />
          <RxCopyButton v-if="secret" :value="secret" size="sm" variant="outline" />
        </div>

        <p class="text-xs text-muted">{{ warning }}</p>

        <UCheckbox v-model="acknowledged" label="我已保存此密钥" />
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end w-full">
        <UButton :disabled="!acknowledged" @click="close">完成</UButton>
      </div>
    </template>
  </UModal>
</template>
