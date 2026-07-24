<script setup lang="ts">
import type { TokenInfo, TokenRisk } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { withQuery } from '~/utils/http'
import { formatQuota, formatQuotaFine, formatCount } from '~/utils/quota'
import { formatRelativeTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: 'API Key 总览',
  section: 'diagnose',
  level: 'L2'
})

/**
 * docs/CONSOLE.md §5 / §8 + docs/API_KEYS.md §14 泄露处理剧本。
 *
 * 管理员视角的全局 Key 管理：风险视图找出该轮换的 Key，批量禁用/过期用于
 * 泄露事件的快速止血，导出用于离线对账。
 */
const { apiPost, apiDownload } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const tab = ref<'all' | 'risk'>('all')

/**
 * 只用后端 adminTokenFilterFromQuery（internal/handler/token_handler.go:780）
 * 真正支持的参数。这里**没有** keyword —— 放一个后端会静默忽略的搜索框
 * 比不放更糟，用户会以为是没搜到。
 */
type TokenFilters = {
  user_id?: number
  status?: number
  environment?: string
  team?: string
  app?: string
  tag?: string
}

const tokens = usePaginatedList<TokenInfo, TokenFilters>({
  url: '/v0/admin/token',
  filters: {
    user_id: undefined,
    status: undefined,
    environment: undefined,
    team: undefined,
    app: undefined,
    tag: undefined
  },
  numericFilters: ['user_id', 'status']
})

const risks = usePaginatedList<TokenRisk>({
  url: '/v0/admin/token/risk',
  syncQuery: false,
  immediate: false
})

const filterFields: RxFilterField[] = [
  { key: 'user_id', label: '用户 ID', type: 'number' },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      { label: '启用', value: 1 },
      { label: '禁用', value: 0 }
    ]
  },
  // 下面四个是 Token metadata 维度，后端按精确值匹配
  { key: 'environment', label: '环境', type: 'text', placeholder: '如 production', advanced: true },
  { key: 'team', label: '团队', type: 'text', advanced: true },
  { key: 'app', label: '应用', type: 'text', advanced: true },
  { key: 'tag', label: '标签', type: 'text', advanced: true }
]

const tokenColumns = [
  { key: 'select', label: '' },
  { key: 'name', label: '令牌' },
  { key: 'user_id', label: '所属用户' },
  { key: 'status', label: '状态' },
  { key: 'quota', label: '额度（剩余/已用）', class: 'text-right' },
  { key: 'last_used', label: '最近使用' }
]

const riskColumns = [
  { key: 'token', label: '令牌' },
  { key: 'risk', label: '风险等级' },
  { key: 'reasons', label: '风险原因' },
  { key: 'stats', label: '窗口统计' },
  { key: 'action', label: '建议动作' }
]

const RISK_LABELS: Record<string, string> = { high: '高', medium: '中', low: '低' }
const RISK_COLORS: Record<string, 'error' | 'warning' | 'neutral'> = {
  high: 'error', medium: 'warning', low: 'neutral'
}

const RISK_REASON_LABELS: Record<string, string> = {
  leak_reported: '已上报泄露',
  disabled: '已被禁用',
  expired: '已过期',
  low_quota: '余额偏低',
  error_spike: '错误激增',
  recent_error: '近期有错误'
}

const RECOMMENDED_ACTION_LABELS: Record<string, string> = {
  rotate_key: '建议轮换密钥',
  review_errors: '建议排查错误',
  top_up_or_disable: '建议充值或停用',
  review_expiration: '建议检查过期时间',
  review_disabled_key: '建议确认禁用原因',
  review: '建议人工复核'
}

/** 批量操作的选中集合，按 token id。 */
const selected = ref<Set<number>>(new Set())
const selectedCount = computed(() => selected.value.size)

const allOnPageSelected = computed(() =>
  tokens.items.value.length > 0 && tokens.items.value.every(t => selected.value.has(t.id))
)

function toggleOne(id: number) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function toggleAllOnPage() {
  const next = new Set(selected.value)
  if (allOnPageSelected.value) {
    for (const t of tokens.items.value) next.delete(t.id)
  } else {
    for (const t of tokens.items.value) next.add(t.id)
  }
  selected.value = next
}

// 换页/换筛选后清空选择，避免用户以为只选了当前页却批量影响了别的
watch([tokens.page, tokens.filters], () => { selected.value = new Set() }, { deep: true })

const exporting = ref(false)

async function batchDisable() {
  const ids = [...selected.value]
  const ok = await confirm({
    title: `批量禁用 ${ids.length} 个 API Key？`,
    description: '常用于密钥泄露后的快速止血。',
    consequences: [
      '这些 Key 的调用会立即返回 token_forbidden',
      '用户需要自行创建新 Key 或轮换',
      '此操作会写入管理审计'
    ],
    confirmLabel: '批量禁用',
    color: 'error',
    requireText: String(ids.length)
  })
  if (!ok) return
  await apiPost('/v0/admin/token/batch-disable', { token_ids: ids, reason: 'admin_batch_disable' })
  toast.add({ title: '已禁用', description: `${ids.length} 个 Key 已停用`, color: 'success' })
  selected.value = new Set()
  await tokens.refresh()
}

async function batchExpire() {
  const ids = [...selected.value]
  const ok = await confirm({
    title: `批量设为过期 ${ids.length} 个 API Key？`,
    description: '与禁用类似，但走过期语义，调用会返回 expired_api_key。',
    confirmLabel: '批量过期',
    color: 'warning',
    requireText: String(ids.length)
  })
  if (!ok) return
  await apiPost('/v0/admin/token/batch-expire', { token_ids: ids, reason: 'admin_batch_expire' })
  toast.add({ title: '已设为过期', description: `${ids.length} 个 Key 已过期`, color: 'success' })
  selected.value = new Set()
  await tokens.refresh()
}

async function exportCsv() {
  exporting.value = true
  try {
    await apiDownload(
      withQuery('/v0/admin/token/export', { ...tokens.filters.value }),
      'routerx-api-keys.csv'
    )
  } catch {
    // useApi 已 toast
  } finally {
    exporting.value = false
  }
}

watch(tab, (value) => {
  if (value === 'risk') void risks.refresh()
})
</script>

<template>
  <div>
    <RxPageHeader description="全站 API Key 的健康和风险视图。密钥泄露时可以在这里批量止血。">
      <template #actions>
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-lucide-download"
          :loading="exporting"
          @click="exportCsv"
        >
          导出 CSV
        </UButton>
      </template>
    </RxPageHeader>

    <div class="flex gap-1 mb-4">
      <UButton
        :color="tab === 'all' ? 'primary' : 'neutral'"
        :variant="tab === 'all' ? 'subtle' : 'ghost'"
        size="sm"
        @click="tab = 'all'"
      >
        全部令牌
      </UButton>
      <UButton
        :color="tab === 'risk' ? 'primary' : 'neutral'"
        :variant="tab === 'risk' ? 'subtle' : 'ghost'"
        size="sm"
        @click="tab = 'risk'"
      >
        风险视图
      </UButton>
    </div>

    <template v-if="tab === 'all'">
      <RxFilterBar
        v-model:filters="tokens.filters.value"
        :fields="filterFields"
        :active="tokens.hasActiveFilters.value"
        @reset="tokens.resetFilters"
      />

      <!-- 选中后才出现批量条，避免平时占版面 -->
      <div
        v-if="selectedCount"
        class="flex flex-wrap items-center gap-2 mb-3 rounded-lg border border-default p-3"
      >
        <span class="text-sm">已选中 {{ selectedCount }} 个令牌</span>
        <UButton size="xs" color="error" variant="subtle" @click="batchDisable">批量禁用</UButton>
        <UButton size="xs" color="warning" variant="subtle" @click="batchExpire">批量设为过期</UButton>
        <UButton size="xs" color="neutral" variant="ghost" @click="selected = new Set()">
          取消选择
        </UButton>
      </div>

      <RxDataTable
        v-model:page="tokens.page.value"
        :columns="tokenColumns"
        :rows="tokens.items.value"
        :state="tokens.state.value"
        :error="tokens.error.value"
        :total="tokens.total.value"
        :page-size="tokens.pageSize.value"
        @retry="tokens.refresh"
      >
        <template #empty>
          <RxEmptyState
            icon="i-lucide-key-round"
            title="还没有任何 API Key"
            description="用户在「API 令牌」页面创建 Key 后，这里会显示全站视图。"
            :action="{ label: '查看用户', to: '/admin/users', icon: 'i-lucide-arrow-right' }"
          />
        </template>

        <template #select-header>
          <UCheckbox :model-value="allOnPageSelected" @update:model-value="toggleAllOnPage" />
        </template>

        <template #select-cell="{ row }">
          <UCheckbox
            :model-value="selected.has(row.original.id)"
            @update:model-value="toggleOne(row.original.id)"
          />
        </template>

        <template #name-cell="{ row }">
          <div>
            <p class="font-medium">{{ row.original.name }}</p>
            <RxSecretMasked present />
          </div>
        </template>

        <template #user_id-cell="{ row }">
          <span class="font-mono text-xs">#{{ row.original.user_id }}</span>
        </template>

        <template #status-cell="{ row }">
          <div class="flex flex-col gap-1">
            <UBadge :color="row.original.status === 1 ? 'success' : 'error'" variant="subtle" class="w-fit">
              {{ row.original.status === 1 ? '启用' : '禁用' }}
            </UBadge>
            <span v-if="row.original.revoked_reason" class="text-xs text-error">
              {{ row.original.revoked_reason }}
            </span>
          </div>
        </template>

        <template #quota-cell="{ row }">
          <span class="tabular-nums text-sm">
            {{ row.original.unlimited ? '无限' : formatQuota(row.original.quota_limit) }}
            <span class="text-dimmed"> / </span>
            {{ formatQuotaFine(row.original.quota_used) }}
          </span>
        </template>

        <template #last_used-cell="{ row }">
          <div class="text-xs">
            <p>{{ row.original.last_used_at ? formatRelativeTime(row.original.last_used_at) : '从未使用' }}</p>
            <p v-if="row.original.last_model" class="text-muted font-mono">{{ row.original.last_model }}</p>
            <RxErrorHint v-if="row.original.last_error_code" compact :code="row.original.last_error_code" />
          </div>
        </template>
      </RxDataTable>
    </template>

    <template v-else>
      <RxDataTable
        v-model:page="risks.page.value"
        :columns="riskColumns"
        :rows="risks.items.value"
        :state="risks.state.value"
        :error="risks.error.value"
        :total="risks.total.value"
        :page-size="risks.pageSize.value"
        @retry="risks.refresh"
      >
        <template #empty>
          <RxEmptyState
            icon="i-lucide-shield-check"
            title="没有风险令牌"
            description="所有 API Key 在当前统计窗口内都没有异常错误率、泄露上报或余额告急。"
            :action="{ label: '返回全部令牌', icon: 'i-lucide-arrow-left' }"
            @action="tab = 'all'"
          />
        </template>

        <template #token-cell="{ row }">
          <div>
            <p class="font-medium">{{ row.original.token?.name ?? '--' }}</p>
            <p class="text-xs text-muted font-mono">
              #{{ row.original.token?.id }} · 用户 #{{ row.original.token?.user_id }}
            </p>
          </div>
        </template>

        <template #risk-cell="{ row }">
          <div class="flex flex-col gap-1">
            <UBadge
              :color="RISK_COLORS[row.original.risk_level ?? 'low'] ?? 'neutral'"
              variant="subtle"
              class="w-fit"
            >
              {{ RISK_LABELS[row.original.risk_level ?? 'low'] ?? row.original.risk_level }}
            </UBadge>
            <UBadge
              v-if="row.original.rotation_recommended"
              color="error"
              variant="outline"
              size="sm"
              class="w-fit"
            >
              需轮换
            </UBadge>
          </div>
        </template>

        <template #reasons-cell="{ row }">
          <div class="flex flex-wrap gap-1 max-w-xs">
            <UBadge
              v-for="reason in row.original.risk_reasons ?? []"
              :key="reason"
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ RISK_REASON_LABELS[reason] ?? reason }}
            </UBadge>
            <span v-if="!(row.original.risk_reasons ?? []).length" class="text-xs text-muted">--</span>
          </div>
        </template>

        <template #stats-cell="{ row }">
          <div class="text-xs tabular-nums">
            <p>调用 {{ formatCount(row.original.call_count) }} · 失败 {{ formatCount(row.original.error_count) }}</p>
            <p class="text-muted">消耗 {{ formatQuotaFine(row.original.total_quota) }}</p>
            <RxErrorHint v-if="row.original.last_error_code" compact :code="row.original.last_error_code" />
          </div>
        </template>

        <template #action-cell="{ row }">
          <div class="text-xs">
            <p>{{ RECOMMENDED_ACTION_LABELS[row.original.recommended_action ?? ''] ?? '--' }}</p>
            <p v-if="row.original.rotation_reason" class="text-error">
              {{ RISK_REASON_LABELS[row.original.rotation_reason] ?? row.original.rotation_reason }}
            </p>
          </div>
        </template>
      </RxDataTable>
    </template>
  </div>
</template>
