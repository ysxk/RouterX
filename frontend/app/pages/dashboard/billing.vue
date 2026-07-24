<script setup lang="ts">
import type { ApiResponse, BillingStats } from '~/types/api'
import { formatQuota, formatCount } from '~/utils/quota'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '账单'
})

const auth = useAuthStore()
const { apiGet } = useApi()

const billing = ref<BillingStats | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

// 账户剩余额度不在 billing 接口里，它在 /v0/user/self 的 quota 字段上。
const remainingQuota = computed(() => auth.user?.quota ?? null)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    const [res] = await Promise.all([
      apiGet<ApiResponse<BillingStats>>('/v0/user/billing', { silent: true }),
      auth.refreshSelf()
    ])
    billing.value = res.data
  } catch (err) {
    loadError.value = toErrorMessage(err, '账单加载失败')
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <UAlert
      v-if="loadError"
      class="mb-6"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="账单加载失败"
      :description="loadError"
    >
      <template #actions>
        <UButton size="xs" color="error" variant="outline" @click="load">重试</UButton>
      </template>
    </UAlert>

    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-wallet" class="size-8 text-primary shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">账户剩余额度</p>
            <p class="text-2xl font-bold">{{ formatQuota(remainingQuota) }}</p>
          </div>
        </div>
      </UCard>
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-trending-down" class="size-8 text-warning shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">累计消耗额度</p>
            <p class="text-2xl font-bold">{{ formatQuota(billing?.total_quota) }}</p>
          </div>
        </div>
      </UCard>
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-phone-call" class="size-8 text-info shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">累计调用次数</p>
            <p class="text-2xl font-bold">{{ formatCount(billing?.call_count) }}</p>
          </div>
        </div>
      </UCard>
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-hash" class="size-8 text-success shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">累计 Token</p>
            <p class="text-2xl font-bold">{{ formatCount(billing?.total_tokens) }}</p>
          </div>
        </div>
      </UCard>
    </div>

    <UCard>
      <template #header>
        <h2 class="font-semibold">用量明细</h2>
      </template>

      <div v-if="loading" class="text-center py-8 text-muted">加载中...</div>

      <dl v-else-if="billing" class="divide-y divide-default">
        <div class="flex justify-between py-3">
          <dt class="text-muted">账户剩余额度</dt>
          <dd class="font-semibold">{{ formatQuota(remainingQuota) }}</dd>
        </div>
        <div class="flex justify-between py-3">
          <dt class="text-muted">累计消耗额度</dt>
          <dd class="font-semibold">{{ formatQuota(billing.total_quota) }}</dd>
        </div>
        <div class="flex justify-between py-3">
          <dt class="text-muted">累计调用次数</dt>
          <dd class="font-semibold">{{ formatCount(billing.call_count) }}</dd>
        </div>
        <div class="flex justify-between py-3">
          <dt class="text-muted">累计 Token 数</dt>
          <dd class="font-semibold">{{ formatCount(billing.total_tokens) }}</dd>
        </div>
      </dl>

      <template #footer>
        <p class="text-xs text-muted">
          消耗额度、调用次数和 Token 数来自调用日志聚合；账户剩余额度来自账户资料。
          额度不足时可联系管理员调整或使用充值码。
        </p>
      </template>
    </UCard>
  </div>
</template>
