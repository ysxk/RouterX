<script setup lang="ts">
import type { AlertEventInfo, AlertDeliveryOutboxInfo, ApiResponse, AlertDeliveryReplayResult } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatDateTime, formatRelativeTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '告警',
  section: 'diagnose',
  level: 'L2'
})

/** docs/CONSOLE.md §8 目标能力：告警状态 + 投递结果 + 可重放。 */
const { apiPost } = useApi()
const toast = useToast()

const tab = ref<'events' | 'deliveries'>('events')

type AlertFilters = { severity?: string, status?: string, type?: string }

const events = usePaginatedList<AlertEventInfo, AlertFilters>({
  url: '/v0/admin/alerts',
  filters: { severity: undefined, status: undefined, type: undefined }
})

const deliveries = usePaginatedList<AlertDeliveryOutboxInfo, { status?: string, target?: string }>({
  url: '/v0/admin/alerts/deliveries',
  filters: { status: undefined, target: undefined },
  syncQuery: false,
  immediate: false
})

const SEVERITY_LABELS: Record<string, string> = { critical: '严重', warning: '警告', info: '提示' }
const SEVERITY_COLORS: Record<string, 'error' | 'warning' | 'info'> = {
  critical: 'error', warning: 'warning', info: 'info'
}

const eventFilterFields: RxFilterField[] = [
  {
    key: 'severity',
    label: '级别',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      ...Object.entries(SEVERITY_LABELS).map(([value, label]) => ({ label, value }))
    ]
  },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      { label: '待处理', value: 'open' },
      { label: '已确认', value: 'acknowledged' }
    ]
  },
  { key: 'type', label: '类型', type: 'text', advanced: true }
]

const eventColumns = [
  { key: 'created_at', label: '时间' },
  { key: 'severity', label: '级别' },
  { key: 'title', label: '内容' },
  { key: 'resource', label: '关联资源' },
  { key: 'status', label: '状态' },
  { key: 'actions', label: '操作' }
]

const deliveryColumns = [
  { key: 'alert_id', label: '告警 ID' },
  { key: 'target', label: '投递目标' },
  { key: 'status', label: '状态' },
  { key: 'attempts', label: '尝试次数', class: 'text-right' },
  { key: 'last_error', label: '最近错误' }
]

const replaying = ref(false)

async function ack(alert: AlertEventInfo) {
  await apiPost(`/v0/admin/alerts/${alert.id}/ack`)
  toast.add({ title: '已确认', description: '该告警已标记为处理中', color: 'success' })
  await events.refresh()
}

async function replayFailed() {
  replaying.value = true
  try {
    const res = await apiPost<ApiResponse<AlertDeliveryReplayResult>>(
      '/v0/admin/alerts/deliveries/replay?limit=50'
    )
    toast.add({
      title: '已触发重放',
      description: `重新投递了 ${res.data?.replayed ?? 0} 条`,
      color: 'success'
    })
    await deliveries.refresh()
  } catch {
    // useApi 已 toast
  } finally {
    replaying.value = false
  }
}

// 切到投递 tab 时才加载，避免进页面就发两个请求
watch(tab, (value) => {
  if (value === 'deliveries') void deliveries.refresh()
})
</script>

<template>
  <div>
    <RxPageHeader description="告警来自通道熔断、额度异常和支付回调等事件。投递失败的通知可以重放。">
      <template #actions>
        <UButton
          v-if="tab === 'deliveries'"
          icon="i-lucide-repeat"
          color="neutral"
          variant="ghost"
          size="sm"
          :loading="replaying"
          @click="replayFailed"
        >
          重放失败投递
        </UButton>
      </template>
    </RxPageHeader>

    <div class="flex gap-1 mb-4">
      <UButton
        :color="tab === 'events' ? 'primary' : 'neutral'"
        :variant="tab === 'events' ? 'subtle' : 'ghost'"
        size="sm"
        @click="tab = 'events'"
      >
        告警收件箱
      </UButton>
      <UButton
        :color="tab === 'deliveries' ? 'primary' : 'neutral'"
        :variant="tab === 'deliveries' ? 'subtle' : 'ghost'"
        size="sm"
        @click="tab = 'deliveries'"
      >
        投递记录
      </UButton>
    </div>

    <template v-if="tab === 'events'">
      <RxFilterBar
        v-model:filters="events.filters.value"
        :fields="eventFilterFields"
        :active="events.hasActiveFilters.value"
        @reset="events.resetFilters"
      />

      <RxDataTable
        v-model:page="events.page.value"
        :columns="eventColumns"
        :rows="events.items.value"
        :state="events.state.value"
        :error="events.error.value"
        :total="events.total.value"
        :page-size="events.pageSize.value"
        @retry="events.refresh"
      >
        <template #empty>
          <RxEmptyState
            icon="i-lucide-bell-off"
            title="没有告警"
            description="通道熔断、额度异常或支付回调失败时会在这里出现。"
            :action="{ label: '查看通道健康', to: '/admin/channels', icon: 'i-lucide-arrow-right' }"
          />
        </template>

        <template #created_at-cell="{ row }">
          <span class="text-xs whitespace-nowrap">{{ formatDateTime(row.original.created_at) }}</span>
        </template>

        <template #severity-cell="{ row }">
          <UBadge
            :color="SEVERITY_COLORS[row.original.severity ?? 'info'] ?? 'neutral'"
            variant="subtle"
          >
            {{ SEVERITY_LABELS[row.original.severity ?? 'info'] ?? row.original.severity }}
          </UBadge>
        </template>

        <template #title-cell="{ row }">
          <div class="max-w-md">
            <p class="text-sm font-medium">{{ row.original.title }}</p>
            <p v-if="row.original.message" class="text-xs text-muted break-words">
              {{ row.original.message }}
            </p>
            <p class="text-xs text-dimmed font-mono">{{ row.original.type }}</p>
          </div>
        </template>

        <template #resource-cell="{ row }">
          <span class="text-xs font-mono">
            {{ row.original.resource_type }}<span v-if="row.original.resource_id">#{{ row.original.resource_id }}</span>
          </span>
        </template>

        <template #status-cell="{ row }">
          <div>
            <UBadge :color="row.original.status === 'open' ? 'warning' : 'success'" variant="subtle">
              {{ row.original.status === 'open' ? '待处理' : '已确认' }}
            </UBadge>
            <p v-if="row.original.acked_at" class="text-xs text-muted mt-0.5">
              {{ formatRelativeTime(row.original.acked_at) }}
            </p>
          </div>
        </template>

        <template #actions-cell="{ row }">
          <UButton
            v-if="row.original.status === 'open'"
            size="xs"
            color="neutral"
            variant="ghost"
            @click="ack(row.original)"
          >
            确认
          </UButton>
        </template>
      </RxDataTable>
    </template>

    <template v-else>
      <RxDataTable
        v-model:page="deliveries.page.value"
        :columns="deliveryColumns"
        :rows="deliveries.items.value"
        :state="deliveries.state.value"
        :error="deliveries.error.value"
        :total="deliveries.total.value"
        :page-size="deliveries.pageSize.value"
        @retry="deliveries.refresh"
      >
        <template #empty>
          <RxEmptyState
            icon="i-lucide-send"
            title="没有投递记录"
            description="配置了 webhook、邮件或 IM 通知目标后，每次投递都会留下记录。"
            :action="{ label: '查看告警', icon: 'i-lucide-arrow-left' }"
            @action="tab = 'events'"
          />
        </template>

        <template #alert_id-cell="{ row }">
          <span class="font-mono text-xs">#{{ row.original.alert_id }}</span>
        </template>

        <template #target-cell="{ row }">
          <UBadge color="neutral" variant="subtle" size="sm">{{ row.original.target }}</UBadge>
        </template>

        <template #status-cell="{ row }">
          <UBadge
            :color="row.original.status === 'completed' ? 'success' : row.original.status === 'failed' ? 'error' : 'warning'"
            variant="subtle"
          >
            {{ row.original.status === 'completed' ? '已送达' : row.original.status === 'failed' ? '失败' : '待投递' }}
          </UBadge>
        </template>

        <template #attempts-cell="{ row }">
          <span class="tabular-nums">{{ row.original.attempts ?? 0 }}</span>
        </template>

        <template #last_error-cell="{ row }">
          <span class="text-xs text-muted break-all max-w-xs inline-block">
            {{ row.original.last_error || '--' }}
          </span>
        </template>
      </RxDataTable>
    </template>
  </div>
</template>
