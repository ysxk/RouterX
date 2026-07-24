<script setup lang="ts">
import type { LogEntry } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatQuotaFine, formatCount } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'
import { ERROR_SOURCE_LABELS } from '~/utils/errorCatalog'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '调用日志',
  section: 'mine',
  level: 'L0'
})

/**
 * 后端 GET /v0/user/log 一直支持这些筛选，之前前端一个都没发过。
 * 用户要能自己回答「这次为什么失败」，先得能筛出那一条。
 */
type LogFilters = {
  model?: string
  status?: number
  token_id?: number
  channel_id?: number
  error_code?: string
  error_source?: string
  upstream_status?: number
  start_time?: string
  end_time?: string
}

const list = usePaginatedList<LogEntry, LogFilters>({
  url: '/v0/user/log',
  filters: {
    model: undefined,
    status: undefined,
    token_id: undefined,
    channel_id: undefined,
    error_code: undefined,
    error_source: undefined,
    upstream_status: undefined,
    start_time: undefined,
    end_time: undefined
  },
  numericFilters: ['status', 'token_id', 'channel_id', 'upstream_status']
})

const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const filterFields: RxFilterField[] = [
  { key: 'model', label: '模型', type: 'text', placeholder: '模型名' },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      { label: '成功', value: 1 },
      { label: '失败', value: 2 }
    ]
  },
  { key: 'token_id', label: 'Token ID', type: 'number', placeholder: '令牌 ID' },
  { key: 'channel_id', label: '通道 ID', type: 'number', advanced: true },
  { key: 'error_code', label: '错误码', type: 'text', placeholder: '如 no_available_channel', advanced: true },
  {
    key: 'error_source',
    label: '错误来源',
    type: 'select',
    advanced: true,
    options: [
      { label: '全部', value: undefined },
      ...Object.entries(ERROR_SOURCE_LABELS).map(([value, label]) => ({ label, value }))
    ]
  },
  { key: 'upstream_status', label: '上游状态码', type: 'number', advanced: true }
]

const columns = [
  { key: 'created_at', label: '时间' },
  { key: 'model', label: '模型' },
  { key: 'tokens', label: 'Token（入/出）' },
  { key: 'quota_used', label: '消耗额度', class: 'text-right' },
  { key: 'status', label: '状态' },
  { key: 'detail', label: '' }
]

const selected = ref<LogEntry | null>(null)
const showDetail = ref(false)

function openDetail(log: LogEntry) {
  selected.value = log
  showDetail.value = true
}

function applyRange(range: { start_time?: string, end_time?: string }) {
  filters.value = { ...filters.value, ...range }
}

function statusColor(status: number) {
  if (status === 1) return 'success' as const
  if (status === 2) return 'error' as const
  return 'neutral' as const
}
</script>

<template>
  <div>
    <RxPageHeader description="只显示当前账号自己的调用记录。点「详情」可以看到路由、计费和失败原因。" />

    <RxFilterBar
      v-model:filters="filters"
      :fields="filterFields"
      :active="hasActiveFilters"
      @reset="resetFilters"
    >
      <template #actions>
        <RxTimeRangePicker
          :model-value="{ start_time: filters.start_time, end_time: filters.end_time }"
          @update:model-value="applyRange"
        />
      </template>
    </RxFilterBar>

    <RxDataTable
      v-model:page="page"
      :columns="columns"
      :rows="items"
      :state="state"
      :error="error"
      :total="total"
      :page-size="pageSize"
      :empty="hasActiveFilters ? 'noResult' : 'noLog'"
      @retry="refresh"
    >
      <template #created_at-cell="{ row }">
        <span class="whitespace-nowrap">{{ formatDateTime(row.original.created_at) }}</span>
      </template>

      <template #model-cell="{ row }">
        <span class="font-mono text-xs">{{ row.original.model }}</span>
      </template>

      <template #tokens-cell="{ row }">
        <span class="text-xs text-muted tabular-nums">
          {{ formatCount(row.original.prompt_tokens) }} / {{ formatCount(row.original.completion_tokens) }}
        </span>
      </template>

      <template #quota_used-cell="{ row }">
        <span class="tabular-nums">{{ formatQuotaFine(row.original.quota_used) }}</span>
      </template>

      <template #status-cell="{ row }">
        <div class="flex flex-col gap-1">
          <UBadge :color="statusColor(row.original.status)" variant="subtle" class="w-fit">
            {{ row.original.status === 1 ? '成功' : row.original.status === 2 ? '失败' : '未知' }}
          </UBadge>
          <RxErrorHint
            v-if="row.original.error_code"
            compact
            :code="row.original.error_code"
            :error-source="row.original.error_source"
          />
        </div>
      </template>

      <template #detail-cell="{ row }">
        <UButton size="xs" color="neutral" variant="ghost" @click="openDetail(row.original)">
          详情
        </UButton>
      </template>
    </RxDataTable>

    <RxLogDetailPanel v-model:open="showDetail" :log="selected" />
  </div>
</template>
