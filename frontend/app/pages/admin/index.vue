<script setup lang="ts">
import type { ApiResponse, DashboardStats, LogEntry, PaginatedResponse, ChannelInfo } from '~/types/api'
import { formatQuota, formatCount } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'
import { describeDependencies, failedDependencies } from '~/utils/readiness'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '管理看板',
  section: 'manage',
  level: 'L1'
})

/**
 * docs/CONSOLE.md §5.1。
 *
 * 后端的 /v0/admin/dashboard 一直返回 ready / ready_status / dependencies
 * （internal/dto/setup.go），前端此前连类型都没声明。契约要求看板展示
 * 「/ready 和依赖状态目标字段」，也要求「看板不能成为唯一事实源」——
 * 所以每张卡都可下钻，并附最近失败表和通道健康。
 */
const { apiGet } = useApi()

const stats = ref<DashboardStats | null>(null)
const recentFailures = ref<LogEntry[]>([])
const channels = ref<ChannelInfo[]>([])
const loading = ref(true)

const dependencies = computed(() => describeDependencies(stats.value?.dependencies))
const failedDeps = computed(() => failedDependencies(stats.value?.dependencies))
const notReady = computed(() => stats.value?.ready === false)

/** 错误数最多的通道 —— 回答「哪个通道在拖后腿」。 */
const unhealthyChannels = computed(() =>
  [...channels.value]
    .filter(c => (c.error_count ?? 0) > 0 || (c.health_status && c.health_status !== 'healthy'))
    .sort((a, b) => (b.error_count ?? 0) - (a.error_count ?? 0))
    .slice(0, 5)
)

async function load() {
  loading.value = true
  try {
    await Promise.allSettled([
      apiGet<ApiResponse<DashboardStats>>('/v0/admin/dashboard', { silent: true })
        .then(res => { stats.value = res.data ?? null }),
      apiGet<PaginatedResponse<LogEntry>>('/v0/admin/log?status=2&page=1&page_size=8', { silent: true })
        .then(res => { recentFailures.value = res.data?.data ?? [] }),
      apiGet<PaginatedResponse<ChannelInfo>>('/v0/admin/channel?page=1&page_size=100', { silent: true })
        .then(res => { channels.value = res.data?.data ?? [] })
    ])
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <RxPageHeader description="所有汇总都能追溯到调用日志、账单事实或依赖状态 —— 点任意一张卡片下钻。">
      <template #actions>
        <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" size="sm" @click="load">
          刷新
        </UButton>
      </template>
    </RxPageHeader>

    <!-- 就绪状态先于统计数字：不就绪时数字本身也不可信 -->
    <RxStateBanner
      v-if="notReady"
      class="mb-6"
      state="blocked"
      title="服务未就绪"
      :description="`/ready 返回 ${stats?.ready_status || 'not_ready'}。以下依赖存在问题，需要先处理。`"
      :details="Object.fromEntries(failedDeps.map(d => [d.label, d.text]))"
      runbook="RB-001"
    />

    <div class="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-4 mb-6">
      <RxStatCard
        label="用户总数"
        :value="formatCount(stats?.user_count)"
        icon="i-lucide-users"
        color="text-info"
        to="/admin/users"
      />
      <RxStatCard
        label="通道总数"
        :value="formatCount(stats?.channel_count)"
        icon="i-lucide-network"
        color="text-primary"
        to="/admin/channels"
      />
      <RxStatCard
        label="可用通道"
        :value="formatCount(stats?.active_channel_count)"
        icon="i-lucide-activity"
        color="text-success"
        to="/admin/channels"
      />
      <RxStatCard
        label="令牌总数"
        :value="formatCount(stats?.token_count)"
        icon="i-lucide-key"
        color="text-warning"
      />
      <RxStatCard
        label="今日调用"
        :value="formatCount(stats?.today_call_count)"
        icon="i-lucide-phone-call"
        color="text-info"
        to="/admin/logs"
      />
      <RxStatCard
        label="今日消耗"
        :value="formatQuota(stats?.today_quota_used)"
        icon="i-lucide-coins"
        color="text-error"
        to="/admin/logs"
      />
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <UCard>
        <template #header>
          <div class="flex items-center justify-between">
            <h2 class="font-semibold">依赖状态</h2>
            <UBadge :color="notReady ? 'error' : 'success'" variant="subtle">
              {{ stats?.ready_status || (loading ? '查询中' : '未知') }}
            </UBadge>
          </div>
        </template>
        <div v-if="dependencies.length" class="divide-y divide-default">
          <div
            v-for="dep in dependencies"
            :key="dep.key"
            class="flex items-center justify-between py-2 first:pt-0 last:pb-0"
          >
            <span class="text-sm">{{ dep.label }}</span>
            <UBadge :color="dep.ok ? 'success' : 'error'" variant="subtle" size="sm">
              {{ dep.text }}
            </UBadge>
          </div>
        </div>
        <p v-else-if="loading" class="text-sm text-muted">查询中…</p>
        <p v-else class="text-sm text-muted">后端未返回依赖状态。</p>
      </UCard>

      <UCard>
        <template #header>
          <h2 class="font-semibold">通道健康</h2>
        </template>
        <div v-if="unhealthyChannels.length" class="divide-y divide-default">
          <div
            v-for="channel in unhealthyChannels"
            :key="channel.id"
            class="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
          >
            <span class="text-sm truncate">{{ channel.name }}</span>
            <RxChannelHealthBadge :channel="channel" />
          </div>
        </div>
        <p v-else-if="loading" class="text-sm text-muted">查询中…</p>
        <p v-else class="text-sm text-muted">所有通道健康，没有错误计数。</p>
      </UCard>
    </div>

    <UCard class="mt-6">
      <template #header>
        <div class="flex items-center justify-between">
          <h2 class="font-semibold">最近失败调用</h2>
          <UButton
            to="/admin/logs?status=2"
            size="xs"
            color="neutral"
            variant="ghost"
            trailing-icon="i-lucide-arrow-right"
          >
            全部失败日志
          </UButton>
        </div>
      </template>

      <div v-if="recentFailures.length" class="divide-y divide-default">
        <div v-for="log in recentFailures" :key="log.id" class="py-2 first:pt-0 last:pb-0">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-mono text-xs">{{ log.model }}</span>
            <span class="text-xs text-muted">{{ formatDateTime(log.created_at) }}</span>
          </div>
          <RxErrorHint
            :code="log.error_code"
            :error-source="log.error_source"
            :upstream-status="log.upstream_status"
            :request-id="log.request_id ?? undefined"
            :error-msg="log.error_msg"
          />
        </div>
      </div>
      <p v-else-if="loading" class="text-sm text-muted">查询中…</p>
      <p v-else class="text-sm text-muted">没有失败调用记录。</p>
    </UCard>
  </div>
</template>
