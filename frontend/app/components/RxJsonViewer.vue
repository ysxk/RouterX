<script setup lang="ts">
/**
 * JSON 查看器。
 *
 * 入参允许是字符串并自动 parse —— 日志里的五个快照
 * （request/policy/access_rule/route/billing_snapshot）在数据库里都是 TEXT 列，
 * 后端原样序列化，到前端就是 JSON 字符串。
 */
const props = withDefaults(defineProps<{
  value: unknown
  maxHeight?: string
  copyable?: boolean
}>(), {
  maxHeight: '24rem',
  copyable: true
})

const parsed = computed<{ ok: boolean, data: unknown, raw: string }>(() => {
  const value = props.value
  if (value === null || value === undefined || value === '') {
    return { ok: false, data: null, raw: '' }
  }
  if (typeof value === 'string') {
    try {
      return { ok: true, data: JSON.parse(value), raw: value }
    } catch {
      // 不是 JSON 就当纯文本显示，别把内容吞掉
      return { ok: false, data: null, raw: value }
    }
  }
  return { ok: true, data: value, raw: JSON.stringify(value) }
})

const pretty = computed(() => {
  if (!parsed.value.ok) return parsed.value.raw
  try {
    return JSON.stringify(parsed.value.data, null, 2)
  } catch {
    return parsed.value.raw
  }
})

const isEmpty = computed(() => !parsed.value.raw)
</script>

<template>
  <div v-if="isEmpty" class="text-sm text-dimmed">无数据</div>
  <div v-else class="relative">
    <RxCopyButton
      v-if="copyable"
      :value="pretty"
      icon-only
      size="xs"
      class="absolute right-2 top-2 z-10"
    />
    <pre
      class="text-xs font-mono bg-elevated rounded p-3 overflow-auto"
      :style="{ maxHeight }"
    >{{ pretty }}</pre>
  </div>
</template>
