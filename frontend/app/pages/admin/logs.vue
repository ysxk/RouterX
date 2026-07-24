<script setup lang="ts">
import type { LogEntry } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { withQuery } from '~/utils/http'
import { formatQuotaFine, formatCount } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'
import { ERROR_SOURCE_LABELS } from '~/utils/errorCatalog'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '全局日志',
  section: 'manage',
  level: 'L1'
})

/**
 * docs/CONSOLE.md §5.4 / §8：管理员要能按 user、token、channel、model、status
 * 和时间筛选全局日志，并从错误码跳到对应 Runbook。
 */
type AdminLogFilters = {
  user_id?: number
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

const { apiDownload, apiDelete } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const list = usePaginatedList<LogEntry, AdminLogFilters>({
  url: '/v0/admin/log',
  filters: {
    user_id: undefined,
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
  numericFilters: ['user_id', 'status', 'token_id', 'channel_id', 'upstream_status']
})

const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const filterFields: RxFilterField[] = [
  { key: 'user_id', label: '用户 ID', type: 'number' },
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
  { key: 'token_id', label: 'Token ID', type: 'number', advanced: true },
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
  { key: 'user_id', label: '用户' },
  { key: 'model', label: '模型' },
  { key: 'channel_id', label: '通道' },
  { key: 'tokens', label: 'Token（入/出）' },
  { key: 'quota_used', label: '消耗', class: 'text-right' },
  { key: 'status', label: '状态' },
  { key: 'detail', label: '' }
]

const selected = ref<LogEntry | null>(null)
const showDetail = ref(false)
const exporting = ref(false)

function openDetail(log: LogEntry) {
  selected.value = log
  showDetail.value = true
}

function applyRange(range: { start_time?: string, end_time?: string }) {
  filters.value = { ...filters.value, ...range }
}

/** 导出遵循当前筛选条件，不是整表导出。 */
async function exportCsv() {
  exporting.value = true
  try {
    await apiDownload(
      withQuery('/v0/admin/log/export', { ...filters.value, limit: 10000 }),
      'routerx-logs.csv'
    )
  } catch {
    // useApi 已 toast
  } finally {
    exporting.value = false
  }
}

async function clearLogs() {
  const before = new Date()
  before.setDate(before.getDate() - 30)
  const beforeText = before.toISOString().slice(0, 10)

  const ok = await confirm({
    title: '清理历史日志？',
    description: `将删除 ${beforeText} 之前的全部调用日志。`,
    consequences: [
      '删除后无法恢复，这段区间的账单和用量将失去可追溯性',
      '正在排查的问题请先导出 CSV 再清理'
    ],
    confirmLabel: '确认清理',
    color: 'error',
    requireText: beforeText
  })
  if (!ok) return
  await apiDelete(`/v0/admin/log?before=${beforeText}`)
  toast.add({ title: '已清理', description: `${beforeText} 之前的日志已删除`, color: 'success' })
  await refresh()
}

function statusColor(status: number) {
  if (status === 1) return 'success' as const
  if (status === 2) return 'error' as const
  return 'neutral' as const
}
</script>

<template>
  <div>
    <RxPageHeader description="全站调用记录。点「详情」可以看到路由决策、计费快照和失败归因。" />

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
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-lucide-download"
          :loading="exporting"
          @click="exportCsv"
        >
          导出 CSV
        </UButton>
        <UButton size="sm" color="error" variant="ghost" icon="i-lucide-trash-2" @click="clearLogs">
          清理历史
        </UButton>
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
        <span class="whitespace-nowrap text-xs">{{ formatDateTime(row.original.created_at) }}</span>
      </template>

      <template #user_id-cell="{ row }">
        <span class="font-mono text-xs">{{ row.original.user_id ?? '--' }}</span>
      </template>

      <template #model-cell="{ row }">
        <span class="font-mono text-xs">{{ row.original.model }}</span>
      </template>

      <template #channel_id-cell="{ row }">
        <span class="font-mono text-xs">{{ row.original.channel_id ?? '--' }}</span>
      </template>

      <template #tokens-cell="{ row }">
        <span class="text-xs text-muted tabular-nums">
          {{ formatCount(row.original.prompt_tokens) }} / {{ formatCount(row.original.completion_tokens) }}
        </span>
      </template>

      <template #quota_used-cell="{ row }">
        <span class="tabular-nums text-xs">{{ formatQuotaFine(row.original.quota_used) }}</span>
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
