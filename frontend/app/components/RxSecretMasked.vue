<script setup lang="ts">
/**
 * 密钥脱敏展示。
 *
 * 刻意**没有** plaintext prop、**没有**展开开关：
 * docs/CONSOLE.md §2 要求「不提供查看完整 API Key 明文的入口」。
 * 把这条约束放进组件签名里，比放进代码评审里更可靠。
 */
withDefaults(defineProps<{
  /** 后端返回的脱敏摘要，例如 `sk-a…3f9`。 */
  mask?: string
  /** 配置了几把 key（通道的 api_key_count）。 */
  count?: number
  /** 只知道有没有、不知道是哪把时用。 */
  present?: boolean
  label?: string
}>(), {
  label: '密钥'
})
</script>

<template>
  <div class="flex flex-wrap items-center gap-2 text-sm">
    <template v-if="mask">
      <code class="font-mono text-xs bg-elevated px-2 py-1 rounded">{{ mask }}</code>
    </template>
    <template v-else-if="count !== undefined">
      <UBadge v-if="count > 0" color="success" variant="subtle" icon="i-lucide-key">
        已配置 {{ count }} 把{{ label }}
      </UBadge>
      <UBadge v-else color="warning" variant="subtle" icon="i-lucide-key-round">
        未配置{{ label }}
      </UBadge>
    </template>
    <template v-else>
      <UBadge :color="present ? 'success' : 'warning'" variant="subtle" icon="i-lucide-key">
        {{ present ? `已配置${label}` : `未配置${label}` }}
      </UBadge>
    </template>
    <span class="text-xs text-dimmed">明文不可回显</span>
  </div>
</template>
