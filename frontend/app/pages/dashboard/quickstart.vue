<script setup lang="ts">
import type { ApiResponse, DashboardStats, BillingStats, LogEntry, PaginatedResponse, TokenInfo, CreateTokenResponse } from '~/types/api'
import type { CodeSample } from '~/components/RxCodeBlock.vue'
import { formatQuota, formatQuotaFine } from '~/utils/quota'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '快速开始',
  section: 'start',
  level: 'L0'
})

/**
 * docs/CONSOLE.md §3 的落点，也是 §11 P0 验收路径在 UI 上唯一可达的入口。
 *
 * 每一步都按 §1 的证据链表给出可验证结果，而不是只说「成功」。
 * 非管理员看到管理员步骤时显示「由管理员完成」，而不是一个点不动的按钮
 * （§1 forbidden：告知所需角色，不泄露敏感资源）。
 */
const auth = useAuthStore()
const { apiGet, apiPost } = useApi()
const toast = useToast()

const dashboard = ref<DashboardStats | null>(null)
const tokens = ref<TokenInfo[]>([])
const billing = ref<BillingStats | null>(null)
const latestLog = ref<LogEntry | null>(null)
const loading = ref(true)

const newTokenKey = ref<string | null>(null)
const showReveal = ref(false)
const creatingToken = ref(false)
const tokenName = ref('quickstart')

/** 基址取当前站点来源；同源部署时正是 RouterX 自己。 */
const baseUrl = computed(() => import.meta.client ? window.location.origin : 'http://localhost:3000')

const hasChannel = computed(() => (dashboard.value?.active_channel_count ?? 0) > 0)
const hasToken = computed(() => tokens.value.length > 0)
const hasCall = computed(() => (billing.value?.call_count ?? 0) > 0)

const firstModel = computed(() => latestLog.value?.model || 'gpt-4o-mini')

const samples = computed<CodeSample[]>(() => {
  const key = newTokenKey.value || 'sk-你的-API-Key'
  const url = baseUrl.value
  return [
    {
      lang: 'curl',
      label: 'cURL',
      code: `curl ${url}/v1/chat/completions \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${firstModel.value}",
    "messages": [{ "role": "user", "content": "hello" }],
    "stream": false
  }'`
    },
    {
      lang: 'python',
      label: 'Python',
      code: `from openai import OpenAI

client = OpenAI(
    base_url="${url}/v1",
    api_key="${key}",
)

resp = client.chat.completions.create(
    model="${firstModel.value}",
    messages=[{"role": "user", "content": "hello"}],
)
print(resp.choices[0].message.content)`
    },
    {
      lang: 'node',
      label: 'Node.js',
      code: `import OpenAI from 'openai'

const client = new OpenAI({
  baseURL: '${url}/v1',
  apiKey: '${key}',
})

const resp = await client.chat.completions.create({
  model: '${firstModel.value}',
  messages: [{ role: 'user', content: 'hello' }],
})
console.log(resp.choices[0].message.content)`
    }
  ]
})

async function load() {
  loading.value = true
  try {
    const requests: Promise<unknown>[] = [
      apiGet<PaginatedResponse<TokenInfo>>('/v0/user/token?page=1&page_size=5', { silent: true })
        .then(res => { tokens.value = res.data?.data ?? [] }),
      apiGet<ApiResponse<BillingStats>>('/v0/user/billing', { silent: true })
        .then(res => { billing.value = res.data ?? null }),
      apiGet<PaginatedResponse<LogEntry>>('/v0/user/log?page=1&page_size=1', { silent: true })
        .then(res => { latestLog.value = res.data?.data?.[0] ?? null }),
      auth.refreshSelf()
    ]
    if (auth.isAdmin) {
      requests.push(
        apiGet<ApiResponse<DashboardStats>>('/v0/admin/dashboard', { silent: true })
          .then(res => { dashboard.value = res.data ?? null })
      )
    }
    await Promise.allSettled(requests)
  } finally {
    loading.value = false
  }
}

async function createToken() {
  creatingToken.value = true
  try {
    const res = await apiPost<ApiResponse<CreateTokenResponse>>('/v0/user/token', {
      name: tokenName.value || 'quickstart',
      quota_limit: -1,
      unlimited: true,
      leak_risk_enabled: true
    })
    if (res.data?.key) {
      newTokenKey.value = res.data.key
      showReveal.value = true
    }
    await load()
  } catch {
    // useApi 已 toast
  } finally {
    creatingToken.value = false
  }
}

/** 第 5 步：轮询直到看见第一条调用日志。 */
const verifying = ref(false)
let verifyTimer: ReturnType<typeof setInterval> | null = null

function startVerify() {
  verifying.value = true
  verifyTimer = setInterval(async () => {
    await load()
    if (hasCall.value) stopVerify(true)
  }, 3000)
  // 兜底：2 分钟没等到就停，别一直空转
  setTimeout(() => { if (verifying.value) stopVerify(false) }, 120_000)
}

function stopVerify(found: boolean) {
  verifying.value = false
  if (verifyTimer) {
    clearInterval(verifyTimer)
    verifyTimer = null
  }
  if (found) {
    toast.add({ title: '已检测到调用', description: '下方显示本次调用的用量和额度变化', color: 'success' })
  }
}

onScopeDispose(() => { if (verifyTimer) clearInterval(verifyTimer) })
onMounted(load)

const steps = computed(() => [
  {
    n: 1,
    title: '初始化系统',
    done: true,
    adminOnly: true,
    evidence: [
      { label: '超级管理员', value: '已创建' },
      { label: '就绪状态', value: dashboard.value?.ready_status || (auth.isAdmin ? '查询中' : '由管理员查看') }
    ]
  },
  {
    n: 2,
    title: '添加上游通道',
    done: hasChannel.value,
    adminOnly: true,
    evidence: [
      { label: '可用通道数', value: dashboard.value?.active_channel_count ?? '--' },
      { label: '通道总数', value: dashboard.value?.channel_count ?? '--' }
    ]
  },
  {
    n: 3,
    title: '创建 API Key',
    done: hasToken.value,
    adminOnly: false,
    evidence: [
      { label: '已有 Key', value: tokens.value.length },
      { label: '账户余额', value: formatQuota(auth.user?.quota) }
    ]
  },
  {
    n: 4,
    title: '发起第一次调用',
    done: hasCall.value,
    adminOnly: false,
    evidence: []
  },
  {
    n: 5,
    title: '验证日志与额度',
    done: hasCall.value,
    adminOnly: false,
    evidence: []
  }
])
</script>

<template>
  <div class="max-w-3xl">
    <RxPageHeader description="按顺序走完这五步，就完成了从空系统到第一次成功调用的完整链路。每一步都会给出可验证的证据，而不只是「成功」。" />

    <div class="space-y-4">
      <UCard v-for="step in steps" :key="step.n">
        <template #header>
          <div class="flex items-center gap-3">
            <div
              class="size-7 rounded-full flex items-center justify-center text-sm font-semibold shrink-0"
              :class="step.done ? 'bg-primary text-inverted' : 'bg-elevated text-muted'"
            >
              <UIcon v-if="step.done" name="i-lucide-check" class="size-4" />
              <span v-else>{{ step.n }}</span>
            </div>
            <h2 class="font-semibold flex-1">{{ step.title }}</h2>
            <UBadge
              v-if="step.adminOnly && !auth.isAdmin"
              color="neutral"
              variant="subtle"
              size="sm"
            >
              由管理员完成
            </UBadge>
            <UBadge v-else-if="step.done" color="success" variant="subtle" size="sm">已完成</UBadge>
          </div>
        </template>

        <!-- 第 2 步：通道 -->
        <div v-if="step.n === 2">
          <RxStateBanner
            v-if="!hasChannel && auth.isAdmin"
            state="empty"
            title="还没有可用通道"
            description="模型调用需要至少一个启用的上游通道。小白模式只要填单个 base_url 和单个 api_key。"
            :actions="[{ label: '添加通道', to: '/admin/channels', icon: 'i-lucide-plus' }]"
          />
          <p v-else-if="!hasChannel" class="text-sm text-muted">
            当前没有可用通道，需要管理员添加后才能调用模型。
          </p>
          <RxKeyValueList v-else :items="step.evidence" />
        </div>

        <!-- 第 3 步：API Key -->
        <div v-else-if="step.n === 3" class="space-y-3">
          <RxKeyValueList :items="step.evidence" />
          <div v-if="!hasToken" class="flex flex-wrap items-end gap-2">
            <UFormField label="令牌名称" class="flex-1 min-w-[12rem]">
              <UInput v-model="tokenName" placeholder="quickstart" />
            </UFormField>
            <UButton :loading="creatingToken" icon="i-lucide-plus" @click="createToken">
              创建 API Key
            </UButton>
          </div>
          <p class="text-xs text-muted">
            明文只在创建时展示一次。忘记后只能新建或轮换，控制台不提供找回入口。
          </p>
        </div>

        <!-- 第 4 步：调用示例 -->
        <div v-else-if="step.n === 4" class="space-y-3">
          <p class="text-sm text-muted">
            把 base URL 指向 <code class="font-mono text-xs">{{ baseUrl }}/v1</code>，
            API Key 换成 RouterX 用户 Key，模型名保持你自己的调用名。
          </p>
          <RxCodeBlock :samples="samples" />
          <p v-if="!newTokenKey" class="text-xs text-muted">
            示例里的 Key 是占位符 —— 用上一步刚创建的明文替换它。
          </p>
        </div>

        <!-- 第 5 步：验证 -->
        <div v-else-if="step.n === 5" class="space-y-3">
          <div v-if="!hasCall">
            <p class="text-sm text-muted mb-2">发起调用后，这里会显示日志、用量和额度变化。</p>
            <UButton
              :loading="verifying"
              icon="i-lucide-refresh-cw"
              size="sm"
              @click="verifying ? stopVerify(false) : startVerify()"
            >
              {{ verifying ? '正在等待调用…（点击停止）' : '开始检测' }}
            </UButton>
          </div>

          <template v-else>
            <RxKeyValueList
              :items="[
                { label: '累计调用次数', value: billing?.call_count },
                { label: '累计消耗额度', value: formatQuota(billing?.total_quota) },
                { label: '账户剩余额度', value: formatQuota(auth.user?.quota) },
                { label: '最近一次模型', value: latestLog?.model, mono: true },
                { label: '本次消耗', value: formatQuotaFine(latestLog?.quota_used) },
                { label: '命中通道', value: latestLog?.channel_id ?? '--' },
                { label: '调用时间', value: formatDateTime(latestLog?.created_at) }
              ]"
            />
            <RxErrorHint
              v-if="latestLog?.error_code"
              :code="latestLog.error_code"
              :error-source="latestLog.error_source"
              :upstream-status="latestLog.upstream_status"
              :request-id="latestLog.request_id ?? undefined"
              :error-msg="latestLog.error_msg"
            />
            <UButton to="/dashboard/logs" size="sm" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-right">
              查看完整调用日志
            </UButton>
          </template>
        </div>

        <!-- 第 1 步 -->
        <RxKeyValueList v-else :items="step.evidence" />
      </UCard>
    </div>

    <RxSecretRevealDialog
      v-model:open="showReveal"
      :secret="newTokenKey"
    />
  </div>
</template>
