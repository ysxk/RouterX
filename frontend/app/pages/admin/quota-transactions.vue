<script setup lang="ts">
import type { QuotaTransactionInfo } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota, parseQuotaInput } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '额度流水',
  section: 'operate',
  level: 'L3'
})

/**
 * docs/CONSOLE.md §7 人工修正：原因、操作者、前后额度都必须可审计。
 * 人工补账走 POST /v0/admin/payment/adjustments，带幂等键。
 */
const { apiPost } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

type TxFilters = { user_id?: number, type?: string, source_type?: string, start_time?: string, end_time?: string }

const list = usePaginatedList<QuotaTransactionInfo, TxFilters>({
  url: '/v0/admin/quota-transactions',
  filters: {
    user_id: undefined,
    type: undefined,
    source_type: undefined,
    start_time: undefined,
    end_time: undefined
  },
  numericFilters: ['user_id']
})
const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const TYPE_LABELS: Record<string, string> = {
  payment_grant: '支付入账',
  redem_redeem: '充值码兑换',
  admin_adjust: '管理员调整',
  manual_credit: '人工增加',
  manual_debit: '人工扣减'
}

const filterFields: RxFilterField[] = [
  { key: 'user_id', label: '用户 ID', type: 'number' },
  {
    key: 'type',
    label: '类型',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      ...Object.entries(TYPE_LABELS).map(([value, label]) => ({ label, value }))
    ]
  },
  { key: 'source_type', label: '来源类型', type: 'text', advanced: true }
]

const columns = [
  { key: 'created_at', label: '时间' },
  { key: 'user_id', label: '用户' },
  { key: 'type', label: '类型' },
  { key: 'amount', label: '变动', class: 'text-right' },
  { key: 'balance', label: '前后余额', class: 'text-right' },
  { key: 'actor', label: '操作者 / 原因' }
]

const showAdjust = ref(false)
const adjusting = ref(false)
const adjustForm = reactive({
  user_id: undefined as number | undefined,
  amountText: '',
  reason: '',
  order_no: ''
})

function applyRange(range: { start_time?: string, end_time?: string }) {
  filters.value = { ...filters.value, ...range }
}

async function submitAdjustment() {
  const amount = parseQuotaInput(adjustForm.amountText)
  if (!adjustForm.user_id || amount === 0) {
    toast.add({ title: '提示', description: '请填写用户 ID 和非零金额', color: 'warning' })
    return
  }
  if (!adjustForm.reason.trim()) {
    toast.add({ title: '提示', description: '人工调整必须填写原因，它会进审计', color: 'warning' })
    return
  }

  const ok = await confirm({
    title: '确认人工调整额度？',
    description: `将为用户 #${adjustForm.user_id} ${amount > 0 ? '增加' : '扣减'} ${formatQuota(Math.abs(amount))} 额度。`,
    consequences: [
      '这条调整会写入额度流水和管理审计，无法撤销',
      '原因会被记录，供后续对账追溯'
    ],
    confirmLabel: '确认调整',
    color: 'warning'
  })
  if (!ok) return

  adjusting.value = true
  try {
    // 幂等键用「用户+金额+原因」派生，避免误触重复入账。
    const idempotencyKey = `manual-${adjustForm.user_id}-${amount}-${adjustForm.reason.trim()}`
    await apiPost('/v0/admin/payment/adjustments', {
      user_id: adjustForm.user_id,
      amount,
      reason: adjustForm.reason.trim(),
      order_no: adjustForm.order_no || undefined,
      idempotency_key: idempotencyKey
    })
    toast.add({ title: '已调整', description: '额度变动已入账并写入审计', color: 'success' })
    showAdjust.value = false
    adjustForm.amountText = ''
    adjustForm.reason = ''
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    adjusting.value = false
  }
}
</script>

<template>
  <div>
    <RxPageHeader description="全站额度变动记录。人工调整必须填原因，会同时写入流水和管理审计。">
      <template #actions>
        <UButton icon="i-lucide-pencil-line" color="warning" @click="showAdjust = true">
          人工调整额度
        </UButton>
      </template>
    </RxPageHeader>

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
      @retry="refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-receipt"
          title="还没有额度变动"
          description="用户充值、兑换充值码或管理员调整额度后，这里会留下可对账的流水。"
          :action="{ label: '发放充值码', to: '/admin/redeem', icon: 'i-lucide-arrow-right' }"
        />
      </template>

      <template #created_at-cell="{ row }">
        <span class="text-xs whitespace-nowrap">{{ formatDateTime(row.original.created_at) }}</span>
      </template>

      <template #user_id-cell="{ row }">
        <span class="font-mono text-xs">#{{ row.original.user_id }}</span>
      </template>

      <template #type-cell="{ row }">
        <UBadge color="neutral" variant="subtle" size="sm">
          {{ TYPE_LABELS[row.original.type ?? ''] ?? row.original.type ?? '--' }}
        </UBadge>
      </template>

      <template #amount-cell="{ row }">
        <span
          class="tabular-nums font-medium"
          :class="(row.original.amount ?? 0) >= 0 ? 'text-success' : 'text-error'"
        >
          {{ (row.original.amount ?? 0) >= 0 ? '+' : '' }}{{ formatQuota(row.original.amount) }}
        </span>
      </template>

      <template #balance-cell="{ row }">
        <span class="tabular-nums text-xs text-muted">
          {{ formatQuota(row.original.balance_before) }} → {{ formatQuota(row.original.balance_after) }}
        </span>
      </template>

      <template #actor-cell="{ row }">
        <div class="text-xs max-w-xs">
          <p v-if="row.original.actor_user_id">操作者 #{{ row.original.actor_user_id }}</p>
          <p v-else class="text-muted">系统</p>
          <p v-if="row.original.reason" class="text-muted break-words">{{ row.original.reason }}</p>
          <p v-if="row.original.request_id" class="text-dimmed font-mono">{{ row.original.request_id }}</p>
        </div>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showAdjust"
      title="人工调整额度"
      submit-label="提交调整"
      :loading="adjusting"
      @submit="submitAdjustment"
    >
      <UFormField label="用户 ID" required>
        <UInput v-model.number="adjustForm.user_id" type="number" placeholder="在用户管理里查看" />
      </UFormField>
      <UFormField label="调整金额" required help="正数为增加，负数为扣减。单位与额度展示单位一致。">
        <UInput v-model="adjustForm.amountText" type="number" step="0.01" placeholder="如 10 或 -5" />
      </UFormField>
      <UFormField label="原因" required help="会写入额度流水和管理审计，供后续对账追溯。">
        <UInput v-model="adjustForm.reason" placeholder="如 补偿 2026-07-20 的计费异常" />
      </UFormField>
      <UFormField label="关联订单号" help="可选。补支付订单的账时填写。">
        <UInput v-model="adjustForm.order_no" placeholder="可选" />
      </UFormField>
    </RxFormModal>
  </div>
</template>
