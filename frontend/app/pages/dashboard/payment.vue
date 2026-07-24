<script setup lang="ts">
import type { ApiResponse, PaymentProductInfo, PaymentOrderInfo } from '~/types/api'
import { useResource } from '~/composables/useResource'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota } from '~/utils/quota'
import { formatDateTime, formatRelativeTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '充值下单',
  section: 'mine',
  level: 'L3'
})

/**
 * docs/CONSOLE.md §7 支付订单。
 *
 * 下单只提交 product_id —— 金额和额度都由服务端按商品配置决定。
 * 订单创建后是 pending，只有签名校验通过的 provider 回调才会真正入账，
 * 所以页面上不能把「跳转支付」当成「已到账」。
 */
const auth = useAuthStore()
const { apiPost } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const products = useResource<PaymentProductInfo[]>('/v0/user/payment/products')

const orders = usePaginatedList<PaymentOrderInfo>({
  url: '/v0/user/payment/orders',
  pageSize: 10,
  syncQuery: false
})

const STATUS_LABELS: Record<string, string> = {
  pending: '待支付',
  paid: '已支付',
  failed: '支付失败',
  closed: '已关闭'
}

const STATUS_COLORS: Record<string, 'warning' | 'success' | 'error' | 'neutral'> = {
  pending: 'warning',
  paid: 'success',
  failed: 'error',
  closed: 'neutral'
}

const orderColumns = [
  { key: 'order_no', label: '订单号' },
  { key: 'product', label: '商品' },
  { key: 'amount', label: '金额', class: 'text-right' },
  { key: 'quota', label: '额度', class: 'text-right' },
  { key: 'status', label: '状态' },
  { key: 'actions', label: '操作' }
]

const creatingProductId = ref<string | null>(null)

/** 支付渠道由后端 settings 决定；这里先固定 stripe，后续可从 settings 读。 */
const provider = ref('stripe')

async function order(product: PaymentProductInfo) {
  if (!product.product_id) return
  creatingProductId.value = product.product_id
  try {
    const res = await apiPost<ApiResponse<PaymentOrderInfo>>('/v0/user/payment/orders', {
      provider: provider.value,
      product_id: product.product_id,
      return_url: import.meta.client ? `${window.location.origin}/dashboard/payment` : undefined
    })
    const checkoutUrl = res.data?.checkout_url
    await orders.refresh()
    if (checkoutUrl) {
      toast.add({
        title: '订单已创建',
        description: '正在打开支付页面。支付完成后额度由回调入账，可能有短暂延迟。',
        color: 'success'
      })
      window.open(checkoutUrl, '_blank', 'noopener')
    } else {
      toast.add({
        title: '订单已创建',
        description: '未返回支付链接，请在下方订单列表中继续操作。',
        color: 'info'
      })
    }
  } catch {
    // useApi 已 toast
  } finally {
    creatingProductId.value = null
  }
}

async function cancel(o: PaymentOrderInfo) {
  const ok = await confirm({
    title: `取消订单 ${o.order_no}？`,
    description: '取消后需要重新下单。已经支付但尚未入账的订单请勿取消。',
    confirmLabel: '取消订单',
    color: 'warning'
  })
  if (!ok) return
  await apiPost(`/v0/user/payment/orders/${o.order_no}/cancel`)
  toast.add({ title: '已取消', description: '订单已关闭', color: 'success' })
  await orders.refresh()
}

async function refreshAll() {
  await Promise.all([orders.refresh(), auth.refreshSelf()])
}

const productList = computed(() => products.data.value ?? [])

const productsState = computed(() => {
  if (products.state.value !== 'ready') return products.state.value
  return productList.value.length ? 'ready' : 'empty'
})
</script>

<template>
  <div>
    <RxPageHeader description="支付成功后额度由渠道回调入账，可能比支付完成晚几秒。重复回调不会重复入账。">
      <template #actions>
        <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" @click="refreshAll">
          刷新
        </UButton>
      </template>
    </RxPageHeader>

    <UCard class="mb-6">
      <div class="flex items-center gap-3">
        <UIcon name="i-lucide-wallet" class="size-8 text-primary shrink-0" />
        <div>
          <p class="text-sm text-muted">当前余额</p>
          <p class="text-2xl font-bold">{{ formatQuota(auth.user?.quota) }}</p>
        </div>
      </div>
    </UCard>

    <h2 class="text-base font-semibold mb-3">可购商品</h2>

    <RxStateSection :state="productsState" :error="products.error.value" @retry="products.refresh">
      <template #empty>
        <RxEmptyState
          icon="i-lucide-credit-card"
          title="尚未配置支付商品"
          description="支付是可选能力。也可以向管理员索要充值码，或请管理员直接调整额度。"
          :action="{ label: '去兑换充值码', to: '/dashboard/quota', icon: 'i-lucide-ticket' }"
        />
      </template>

      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
        <UCard v-for="product in productList" :key="product.product_id">
          <div class="space-y-3">
            <div>
              <p class="font-semibold">{{ product.name }}</p>
              <p class="text-xs text-muted font-mono">{{ product.product_id }}</p>
            </div>

            <div class="flex items-baseline gap-1">
              <span class="text-2xl font-bold">{{ product.amount }}</span>
              <span class="text-sm text-muted">{{ product.currency }}</span>
            </div>

            <RxKeyValueList
              :items="[
                { label: '到账额度', value: formatQuota(product.quota) },
                ...((product.bonus_quota ?? 0) > 0
                  ? [{ label: '其中赠送', value: formatQuota(product.bonus_quota) }]
                  : [])
              ]"
            />

            <UButton
              block
              :loading="creatingProductId === product.product_id"
              icon="i-lucide-shopping-cart"
              @click="order(product)"
            >
              购买
            </UButton>
          </div>
        </UCard>
      </div>
    </RxStateSection>

    <h2 class="text-base font-semibold mb-3">我的订单</h2>

    <RxDataTable
      v-model:page="orders.page.value"
      :columns="orderColumns"
      :rows="orders.items.value"
      :state="orders.state.value"
      :error="orders.error.value"
      :total="orders.total.value"
      :page-size="orders.pageSize.value"
      @retry="orders.refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-receipt-text"
          title="还没有订单"
          description="购买后订单会出现在这里，可以查看支付状态和到账额度。"
          :action="{ label: '查看额度流水', to: '/dashboard/quota', icon: 'i-lucide-arrow-right' }"
        />
      </template>

      <template #order_no-cell="{ row }">
        <div class="flex items-center gap-1">
          <span class="font-mono text-xs">{{ row.original.order_no }}</span>
          <RxCopyButton :value="row.original.order_no" icon-only size="xs" />
        </div>
        <p class="text-xs text-muted">{{ formatDateTime(row.original.created_at) }}</p>
      </template>

      <template #product-cell="{ row }">
        <span class="text-xs font-mono">{{ row.original.product_id }}</span>
        <p class="text-xs text-muted">{{ row.original.provider }}</p>
      </template>

      <template #amount-cell="{ row }">
        <span class="tabular-nums">{{ row.original.amount }} {{ row.original.currency }}</span>
      </template>

      <template #quota-cell="{ row }">
        <span class="tabular-nums">{{ formatQuota(row.original.quota) }}</span>
      </template>

      <template #status-cell="{ row }">
        <div class="flex flex-col gap-1">
          <UBadge
            :color="STATUS_COLORS[row.original.status ?? 'pending'] ?? 'neutral'"
            variant="subtle"
            class="w-fit"
          >
            {{ STATUS_LABELS[row.original.status ?? 'pending'] ?? row.original.status }}
          </UBadge>
          <span v-if="row.original.paid_at" class="text-xs text-muted">
            {{ formatRelativeTime(row.original.paid_at) }}支付
          </span>
          <span v-else-if="row.original.expires_at" class="text-xs text-dimmed">
            {{ formatRelativeTime(row.original.expires_at) }}过期
          </span>
        </div>
      </template>

      <template #actions-cell="{ row }">
        <div v-if="row.original.status === 'pending'" class="flex flex-wrap gap-1">
          <UButton
            v-if="row.original.checkout_url"
            size="xs"
            variant="ghost"
            :to="row.original.checkout_url"
            target="_blank"
          >
            继续支付
          </UButton>
          <UButton size="xs" color="warning" variant="ghost" @click="cancel(row.original)">
            取消
          </UButton>
        </div>
        <span v-else class="text-xs text-dimmed">—</span>
      </template>
    </RxDataTable>
  </div>
</template>
