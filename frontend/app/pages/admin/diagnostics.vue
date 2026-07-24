<script setup lang="ts">
import type { LogEntry, ChannelInfo, PaginatedResponse } from '~/types/api'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatQuotaFine } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'
import { ERROR_SOURCE_LABELS, getErrorEntry } from '~/utils/errorCatalog'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '调用诊断',
  section: 'diagnose',
  level: 'L2'
})

/**
 * docs/CONSOLE.md §6 的落点。
 *
 * 和「全局日志」的区别：那里是浏览，这里是**归因**。
 * 先按 request_id 或失败特征定位到一次调用，然后用快照回答
 * §6 表格里的七个问题：路由怎么选的、扣了多少、usage 从哪来、为什么失败。
 */
const { apiGet } = useApi()

const requestId = ref('')

type DiagFilters = {
  request_id?: string
  status?: number
  error_code?: string
  error_source?: string
  model?: string
  channel_id?: number
}

const list = usePaginatedList<LogEntry, DiagFilters>({
  url: '/v0/admin/log',
  filters: {
    request_id: undefined,
    status: 2,
    error_code: undefined,
    error_source: undefined,
    model: undefined,
    channel_id: undefined
  },
  numericFilters: ['status', 'channel_id'],
  pageSize: 10
})
const { items, page, pageSize, total, state, error, filters, refresh } = list

/** 通道 id → 名称，让路由快照里的数字变成可读的通道。 */
const channelNames = ref<Record<number, string>>({})

async function loadChannels() {
  try {
    const res = await apiGet<PaginatedResponse<ChannelInfo>>(
      '/v0/admin/channel?page=1&page_size=100',
      { silent: true }
    )
    const map: Record<number, string> = {}
    for (const c of res.data?.data ?? []) map[c.id] = c.name
    channelNames.value = map
  } catch {
    // 拿不到就退回显示纯 ID
  }
}

const selected = ref<LogEntry | null>(null)

// 只有一条结果时直接展开，省一次点击 —— 按 request_id 查通常就是这种情况
watch(items, (rows) => {
  if (rows.length === 1) selected.value = rows[0] ?? null
  else if (!rows.some(r => r.id === selected.value?.id)) selected.value = null
})

function lookupByRequestId() {
  filters.value = {
    request_id: requestId.value.trim() || undefined,
    status: undefined,
    error_code: undefined,
    error_source: undefined,
    model: undefined,
    channel_id: undefined
  }
}

function showRecentFailures() {
  requestId.value = ''
  filters.value = {
    request_id: undefined,
    status: 2,
    error_code: undefined,
    error_source: undefined,
    model: undefined,
    channel_id: undefined
  }
}

const entry = computed(() => getErrorEntry(selected.value?.error_code))

/** §6 表格的七个问题，逐条给出这次调用的答案。 */
const answers = computed(() => {
  const log = selected.value
  if (!log) return []
  const channelName = log.channel_id ? channelNames.value[log.channel_id] : undefined
  return [
    {
      q: '这次请求最终走了哪个通道？',
      a: log.channel_id
        ? `#${log.channel_id}${channelName ? `（${channelName}）` : ''}`
        : '没有选中任何通道'
    },
    {
      q: '请求模型是什么？',
      a: log.model || '--'
    },
    {
      q: 'usage 从哪里来？',
      a: log.usage_source
        ? (USAGE_SOURCE_TEXT[log.usage_source] ?? log.usage_source)
        : '未记录'
    },
    {
      q: '扣了多少额度？',
      a: formatQuotaFine(log.quota_used)
    },
    {
      q: '失败归因在哪一层？',
      a: log.error_source ? (ERROR_SOURCE_LABELS[log.error_source] ?? log.error_source) : '未失败'
    },
    {
      q: '是否已经调用了上游？',
      a: entry.value ? tristate(entry.value.calledUpstream) : (log.upstream_status ? '是' : '未记录')
    },
    {
      q: '本次调用是否扣费？',
      a: (log.quota_used ?? 0) > 0 ? '是' : (entry.value ? tristate(entry.value.charged) : '否')
    }
  ]
})

const USAGE_SOURCE_TEXT: Record<string, string> = {
  '': '未知',
  upstream: '上游返回',
  minimum: '最低计费规则',
  adapter: 'adapter 解析',
  tokenizer: '本地分词',
  estimate: '本地估算'
}

function tristate(value: boolean | 'maybe'): string {
  if (value === 'maybe') return '不确定'
  return value ? '是' : '否'
}

onMounted(loadChannels)
</script>

<template>
  <div>
    <RxPageHeader description="用 request_id 定位一次具体调用，然后从快照里回答「为什么走这个通道、为什么扣这些额度、为什么返回这个错误」。" />

    <UCard class="mb-6">
      <form class="flex flex-wrap items-end gap-2" @submit.prevent="lookupByRequestId">
        <UFormField label="按 request_id 定位" class="flex-1 min-w-[18rem]">
          <UInput
            v-model="requestId"
            placeholder="从错误响应头 X-Request-Id 或失败提示里复制"
            icon="i-lucide-search"
          />
        </UFormField>
        <UButton type="submit" icon="i-lucide-crosshair">定位</UButton>
        <UButton color="neutral" variant="ghost" @click="showRecentFailures">
          改看最近失败
        </UButton>
      </form>
    </UCard>

    <div class="grid grid-cols-1 xl:grid-cols-5 gap-6">
      <div class="xl:col-span-2">
        <h2 class="text-sm font-semibold mb-2">
          候选调用
          <span class="text-muted font-normal">（{{ total }} 条）</span>
        </h2>

        <RxStateSection :state="state" :error="error" @retry="refresh">
          <template #empty>
            <RxEmptyState
              icon="i-lucide-search-x"
              :title="filters.request_id ? '没有匹配这个 request_id 的调用' : '没有失败调用'"
              :description="filters.request_id
                ? 'request_id 可能来自另一个实例，或日志已被清理。'
                : '当前没有失败记录，可以清空条件浏览全部调用。'"
              :action="{ label: '改看最近失败', icon: 'i-lucide-rotate-ccw' }"
              @action="showRecentFailures"
            />
          </template>

          <ul class="space-y-2">
            <li v-for="log in items" :key="log.id">
              <button
                type="button"
                class="w-full text-left rounded-lg border p-3 transition"
                :class="selected?.id === log.id
                  ? 'border-primary bg-elevated'
                  : 'border-default hover:bg-elevated/60'"
                @click="selected = log"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="font-mono text-xs truncate">{{ log.model }}</span>
                  <UBadge
                    :color="log.status === 1 ? 'success' : log.status === 2 ? 'error' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ log.status === 1 ? '成功' : log.status === 2 ? '失败' : '未知' }}
                  </UBadge>
                </div>
                <p class="text-xs text-muted mt-1">{{ formatDateTime(log.created_at) }}</p>
                <RxErrorHint
                  v-if="log.error_code"
                  compact
                  :code="log.error_code"
                  :error-source="log.error_source"
                />
              </button>
            </li>
          </ul>

          <div v-if="total > pageSize" class="flex justify-center mt-3">
            <UPagination v-model:page="page" :total="total" :items-per-page="pageSize" />
          </div>
        </RxStateSection>
      </div>

      <div class="xl:col-span-3">
        <div v-if="!selected" class="rounded-lg border border-default p-8 text-center">
          <UIcon name="i-lucide-mouse-pointer-click" class="size-8 text-dimmed mx-auto mb-2" />
          <p class="text-sm text-muted">从左侧选一条调用，这里会给出完整归因。</p>
        </div>

        <div v-else class="space-y-6">
          <UCard>
            <template #header>
              <h2 class="font-semibold">归因结论</h2>
            </template>
            <dl class="divide-y divide-default">
              <div v-for="item in answers" :key="item.q" class="py-2 first:pt-0 last:pb-0">
                <dt class="text-xs text-muted">{{ item.q }}</dt>
                <dd class="text-sm font-medium">{{ item.a }}</dd>
              </div>
            </dl>
          </UCard>

          <UCard v-if="selected.error_code">
            <template #header>
              <h2 class="font-semibold">失败解释与处理</h2>
            </template>
            <RxErrorHint
              :code="selected.error_code"
              :error-source="selected.error_source"
              :upstream-status="selected.upstream_status"
              :request-id="selected.request_id ?? undefined"
              :error-msg="selected.error_msg"
            />
          </UCard>

          <UCard>
            <template #header>
              <h2 class="font-semibold">调用事实快照</h2>
            </template>
            <div class="space-y-5">
              <RxSnapshotViewer kind="route" :raw="selected.route_snapshot" />
              <RxSnapshotViewer kind="billing" :raw="selected.billing_snapshot" />
              <RxSnapshotViewer kind="policy" :raw="selected.policy_snapshot" />
              <RxSnapshotViewer kind="access_rule" :raw="selected.access_rule_snapshot" />
              <RxSnapshotViewer kind="request" :raw="selected.request_snapshot" />
            </div>
          </UCard>
        </div>
      </div>
    </div>
  </div>
</template>
