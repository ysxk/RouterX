<script setup lang="ts">
import { getErrorEntry, errorSourceLabel, tristateLabel } from '~/utils/errorCatalog'
import { getRunbook, runbookDocUrl } from '~/utils/runbooks'

/**
 * 把一个稳定错误码翻译成「发生了什么 / 下一步 / 对应 Runbook」。
 * 未知 code 原样回显，不用文案掩盖真实情况（docs/CONSOLE.md §6）。
 */
const props = defineProps<{
  code?: string
  errorSource?: string
  upstreamStatus?: number
  requestId?: string
  errorMsg?: string
  /** 紧凑模式：表格单元格里只显示徽章。 */
  compact?: boolean
}>()

const entry = computed(() => getErrorEntry(props.code))
const runbook = computed(() => getRunbook(entry.value?.runbook))
const expanded = ref(false)
</script>

<template>
  <div v-if="code || errorMsg">
    <div class="flex flex-wrap items-center gap-1.5">
      <UBadge v-if="code" color="error" variant="subtle" class="font-mono text-xs">
        {{ code }}
      </UBadge>
      <UBadge v-if="errorSource" color="neutral" variant="outline" size="sm">
        {{ errorSourceLabel(errorSource) }}
      </UBadge>
      <UBadge v-if="upstreamStatus" color="neutral" variant="outline" size="sm">
        上游 {{ upstreamStatus }}
      </UBadge>
      <UButton
        v-if="!compact && (entry || runbook)"
        size="xs"
        color="neutral"
        variant="link"
        class="px-0"
        @click="expanded = !expanded"
      >
        {{ expanded ? '收起' : '怎么办？' }}
      </UButton>
    </div>

    <p v-if="!compact && entry" class="text-sm mt-1">{{ entry.title }} —— {{ entry.explain }}</p>
    <p v-else-if="!compact && errorMsg" class="text-sm text-muted mt-1">{{ errorMsg }}</p>

    <div v-if="expanded" class="mt-2 rounded border border-default p-3 space-y-2">
      <p v-if="entry" class="text-sm font-medium">下一步：{{ entry.nextStep }}</p>

      <div v-if="entry" class="flex flex-wrap gap-3 text-xs text-muted">
        <span>已调用上游：{{ tristateLabel(entry.calledUpstream) }}</span>
        <span>是否扣费：{{ tristateLabel(entry.charged) }}</span>
        <span>{{ entry.retryable ? '可保守重试' : '不建议重试' }}</span>
      </div>

      <p v-if="errorMsg" class="text-xs text-muted break-all">{{ errorMsg }}</p>

      <div v-if="requestId" class="flex items-center gap-2 text-xs">
        <span class="text-muted font-mono">request_id: {{ requestId }}</span>
        <RxCopyButton :value="requestId" icon-only size="xs" />
      </div>

      <div v-if="runbook">
        <p class="text-sm font-medium mb-1">{{ runbook.id }} · {{ runbook.title }}</p>
        <ol class="list-decimal list-inside space-y-1 text-sm text-muted">
          <li v-for="(step, i) in runbook.steps" :key="i">{{ step }}</li>
        </ol>
        <ULink :to="runbookDocUrl(runbook.id)" target="_blank" class="text-xs mt-1 inline-block">
          完整 Runbook
        </ULink>
      </div>
    </div>
  </div>
</template>
