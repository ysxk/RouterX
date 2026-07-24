<script setup lang="ts">
import type { ApiResponse, BillingStats, PaginatedResponse, LogEntry } from '~/types/api'
import { formatQuota, formatQuotaFine, formatCount } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '概览'
})

const auth = useAuthStore()
const { apiGet } = useApi()

const billing = ref<BillingStats | null>(null)
const recentLogs = ref<LogEntry[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)

// 账户剩余额度只在 /v0/user/self 上，billing 接口不返回它。
const remainingQuota = computed(() => auth.user?.quota ?? null)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    const [billingRes, logRes] = await Promise.all([
      apiGet<ApiResponse<BillingStats>>('/v0/user/billing', { silent: true }),
      apiGet<PaginatedResponse<LogEntry>>('/v0/user/log?page=1&page_size=5', { silent: true }),
      auth.refreshSelf()
    ])
    billing.value = billingRes.data
    recentLogs.value = logRes.data?.data || []
  } catch (err) {
    loadError.value = toErrorMessage(err, '概览加载失败')
  } finally {
    loading.value = false
  }
}

onMounted(load)

function statusLabel(status: number) {
  if (status === 1) return '成功'
  if (status === 2) return '失败'
  return '未知'
}

function statusColor(status: number) {
  if (status === 1) return 'success' as const
  if (status === 2) return 'error' as const
  return 'neutral' as const
}
</script>

<template>
  <div>
    <UAlert
      v-if="loadError"
      class="mb-6"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="概览加载失败"
      :description="loadError"
    >
      <template #actions>
        <UButton size="xs" color="error" variant="outline" @click="load">重试</UButton>
      </template>
    </UAlert>

    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-coins" class="size-8 text-primary shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">账户剩余额度</p>
            <p class="text-xl font-bold">{{ formatQuota(remainingQuota) }}</p>
          </div>
        </div>
      </UCard>
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-trending-down" class="size-8 text-warning shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">累计消耗额度</p>
            <p class="text-xl font-bold">{{ formatQuota(billing?.total_quota) }}</p>
          </div>
        </div>
      </UCard>
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-phone-call" class="size-8 text-success shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">累计调用次数</p>
            <p class="text-xl font-bold">{{ formatCount(billing?.call_count) }}</p>
          </div>
        </div>
      </UCard>
      <UCard>
        <div class="flex items-center gap-3">
          <UIcon name="i-lucide-user" class="size-8 text-info shrink-0" />
          <div class="min-w-0">
            <p class="text-sm text-muted">账户角色</p>
            <p class="text-xl font-bold">
              {{ auth.isSuperAdmin ? '超级管理员' : auth.isAdmin ? '管理员' : '用户' }}
            </p>
          </div>
        </div>
      </UCard>
    </div>

    <h2 class="text-lg font-semibold mb-4">最近调用</h2>
    <div class="overflow-x-auto rounded border border-default">
      <table class="min-w-full text-sm">
        <thead class="bg-elevated text-left text-muted">
          <tr>
            <th class="px-3 py-2 font-medium">模型</th>
            <th class="px-3 py-2 font-medium">输入 Token</th>
            <th class="px-3 py-2 font-medium">输出 Token</th>
            <th class="px-3 py-2 font-medium">消耗额度</th>
            <th class="px-3 py-2 font-medium">状态</th>
            <th class="px-3 py-2 font-medium">时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="log in recentLogs" :key="log.id" class="border-t border-default">
            <td class="px-3 py-2">{{ log.model }}</td>
            <td class="px-3 py-2">{{ formatCount(log.prompt_tokens) }}</td>
            <td class="px-3 py-2">{{ formatCount(log.completion_tokens) }}</td>
            <td class="px-3 py-2">{{ formatQuotaFine(log.quota_used) }}</td>
            <td class="px-3 py-2">
              <UBadge :color="statusColor(log.status)" variant="subtle">
                {{ statusLabel(log.status) }}
              </UBadge>
            </td>
            <td class="px-3 py-2">{{ formatDateTime(log.created_at) }}</td>
          </tr>
          <tr v-if="loading">
            <td colspan="6" class="px-3 py-8 text-center text-muted">加载中...</td>
          </tr>
          <tr v-else-if="recentLogs.length === 0">
            <td colspan="6" class="px-3 py-10 text-center">
              <p class="text-muted mb-3">还没有产生模型调用</p>
              <UButton to="/dashboard/tokens" size="sm" icon="i-lucide-key">
                创建 API Key 开始调用
              </UButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
