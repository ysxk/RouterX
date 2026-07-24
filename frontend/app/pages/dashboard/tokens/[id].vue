<script setup lang="ts">
import type {
  ApiResponse, TokenInfo, TokenScope, TokenUsage,
  TokenLeakWindow, TokenEventWindow, PaginatedResponse, CreateTokenResponse
} from '~/types/api'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota, formatQuotaFine, formatCount } from '~/utils/quota'
import { formatDateTime, formatRelativeTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '令牌详情',
  section: 'mine',
  level: 'L2'
})

/**
 * docs/API_KEYS.md §7 技术用户进阶 + §14 泄露处理剧本。
 *
 * 这些接口后端一直都有，只是没有界面：scope、usage、leak-window、events、
 * rotate、disable、report-leak。scope 是收窄权限用的 —— 它只能变严，
 * 不能绕过后台访问控制（docs/CONSOLE.md §6 禁止项）。
 */
const route = useRoute()
const tokenId = computed(() => route.params.id as string)

const { apiGet, apiPut, apiPost } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const token = ref<TokenInfo | null>(null)
const usage = ref<TokenUsage | null>(null)
const leakWindow = ref<TokenLeakWindow | null>(null)
const events = ref<TokenEventWindow | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

const newTokenKey = ref<string | null>(null)
const showReveal = ref(false)

/** scope 的数组字段在表单里用换行文本编辑，提交时再拆回数组。 */
interface ScopeForm {
  allow_models: string
  api_types: string
  channel_groups: string
  entry_protocols: string
  ip_cidrs: string
  methods: string
  daily_quota?: number
  monthly_quota?: number
  max_concurrency?: number
  rpm?: number
  tpm?: number
}

const scopeForm = reactive<ScopeForm>({
  allow_models: '',
  api_types: '',
  channel_groups: '',
  entry_protocols: '',
  ip_cidrs: '',
  methods: '',
  daily_quota: undefined,
  monthly_quota: undefined,
  max_concurrency: undefined,
  rpm: undefined,
  tpm: undefined
})
const savingScope = ref(false)

function fillScope(scope: TokenScope | undefined | null) {
  scopeForm.allow_models = (scope?.allow_models ?? []).join('\n')
  scopeForm.api_types = (scope?.api_types ?? []).join('\n')
  scopeForm.channel_groups = (scope?.channel_groups ?? []).join('\n')
  scopeForm.entry_protocols = (scope?.entry_protocols ?? []).join('\n')
  scopeForm.ip_cidrs = (scope?.ip_cidrs ?? []).join('\n')
  scopeForm.methods = (scope?.methods ?? []).join('\n')
  scopeForm.daily_quota = scope?.daily_quota ?? undefined
  scopeForm.monthly_quota = scope?.monthly_quota ?? undefined
  scopeForm.max_concurrency = scope?.max_concurrency ?? undefined
  scopeForm.rpm = scope?.rpm ?? undefined
  scopeForm.tpm = scope?.tpm ?? undefined
}

function parseLines(value: string): string[] {
  return value.split(/[\n,]/).map(v => v.trim()).filter(Boolean)
}

async function load() {
  loading.value = true
  loadError.value = null
  try {
    // 后端没有 GET /v0/user/token/:id，只能从列表里取 —— 用 page_size 上限一次拉全。
    const listRes = await apiGet<PaginatedResponse<TokenInfo>>(
      '/v0/user/token?page=1&page_size=100',
      { silent: true }
    )
    const found = (listRes.data?.data ?? []).find(t => String(t.id) === tokenId.value)
    if (!found) {
      loadError.value = '找不到这个令牌，它可能已被删除。'
      return
    }
    token.value = found
    fillScope(found.scope)

    await Promise.allSettled([
      apiGet<ApiResponse<TokenUsage>>(`/v0/user/token/${tokenId.value}/usage`, { silent: true })
        .then(r => { usage.value = r.data ?? null }),
      apiGet<ApiResponse<TokenLeakWindow>>(`/v0/user/token/${tokenId.value}/leak-window`, { silent: true })
        .then(r => { leakWindow.value = r.data ?? null }),
      apiGet<ApiResponse<TokenEventWindow>>(`/v0/user/token/${tokenId.value}/events`, { silent: true })
        .then(r => { events.value = r.data ?? null })
    ])
  } catch (err) {
    loadError.value = toErrorMessage(err, '令牌详情加载失败')
  } finally {
    loading.value = false
  }
}

async function saveScope() {
  savingScope.value = true
  try {
    await apiPut(`/v0/user/token/${tokenId.value}/scope`, {
      allow_models: parseLines(scopeForm.allow_models),
      api_types: parseLines(scopeForm.api_types),
      channel_groups: parseLines(scopeForm.channel_groups),
      entry_protocols: parseLines(scopeForm.entry_protocols),
      ip_cidrs: parseLines(scopeForm.ip_cidrs),
      methods: parseLines(scopeForm.methods),
      daily_quota: scopeForm.daily_quota ?? null,
      monthly_quota: scopeForm.monthly_quota ?? null,
      max_concurrency: scopeForm.max_concurrency ?? null,
      rpm: scopeForm.rpm ?? null,
      tpm: scopeForm.tpm ?? null
    })
    toast.add({ title: '已保存', description: 'scope 已更新，下次调用起生效', color: 'success' })
    await load()
  } catch {
    // useApi 已 toast
  } finally {
    savingScope.value = false
  }
}

async function rotate() {
  const ok = await confirm({
    title: '轮换这个密钥？',
    description: '会生成新密钥并立即作废旧密钥。',
    consequences: ['所有仍在用旧密钥的服务会立刻收到 invalid_api_key', '新明文只展示一次'],
    confirmLabel: '轮换',
    color: 'warning'
  })
  if (!ok) return
  const res = await apiPost<ApiResponse<CreateTokenResponse>>(`/v0/user/token/${tokenId.value}/rotate`)
  if (res.data?.key) {
    newTokenKey.value = res.data.key
    showReveal.value = true
  }
  await load()
}

async function reportLeak() {
  const ok = await confirm({
    title: '上报此密钥已泄露？',
    description: '用于密钥意外提交到仓库、日志或截图外泄的情况。',
    consequences: ['密钥会被立即吊销', '事件进入管理员风险视图', '需要轮换或新建才能继续调用'],
    confirmLabel: '确认已泄露',
    color: 'error',
    requireText: token.value?.name ?? ''
  })
  if (!ok) return
  await apiPost(`/v0/user/token/${tokenId.value}/report-leak`, { reason: 'user_reported' })
  toast.add({ title: '已上报', description: '密钥已吊销', color: 'success' })
  await load()
}

const summary = computed(() => {
  const t = token.value
  if (!t) return []
  return [
    { label: '名称', value: t.name },
    { label: '状态', value: t.status === 1 ? '启用' : '禁用' },
    { label: '剩余可消耗额度', value: t.unlimited ? '无限' : formatQuota(t.quota_limit) },
    { label: '已用额度', value: formatQuotaFine(t.quota_used) },
    { label: '过期时间', value: t.expired_at ? formatDateTime(t.expired_at) : '永不过期' },
    { label: '创建时间', value: formatDateTime(t.created_at) },
    { label: '最近使用', value: t.last_used_at ? formatRelativeTime(t.last_used_at) : '从未使用' },
    { label: '最近模型', value: t.last_model || '--', mono: true },
    { label: '吊销原因', value: t.revoked_reason || '--' }
  ]
})

const usageItems = computed(() => {
  const u = usage.value
  if (!u) return []
  return [
    { label: '调用次数', value: formatCount(u.call_count) },
    { label: '成功 / 失败', value: `${formatCount(u.success_count)} / ${formatCount(u.error_count)}` },
    { label: '累计 Token', value: formatCount(u.total_tokens) },
    { label: '累计消耗额度', value: formatQuotaFine(u.total_quota) },
    { label: '最近状态', value: u.last_status === 1 ? '成功' : u.last_status === 2 ? '失败' : '--' }
  ]
})

/** events 返回的是按维度预聚合的计数，直接渲染成分布条。 */
const eventCounters = computed(() => {
  const raw = events.value as Record<string, unknown> | null
  if (!raw) return []
  const groups: Array<{ title: string, key: string }> = [
    { title: '按错误码', key: 'error_codes' },
    { title: '按错误来源', key: 'error_sources' },
    { title: '按模型', key: 'models' },
    { title: '按上游状态', key: 'upstream_statuses' }
  ]
  return groups
    .map(g => ({
      title: g.title,
      entries: Object.entries((raw[g.key] as Record<string, number> | undefined) ?? {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
    }))
    .filter(g => g.entries.length > 0)
})

onMounted(load)
</script>

<template>
  <div>
    <RxPageHeader :title="token?.name ? `令牌：${token.name}` : '令牌详情'">
      <template #actions>
        <UButton to="/dashboard/tokens" size="sm" color="neutral" variant="ghost" icon="i-lucide-arrow-left">
          返回列表
        </UButton>
        <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" @click="rotate">
          轮换
        </UButton>
        <UButton size="sm" color="error" variant="ghost" icon="i-lucide-shield-alert" @click="reportLeak">
          上报泄露
        </UButton>
      </template>
    </RxPageHeader>

    <RxStateBanner
      v-if="loadError"
      class="mb-6"
      state="error"
      title="加载失败"
      :description="loadError"
      :actions="[
        { label: '重试', icon: 'i-lucide-refresh-cw', onClick: load },
        { label: '返回列表', to: '/dashboard/tokens' }
      ]"
    />

    <div v-else-if="loading" class="space-y-3">
      <USkeleton v-for="i in 5" :key="i" class="h-12 w-full" />
    </div>

    <div v-else-if="token" class="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <UCard>
        <template #header>
          <h2 class="font-semibold">概要</h2>
        </template>
        <RxSecretMasked present class="mb-3" />
        <RxKeyValueList :items="summary" />
      </UCard>

      <UCard>
        <template #header>
          <h2 class="font-semibold">用量统计</h2>
        </template>
        <RxKeyValueList v-if="usageItems.length" :items="usageItems" />
        <p v-else class="text-sm text-muted">这个令牌还没有调用记录。</p>
        <!-- usage 只带 last_error_msg；稳定错误码在 token 记录上 -->
        <RxErrorHint
          v-if="token.last_error_code || usage?.last_error_msg"
          class="mt-3"
          :code="token.last_error_code"
          :error-msg="usage?.last_error_msg"
        />
      </UCard>

      <UCard v-if="eventCounters.length" class="xl:col-span-2">
        <template #header>
          <h2 class="font-semibold">事件分布</h2>
        </template>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div v-for="group in eventCounters" :key="group.title">
            <h3 class="text-sm font-medium mb-2">{{ group.title }}</h3>
            <div class="space-y-1">
              <div
                v-for="[label, count] in group.entries"
                :key="label"
                class="flex items-center justify-between gap-2 text-sm"
              >
                <span class="font-mono text-xs truncate">{{ label || '(空)' }}</span>
                <span class="tabular-nums text-muted">{{ count }}</span>
              </div>
            </div>
          </div>
        </div>
      </UCard>

      <UCard v-if="leakWindow" class="xl:col-span-2">
        <template #header>
          <h2 class="font-semibold">泄露风险窗口</h2>
        </template>
        <RxJsonViewer :value="leakWindow" max-height="16rem" />
        <p class="text-xs text-muted mt-2">
          窗口内的来源 IP 以哈希形式统计，不保存原始 IP。出现大量陌生来源时应考虑轮换密钥。
        </p>
      </UCard>

      <UCard class="xl:col-span-2">
        <template #header>
          <div>
            <h2 class="font-semibold">访问范围（scope）</h2>
            <p class="text-xs text-muted mt-1">
              scope 只能收窄权限，不能越过后台访问控制。留空表示不限制该维度。
            </p>
          </div>
        </template>

        <form class="space-y-4" @submit.prevent="saveScope">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <UFormField label="允许的模型" help="每行一个；留空表示不额外限制。">
              <UTextarea v-model="scopeForm.allow_models" :rows="3" placeholder="gpt-4o-mini" />
            </UFormField>
            <UFormField label="允许的通道分组">
              <UTextarea v-model="scopeForm.channel_groups" :rows="3" placeholder="default" />
            </UFormField>
            <UFormField label="允许的入口协议" help="如 openai / anthropic / gemini。">
              <UTextarea v-model="scopeForm.entry_protocols" :rows="2" />
            </UFormField>
            <UFormField label="允许的 API 类型">
              <UTextarea v-model="scopeForm.api_types" :rows="2" />
            </UFormField>
            <UFormField label="来源 IP 白名单（CIDR）" help="如 10.0.0.0/8；留空表示不限来源。">
              <UTextarea v-model="scopeForm.ip_cidrs" :rows="2" />
            </UFormField>
            <UFormField label="允许的 HTTP 方法">
              <UTextarea v-model="scopeForm.methods" :rows="2" placeholder="POST" />
            </UFormField>
          </div>

          <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
            <UFormField label="每日额度上限">
              <UInput v-model.number="scopeForm.daily_quota" type="number" min="0" placeholder="不限" />
            </UFormField>
            <UFormField label="每月额度上限">
              <UInput v-model.number="scopeForm.monthly_quota" type="number" min="0" placeholder="不限" />
            </UFormField>
            <UFormField label="最大并发">
              <UInput v-model.number="scopeForm.max_concurrency" type="number" min="0" placeholder="不限" />
            </UFormField>
            <UFormField label="RPM">
              <UInput v-model.number="scopeForm.rpm" type="number" min="0" placeholder="不限" />
            </UFormField>
            <UFormField label="TPM">
              <UInput v-model.number="scopeForm.tpm" type="number" min="0" placeholder="不限" />
            </UFormField>
          </div>

          <UButton type="submit" :loading="savingScope">保存 scope</UButton>
        </form>
      </UCard>
    </div>

    <RxSecretRevealDialog
      v-model:open="showReveal"
      :secret="newTokenKey"
      @close="newTokenKey = null"
    />
  </div>
</template>
