<script setup lang="ts">
import type { ApiResponse, TokenInfo, CreateTokenResponse } from '~/types/api'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota, formatQuotaFine } from '~/utils/quota'
import { formatDateTime, formatRelativeTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: 'API 令牌',
  section: 'mine',
  level: 'L0'
})

const { apiPost, apiPut, apiDelete } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const list = usePaginatedList<TokenInfo>({ url: '/v0/user/token', syncQuery: false })
const { items, page, pageSize, total, state, error, refresh } = list

/** 表单里字段都有具体初值；expired_at 的 null 表示「永不过期」。 */
interface CreateTokenForm {
  name: string
  quota_limit: number
  unlimited: boolean
  leak_risk_enabled: boolean
  expired_at: number | null
}

interface EditTokenForm {
  name?: string
  status?: number
  quota_limit?: number
  unlimited?: boolean
  leak_risk_enabled?: boolean
  expired_at?: number | null
}

const showCreate = ref(false)
const createForm = reactive<CreateTokenForm>({
  name: '',
  quota_limit: -1,
  unlimited: true,
  leak_risk_enabled: true,
  expired_at: null
})
const createLoading = ref(false)

/** 明文只在这里出现一次，交给 RxSecretRevealDialog 管理生命周期。 */
const newTokenKey = ref<string | null>(null)
const showReveal = ref(false)

const editingToken = ref<TokenInfo | null>(null)
const editForm = reactive<EditTokenForm>({
  name: undefined,
  status: undefined,
  quota_limit: undefined,
  unlimited: undefined,
  leak_risk_enabled: undefined,
  expired_at: undefined
})
const editLoading = ref(false)
const showEdit = computed({
  get: () => !!editingToken.value,
  set: (open: boolean) => {
    if (!open) editingToken.value = null
  }
})

const columns = [
  { key: 'name', label: '名称' },
  { key: 'status', label: '状态' },
  { key: 'quota', label: '额度（剩余/已用）' },
  { key: 'last_used', label: '最近使用' },
  { key: 'expired_at', label: '过期时间' },
  { key: 'actions', label: '操作' }
]

async function handleCreate() {
  if (!createForm.name.trim()) {
    toast.add({ title: '提示', description: '请输入令牌名称', color: 'warning' })
    return
  }
  createLoading.value = true
  try {
    // 只有创建/轮换的响应带 key 明文，列表接口的 Token 是没有这个字段的。
    const res = await apiPost<ApiResponse<CreateTokenResponse>>('/v0/user/token', createForm)
    showCreate.value = false
    createForm.name = ''
    if (res.data?.key) {
      newTokenKey.value = res.data.key
      showReveal.value = true
    }
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    createLoading.value = false
  }
}

async function handleRotate(token: TokenInfo) {
  const ok = await confirm({
    title: `轮换「${token.name}」？`,
    description: '会生成新的密钥并立即作废旧密钥。',
    consequences: [
      '所有仍在使用旧密钥的服务会立刻收到 invalid_api_key',
      '新明文同样只展示一次'
    ],
    confirmLabel: '轮换密钥',
    color: 'warning'
  })
  if (!ok) return
  try {
    const res = await apiPost<ApiResponse<CreateTokenResponse>>(`/v0/user/token/${token.id}/rotate`)
    if (res.data?.key) {
      newTokenKey.value = res.data.key
      showReveal.value = true
    }
    await refresh()
  } catch {
    // useApi 已 toast
  }
}

async function handleDisable(token: TokenInfo) {
  const ok = await confirm({
    title: `禁用「${token.name}」？`,
    description: '禁用后使用该密钥的调用会立即返回 token_forbidden。',
    confirmLabel: '禁用',
    color: 'warning'
  })
  if (!ok) return
  await apiPost(`/v0/user/token/${token.id}/disable`)
  toast.add({ title: '已禁用', description: `${token.name} 已停用`, color: 'success' })
  await refresh()
}

async function handleReportLeak(token: TokenInfo) {
  const ok = await confirm({
    title: `上报「${token.name}」泄露？`,
    description: '用于密钥意外提交到代码仓库、日志或截图外泄的情况。',
    consequences: [
      '该密钥会被立即吊销',
      '事件会进入风险视图供管理员追溯',
      '需要另建或轮换出新密钥才能继续调用'
    ],
    confirmLabel: '确认已泄露',
    color: 'error',
    requireText: token.name
  })
  if (!ok) return
  await apiPost(`/v0/user/token/${token.id}/report-leak`, { reason: 'user_reported' })
  toast.add({ title: '已上报', description: '密钥已吊销，请创建新密钥', color: 'success' })
  await refresh()
}

async function handleDelete(token: TokenInfo) {
  const ok = await confirm({
    title: `删除「${token.name}」？`,
    description: '删除后无法恢复。',
    consequences: ['使用该密钥的调用会立即失败'],
    confirmLabel: '删除',
    color: 'error'
  })
  if (!ok) return
  await apiDelete(`/v0/user/token/${token.id}`)
  toast.add({ title: '已删除', description: `${token.name} 已删除`, color: 'success' })
  await refresh()
}

function startEdit(token: TokenInfo) {
  editingToken.value = token
  editForm.name = token.name
  editForm.status = token.status
  editForm.quota_limit = token.unlimited ? 0 : token.quota_limit
  editForm.unlimited = token.unlimited
  editForm.leak_risk_enabled = token.leak_risk_enabled
  editForm.expired_at = undefined
}

async function handleEdit() {
  if (!editingToken.value) return
  editLoading.value = true
  try {
    await apiPut(`/v0/user/token/${editingToken.value.id}`, editForm)
    toast.add({ title: '已保存', description: '令牌已更新', color: 'success' })
    editingToken.value = null
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    editLoading.value = false
  }
}

watch(() => createForm.unlimited, (unlimited) => {
  createForm.quota_limit = unlimited ? -1 : 0
})

watch(() => editForm.unlimited, (unlimited) => {
  if (!editingToken.value || unlimited === undefined) return
  editForm.quota_limit = unlimited ? -1 : 0
})
</script>

<template>
  <div>
    <RxPageHeader description="API Key 是调用 /v1 转发接口的唯一凭据；控制台登录用的 JWT 不能用于模型调用。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="showCreate = true">创建令牌</UButton>
      </template>
    </RxPageHeader>

    <RxDataTable
      v-model:page="page"
      :columns="columns"
      :rows="items"
      :state="state"
      :error="error"
      :total="total"
      :page-size="pageSize"
      empty="noToken"
      @retry="refresh"
    >
      <template #name-cell="{ row }">
        <div>
          <p class="font-medium">{{ row.original.name }}</p>
          <RxSecretMasked present class="mt-0.5" />
        </div>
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

      <template #expired_at-cell="{ row }">
        <span class="text-sm whitespace-nowrap">
          {{ row.original.expired_at ? formatDateTime(row.original.expired_at) : '永不过期' }}
        </span>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex flex-wrap gap-1">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            :to="`/dashboard/tokens/${row.original.id}`"
          >
            详情
          </UButton>
          <UButton size="xs" color="neutral" variant="ghost" @click="startEdit(row.original)">编辑</UButton>
          <UButton size="xs" color="neutral" variant="ghost" @click="handleRotate(row.original)">轮换</UButton>
          <UButton
            v-if="row.original.status === 1"
            size="xs"
            color="warning"
            variant="ghost"
            @click="handleDisable(row.original)"
          >
            禁用
          </UButton>
          <UButton size="xs" color="error" variant="ghost" @click="handleReportLeak(row.original)">
            上报泄露
          </UButton>
          <UButton size="xs" color="error" variant="ghost" @click="handleDelete(row.original)">删除</UButton>
        </div>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showCreate"
      title="创建 API 令牌"
      submit-label="创建"
      :loading="createLoading"
      @submit="handleCreate"
    >
      <UFormField label="名称" required>
        <UInput v-model="createForm.name" placeholder="例如 生产环境" />
      </UFormField>
      <UFormField label="剩余可消耗额度">
        <RxQuotaInput
          v-model="createForm.quota_limit"
          v-model:unlimited="createForm.unlimited"
          allow-unlimited
        />
        <template #help>
          创建有限额度的 Key 不会扣除账户余额，只设置这把 Key 的可消耗上限；实际消费仍以账户余额为准。
        </template>
      </UFormField>
      <UFormField label="泄露风控">
        <UCheckbox v-model="createForm.leak_risk_enabled" label="自动禁用疑似泄露的 Key" />
      </UFormField>
    </RxFormModal>

    <RxFormModal
      v-model:open="showEdit"
      title="编辑令牌"
      :loading="editLoading"
      @submit="handleEdit"
    >
      <UFormField label="名称">
        <UInput v-model="editForm.name" />
      </UFormField>
      <UFormField label="状态">
        <USelect
          v-model="editForm.status"
          :items="[{ label: '启用', value: 1 }, { label: '禁用', value: 0 }]"
          placeholder="不修改"
        />
      </UFormField>
      <UFormField label="剩余可消耗额度">
        <RxQuotaInput
          v-model="editForm.quota_limit"
          v-model:unlimited="editForm.unlimited"
          allow-unlimited
        />
      </UFormField>
      <UFormField label="泄露风控">
        <UCheckbox v-model="editForm.leak_risk_enabled" label="自动禁用疑似泄露的 Key" />
      </UFormField>
    </RxFormModal>

    <!-- 明文只展示这一次，关闭后不可再查看 -->
    <RxSecretRevealDialog
      v-model:open="showReveal"
      :secret="newTokenKey"
      @close="newTokenKey = null"
    />
  </div>
</template>
