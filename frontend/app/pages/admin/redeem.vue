<script setup lang="ts">
import type { ApiResponse, RedemCodeInfo } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota, parseQuotaInput } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '充值码',
  section: 'operate',
  level: 'L3'
})

/** docs/CONSOLE.md §7：充值码要能创建、发放、核销、设额度和过期，并且可审计。 */
const { apiPost, apiPatch } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

type RedeemFilters = { status?: number, keyword?: string, batch_no?: string }

const list = usePaginatedList<RedemCodeInfo, RedeemFilters>({
  url: '/v0/admin/redem',
  filters: { status: undefined, keyword: undefined, batch_no: undefined },
  numericFilters: ['status']
})
const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const STATUS_LABELS: Record<number, string> = { 0: '已禁用', 1: '未使用', 2: '已使用' }
const STATUS_COLORS: Record<number, 'neutral' | 'success' | 'info'> = { 0: 'neutral', 1: 'success', 2: 'info' }

const filterFields: RxFilterField[] = [
  { key: 'keyword', label: '搜索', type: 'text', placeholder: '码或备注' },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      { label: '未使用', value: 1 },
      { label: '已使用', value: 2 },
      { label: '已禁用', value: 0 }
    ]
  },
  { key: 'batch_no', label: '批次号', type: 'text', advanced: true }
]

const columns = [
  { key: 'code', label: '充值码' },
  { key: 'quota', label: '面额', class: 'text-right' },
  { key: 'status', label: '状态' },
  { key: 'batch_no', label: '批次' },
  { key: 'used', label: '使用情况' },
  { key: 'actions', label: '操作' }
]

const showCreate = ref(false)
const creating = ref(false)
const createForm = reactive({
  quotaText: '10',
  count: 10,
  batch_no: '',
  note: ''
})

/** 新生成的码只在这里列一次，关掉就只能从列表看脱敏后的记录。 */
const generated = ref<string[]>([])
const showGenerated = ref(false)

async function create() {
  const quota = parseQuotaInput(createForm.quotaText)
  if (quota <= 0) {
    toast.add({ title: '提示', description: '面额必须大于 0', color: 'warning' })
    return
  }
  creating.value = true
  try {
    const res = await apiPost<ApiResponse<RedemCodeInfo[]>>('/v0/admin/redem', {
      quota,
      count: createForm.count,
      batch_no: createForm.batch_no || undefined,
      note: createForm.note || undefined
    })
    const codes = (res.data ?? []).map(c => c.code).filter((c): c is string => !!c)
    showCreate.value = false
    if (codes.length) {
      generated.value = codes
      showGenerated.value = true
    }
    toast.add({ title: '已生成', description: `创建了 ${codes.length} 个充值码`, color: 'success' })
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    creating.value = false
  }
}

async function disable(code: RedemCodeInfo) {
  const ok = await confirm({
    title: '禁用这个充值码？',
    description: `${code.code} 禁用后不能再被兑换。`,
    confirmLabel: '禁用',
    color: 'warning'
  })
  if (!ok) return
  await apiPatch(`/v0/admin/redem/${code.id}/disable`)
  toast.add({ title: '已禁用', description: '该充值码不再可用', color: 'success' })
  await refresh()
}

const generatedText = computed(() => generated.value.join('\n'))
</script>

<template>
  <div>
    <RxPageHeader description="充值码是不依赖支付渠道的额度发放方式。兑换是幂等的，同一个码重复提交不会重复入账。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="showCreate = true">生成充值码</UButton>
      </template>
    </RxPageHeader>

    <RxFilterBar
      v-model:filters="filters"
      :fields="filterFields"
      :active="hasActiveFilters"
      @reset="resetFilters"
    />

    <RxDataTable
      v-model:page="page"
      :columns="columns"
      :rows="items"
      :state="state"
      :error="error"
      :total="total"
      :page-size="pageSize"
      @retry="refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-ticket-percent"
          title="还没有充值码"
          description="可以批量生成一批码线下发放，用户在「额度与充值码」页面兑换。"
          :action="{ label: '生成充值码', icon: 'i-lucide-plus' }"
          @action="showCreate = true"
        />
      </template>

      <template #code-cell="{ row }">
        <div class="flex items-center gap-1">
          <span class="font-mono text-xs">{{ row.original.code }}</span>
          <RxCopyButton :value="row.original.code ?? ''" icon-only size="xs" />
        </div>
      </template>

      <template #quota-cell="{ row }">
        <span class="tabular-nums">{{ formatQuota(row.original.quota) }}</span>
      </template>

      <template #status-cell="{ row }">
        <UBadge
          :color="STATUS_COLORS[row.original.status ?? 1] ?? 'neutral'"
          variant="subtle"
        >
          {{ STATUS_LABELS[row.original.status ?? 1] ?? '未知' }}
        </UBadge>
      </template>

      <template #batch_no-cell="{ row }">
        <div class="text-xs">
          <p class="font-mono">{{ row.original.batch_no || '--' }}</p>
          <p v-if="row.original.note" class="text-muted">{{ row.original.note }}</p>
        </div>
      </template>

      <template #used-cell="{ row }">
        <div class="text-xs">
          <p v-if="row.original.used_by">用户 #{{ row.original.used_by }}</p>
          <p v-else class="text-muted">未兑换</p>
          <p v-if="row.original.used_at" class="text-muted">{{ formatDateTime(row.original.used_at) }}</p>
        </div>
      </template>

      <template #actions-cell="{ row }">
        <UButton
          v-if="row.original.status === 1"
          size="xs"
          color="warning"
          variant="ghost"
          @click="disable(row.original)"
        >
          禁用
        </UButton>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showCreate"
      title="生成充值码"
      submit-label="生成"
      :loading="creating"
      @submit="create"
    >
      <UFormField label="单个面额" required>
        <UInput v-model="createForm.quotaText" type="number" step="0.01" min="0" />
      </UFormField>
      <UFormField label="生成数量" required>
        <UInput v-model.number="createForm.count" type="number" min="1" max="1000" />
      </UFormField>
      <UFormField label="批次号" help="便于按批次追踪发放和核销。">
        <UInput v-model="createForm.batch_no" placeholder="可选，如 2026-Q3-promo" />
      </UFormField>
      <UFormField label="备注">
        <UInput v-model="createForm.note" placeholder="可选" />
      </UFormField>
    </RxFormModal>

    <UModal v-model:open="showGenerated" title="新生成的充值码">
      <template #body>
        <div class="space-y-3">
          <UAlert
            color="warning"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            description="请立即复制保存。关闭后仍可在列表中查看，但建议现在就导出发放。"
          />
          <div class="flex justify-end">
            <RxCopyButton :value="generatedText" label="复制全部" size="sm" variant="outline" />
          </div>
          <pre class="text-xs font-mono bg-elevated rounded p-3 max-h-72 overflow-auto">{{ generatedText }}</pre>
        </div>
      </template>
    </UModal>
  </div>
</template>
