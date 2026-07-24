<script setup lang="ts">
import type { AdminAuditLogInfo } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  // /v0/admin/audit 在后端挂在 RequireSuperAdmin 之后
  middleware: ['setup', 'auth', 'admin', 'superadmin'],
  title: '管理审计',
  section: 'system',
  level: 'L2'
})

/**
 * docs/CONSOLE.md §5.3 / §8：高风险动作必须进审计，并且能查。
 * result='denied' 的记录尤其重要 —— 它记录的是被拒绝的越权尝试。
 */
type AuditFilters = {
  action?: string
  resource_type?: string
  result?: string
  actor_user_id?: number
  start_time?: string
  end_time?: string
}

const list = usePaginatedList<AdminAuditLogInfo, AuditFilters>({
  url: '/v0/admin/audit',
  filters: {
    action: undefined,
    resource_type: undefined,
    result: undefined,
    actor_user_id: undefined,
    start_time: undefined,
    end_time: undefined
  },
  numericFilters: ['actor_user_id']
})

const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const RESULT_LABELS: Record<string, string> = {
  success: '成功',
  failed: '失败',
  denied: '被拒绝'
}

const RESULT_COLORS: Record<string, 'success' | 'error' | 'warning'> = {
  success: 'success',
  failed: 'error',
  denied: 'warning'
}

const filterFields: RxFilterField[] = [
  { key: 'action', label: '动作', type: 'text', placeholder: '如 setting.update' },
  { key: 'resource_type', label: '资源类型', type: 'text', placeholder: '如 setting / channel' },
  {
    key: 'result',
    label: '结果',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      ...Object.entries(RESULT_LABELS).map(([value, label]) => ({ label, value }))
    ]
  },
  { key: 'actor_user_id', label: '操作者 ID', type: 'number', advanced: true }
]

const columns = [
  { key: 'created_at', label: '时间' },
  { key: 'actor', label: '操作者' },
  { key: 'action', label: '动作' },
  { key: 'resource', label: '资源' },
  { key: 'result', label: '结果' },
  { key: 'change', label: '变更摘要' }
]

const ROLE_LABELS: Record<number, string> = { 0: '用户', 1: '管理员', 2: '超级管理员' }

function applyRange(range: { start_time?: string, end_time?: string }) {
  filters.value = { ...filters.value, ...range }
}
</script>

<template>
  <div>
    <RxPageHeader description="记录设置修改、账号管理、额度调整和密钥轮换等高风险操作。被拒绝的越权尝试同样会留痕。" />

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
      required-role="超级管理员"
      @retry="refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-file-clock"
          title="还没有审计记录"
          description="修改系统设置、管理管理员账号或调整用户额度后，这里会留下记录。"
          :action="{ label: '前往系统设置', to: '/admin/settings', icon: 'i-lucide-arrow-right' }"
        />
      </template>

      <template #created_at-cell="{ row }">
        <span class="whitespace-nowrap text-xs">{{ formatDateTime(row.original.created_at) }}</span>
      </template>

      <template #actor-cell="{ row }">
        <div class="text-xs">
          <p class="font-mono">#{{ row.original.actor_user_id ?? '--' }}</p>
          <p class="text-muted">{{ ROLE_LABELS[row.original.actor_role ?? -1] ?? '未知' }}</p>
        </div>
      </template>

      <template #action-cell="{ row }">
        <span class="font-mono text-xs">{{ row.original.action }}</span>
      </template>

      <template #resource-cell="{ row }">
        <span class="font-mono text-xs">
          {{ row.original.resource_type }}<span v-if="row.original.resource_id">#{{ row.original.resource_id }}</span>
        </span>
      </template>

      <template #result-cell="{ row }">
        <div class="flex flex-col gap-1">
          <UBadge
            :color="RESULT_COLORS[row.original.result ?? ''] ?? 'neutral'"
            variant="subtle"
            class="w-fit"
          >
            {{ RESULT_LABELS[row.original.result ?? ''] ?? row.original.result ?? '--' }}
          </UBadge>
          <RxErrorHint v-if="row.original.error_code" compact :code="row.original.error_code" />
        </div>
      </template>

      <template #change-cell="{ row }">
        <div class="text-xs max-w-xs">
          <p v-if="row.original.before_summary" class="text-muted break-all">
            前：{{ row.original.before_summary }}
          </p>
          <p v-if="row.original.after_summary" class="break-all">
            后：{{ row.original.after_summary }}
          </p>
          <p v-if="row.original.request_id" class="text-dimmed font-mono mt-0.5">
            {{ row.original.request_id }}
          </p>
        </div>
      </template>
    </RxDataTable>
  </div>
</template>
