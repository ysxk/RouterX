<script setup lang="ts">
import type { ApiResponse, QuotaTransactionInfo, RedeemCodeResult } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatQuota } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '额度与充值码',
  section: 'mine',
  level: 'L1'
})

/**
 * docs/CONSOLE.md §4 / §7：用户要能看到自己的额度流水，并兑换充值码。
 * 后端 /v0/user/quota-transactions 和 POST /v0/user/redem 一直存在，没有界面。
 */
const auth = useAuthStore()
const { apiPost } = useApi()
const toast = useToast()

type TxFilters = { type?: string, source_type?: string }

const list = usePaginatedList<QuotaTransactionInfo, TxFilters>({
  url: '/v0/user/quota-transactions',
  filters: { type: undefined, source_type: undefined }
})
const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const TYPE_LABELS: Record<string, string> = {
  payment_grant: '支付入账',
  redem_redeem: '充值码兑换',
  admin_adjust: '管理员调整',
  manual_credit: '人工增加',
  manual_debit: '人工扣减'
}

const SOURCE_LABELS: Record<string, string> = {
  payment_order: '支付订单',
  payment_event: '支付事件',
  redem_code: '充值码',
  admin_action: '管理操作'
}

const filterFields: RxFilterField[] = [
  {
    key: 'type',
    label: '类型',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      ...Object.entries(TYPE_LABELS).map(([value, label]) => ({ label, value }))
    ]
  },
  {
    key: 'source_type',
    label: '来源',
    type: 'select',
    advanced: true,
    options: [
      { label: '全部', value: undefined },
      ...Object.entries(SOURCE_LABELS).map(([value, label]) => ({ label, value }))
    ]
  }
]

const columns = [
  { key: 'created_at', label: '时间' },
  { key: 'type', label: '类型' },
  { key: 'amount', label: '变动', class: 'text-right' },
  { key: 'balance', label: '变动后余额', class: 'text-right' },
  { key: 'reason', label: '说明' }
]

const redeemCode = ref('')
const redeeming = ref(false)

async function redeem() {
  if (!redeemCode.value.trim()) return
  redeeming.value = true
  try {
    const res = await apiPost<ApiResponse<RedeemCodeResult>>('/v0/user/redem', {
      code: redeemCode.value.trim()
    })
    // 证据链：不只说「成功」，要给出到账额度和新余额
    toast.add({
      title: '兑换成功',
      description: `到账 ${formatQuota(res.data?.redeemed_quota)}，当前余额 ${formatQuota(res.data?.quota)}`,
      color: 'success'
    })
    redeemCode.value = ''
    await Promise.all([refresh(), auth.refreshSelf()])
  } catch {
    // useApi 已 toast
  } finally {
    redeeming.value = false
  }
}
</script>

<template>
  <div>
    <RxPageHeader description="额度流水记录每一次余额变动的来源和前后值，可与调用日志相互印证。" />

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-wallet" class="size-8 text-primary shrink-0" />
          <div>
            <p class="text-sm text-muted">当前余额</p>
            <p class="text-2xl font-bold">{{ formatQuota(auth.user?.quota) }}</p>
          </div>
        </div>
      </UCard>

      <UCard class="lg:col-span-2">
        <template #header>
          <h2 class="font-semibold">兑换充值码</h2>
        </template>
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="redeem">
          <UFormField label="充值码" class="flex-1 min-w-[14rem]">
            <UInput v-model="redeemCode" placeholder="输入充值码" autocomplete="off" />
          </UFormField>
          <UButton type="submit" :loading="redeeming" :disabled="!redeemCode.trim()" icon="i-lucide-ticket">
            兑换
          </UButton>
        </form>
        <p class="text-xs text-muted mt-2">
          兑换是幂等的：同一个码重复提交不会重复入账。兑换结果会出现在下方流水里。
        </p>
      </UCard>
    </div>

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
          icon="i-lucide-receipt"
          title="还没有额度变动记录"
          description="充值、兑换充值码或管理员调整额度后，这里会留下可追溯的流水。"
          :action="{ label: '查看账单用量', to: '/dashboard/billing', icon: 'i-lucide-arrow-right' }"
        />
      </template>

      <template #created_at-cell="{ row }">
        <span class="whitespace-nowrap text-xs">{{ formatDateTime(row.original.created_at) }}</span>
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

      <template #reason-cell="{ row }">
        <div class="text-xs">
          <p>{{ row.original.reason || '--' }}</p>
          <p v-if="row.original.source_type" class="text-muted">
            {{ SOURCE_LABELS[row.original.source_type] ?? row.original.source_type }}
            <span v-if="row.original.source_id" class="font-mono">#{{ row.original.source_id }}</span>
          </p>
        </div>
      </template>
    </RxDataTable>
  </div>
</template>
