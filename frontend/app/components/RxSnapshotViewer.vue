<script setup lang="ts">
/**
 * 调用事实快照的中文摘要 + 原始 JSON。
 *
 * docs/CONSOLE.md §6 要求技术用户能解释「为什么这次请求走了这个通道、
 * 扣了这个额度、返回了这个错误」。快照就是答案所在，但原始 JSON 直接甩给人看
 * 不算「能解释」，所以先抽出关键字段做摘要，原文收进折叠区。
 */
export type SnapshotKind = 'request' | 'policy' | 'access_rule' | 'route' | 'billing' | 'usage' | 'error'

const props = defineProps<{
  kind: SnapshotKind
  raw?: string | null
}>()

const TITLES: Record<SnapshotKind, string> = {
  request: '请求快照',
  policy: '策略快照',
  access_rule: '访问规则快照',
  route: '路由快照',
  billing: '计费快照',
  usage: 'usage 快照',
  error: '错误快照'
}

/** 每种快照里最值得先看的字段，键名 → 中文标签。 */
const HIGHLIGHTS: Record<SnapshotKind, Record<string, string>> = {
  request: { model: '请求模型', stream: '流式', api_type: 'API 类型', entry_protocol: '入口协议' },
  policy: { policy_version: '策略版本', decision: '决策', reason: '原因' },
  access_rule: { rule_version: '规则版本', allowed: '是否允许', matched_rule: '命中规则' },
  route: {
    selected_channel_id: '命中通道',
    candidate_count: '候选通道数',
    filtered_reasons: '过滤原因',
    priority: '优先级',
    weight: '权重',
    retry_count: '重试次数'
  },
  billing: {
    rule_version: '规则版本',
    price_mode: '计价方式',
    base_quota: '基础额度',
    ratio: '倍率',
    quota_used: '实扣额度'
  },
  usage: { source: 'usage 来源', prompt_tokens: '输入 Token', completion_tokens: '输出 Token', total_tokens: '总 Token' },
  error: { code: '错误码', source: '来源', upstream_status: '上游状态' }
}

const parsed = computed<Record<string, unknown> | null>(() => {
  if (!props.raw) return null
  try {
    const value = JSON.parse(props.raw)
    return value && typeof value === 'object' ? value as Record<string, unknown> : null
  } catch {
    return null
  }
})

function render(value: unknown): string {
  if (value === null || value === undefined) return '--'
  if (Array.isArray(value)) return value.length ? value.map(v => render(v)).join('、') : '无'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

const highlights = computed(() => {
  const data = parsed.value
  if (!data) return []
  const map = HIGHLIGHTS[props.kind]
  return Object.entries(map)
    .filter(([key]) => data[key] !== undefined && data[key] !== null && data[key] !== '')
    .map(([key, label]) => ({ label, value: render(data[key]) }))
})

/** 摘要没覆盖到的字段数量，提示用户展开原文才是完整的。 */
const extraCount = computed(() => {
  const data = parsed.value
  if (!data) return 0
  const known = new Set(Object.keys(HIGHLIGHTS[props.kind]))
  return Object.keys(data).filter(k => !known.has(k)).length
})

const showRaw = ref(false)
</script>

<template>
  <div>
    <div class="flex items-center justify-between gap-2 mb-2">
      <h4 class="text-sm font-medium">{{ TITLES[kind] }}</h4>
      <UButton
        v-if="raw"
        size="xs"
        color="neutral"
        variant="link"
        class="px-0"
        @click="showRaw = !showRaw"
      >
        {{ showRaw ? '收起原始 JSON' : `原始 JSON${extraCount ? `（还有 ${extraCount} 个字段）` : ''}` }}
      </UButton>
    </div>

    <p v-if="!raw" class="text-sm text-dimmed">本次调用没有记录该快照</p>

    <RxKeyValueList
      v-else-if="highlights.length"
      :items="highlights.map(h => ({ label: h.label, value: h.value }))"
    />

    <p v-else class="text-sm text-muted">快照存在但没有可摘要的已知字段，请查看原始 JSON。</p>

    <div v-if="showRaw" class="mt-2">
      <RxJsonViewer :value="raw" max-height="18rem" />
    </div>
  </div>
</template>
