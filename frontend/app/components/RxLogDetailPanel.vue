<script setup lang="ts">
import type { LogEntry } from '~/types/api'
import { USAGE_SOURCE_LABELS } from '~/types/api'
import { formatQuotaFine, formatCount } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'

/**
 * 单条调用的诊断抽屉 —— docs/CONSOLE.md §6 的落点。
 *
 * 不做成独立路由：后端没有 GET /log/:id，详情路由只能反过来翻列表。
 * 这里直接消费列表里已有的行对象；链接可分享性由 usePaginatedList 的
 * URL 同步保证（按 request_id 筛选即可定位到单行）。
 */
const props = defineProps<{ log: LogEntry | null }>()

const open = defineModel<boolean>('open', { default: false })

const succeeded = computed(() => props.log?.status === 1)

const summary = computed(() => {
  const log = props.log
  if (!log) return []
  return [
    { label: '时间', value: formatDateTime(log.created_at) },
    { label: '模型', value: log.model, mono: true },
    { label: '状态', value: log.status === 1 ? '成功' : log.status === 2 ? '失败' : '未知' },
    { label: '用户 ID', value: log.user_id },
    { label: 'Token ID', value: log.token_id ?? '--' },
    { label: '通道 ID', value: log.channel_id ?? '--' },
    { label: 'request_id', value: log.request_id ?? '--', mono: true, copyable: true },
    { label: '来源 IP', value: log.ip || '--', mono: true }
  ]
})

const usage = computed(() => {
  const log = props.log
  if (!log) return []
  return [
    { label: '输入 Token', value: formatCount(log.prompt_tokens) },
    { label: '输出 Token', value: formatCount(log.completion_tokens) },
    { label: '总 Token', value: formatCount(log.total_tokens) },
    { label: 'usage 来源', value: USAGE_SOURCE_LABELS[log.usage_source ?? ''] ?? log.usage_source ?? '未知' },
    { label: '消耗额度', value: formatQuotaFine(log.quota_used) }
  ]
})
</script>

<template>
  <USlideover v-model:open="open" title="调用详情" :ui="{ content: 'max-w-2xl w-full' }">
    <template #body>
      <div v-if="log" class="space-y-6">
        <section>
          <h3 class="text-sm font-semibold mb-2">概要</h3>
          <RxKeyValueList :items="summary" />
        </section>

        <section v-if="!succeeded">
          <h3 class="text-sm font-semibold mb-2">失败解释</h3>
          <RxErrorHint
            :code="log.error_code"
            :error-source="log.error_source"
            :upstream-status="log.upstream_status"
            :request-id="log.request_id ?? undefined"
            :error-msg="log.error_msg"
          />
          <p v-if="!log.error_code && !log.error_msg" class="text-sm text-dimmed">
            这条日志没有记录失败原因。
          </p>
        </section>

        <section>
          <h3 class="text-sm font-semibold mb-2">用量与计费</h3>
          <RxKeyValueList :items="usage" />
        </section>

        <USeparator />

        <RxSnapshotViewer kind="route" :raw="log.route_snapshot" />
        <RxSnapshotViewer kind="billing" :raw="log.billing_snapshot" />
        <RxSnapshotViewer kind="policy" :raw="log.policy_snapshot" />
        <RxSnapshotViewer kind="access_rule" :raw="log.access_rule_snapshot" />
        <RxSnapshotViewer kind="request" :raw="log.request_snapshot" />
        <RxSnapshotViewer v-if="log.usage_snapshot" kind="usage" :raw="log.usage_snapshot" />
        <RxSnapshotViewer v-if="log.error_snapshot" kind="error" :raw="log.error_snapshot" />
      </div>
    </template>
  </USlideover>
</template>
