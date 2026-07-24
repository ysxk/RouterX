<script setup lang="ts">
import type { FormOf, ApiResponse, ChannelInfo, CreateChannelRequest, FetchChannelModelsResult, PaginatedResponse, TestChannelResult, UpdateChannelRequest } from '~/types/api'
import { useConfirm } from '~/composables/useConfirm'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '通道管理',
  section: 'manage',
  level: 'L1'
})

const { apiGet, apiPost, apiPut, apiPatch, apiDelete } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const columns = [
  { key: 'name', label: '通道' },
  { key: 'models', label: '支持模型' },
  { key: 'secret', label: '密钥 / Base URL' },
  { key: 'health', label: '健康状态' },
  { key: 'routing', label: '路由' },
  { key: 'actions', label: '操作' }
]

const listState = computed<'loading' | 'ready' | 'empty'>(() => {
  if (loading.value && channels.value.length === 0) return 'loading'
  return channels.value.length ? 'ready' : 'empty'
})

const channels = ref<ChannelInfo[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const loading = ref(false)

const showCreate = ref(false)
const createForm = reactive<FormOf<CreateChannelRequest>>({
  idx: 0,
  type: 1,
  name: '',
  models: '',
  base_url: '',
  base_urls: [],
  api_key: '',
  api_keys: [],
  key_selection_mode: 'round_robin',
  upstreams: [],
  model_rewrites: {},
  group: '',
  upstream_options: {},
  priority: 100,
  weight: 10,
  status: 1,
})
const createBaseURLsText = ref('')
const createAPIKeysText = ref('')
const createUpstreamsText = ref('')
const createModelRewritesText = ref('{}')
const createOptionsText = ref('{}')
const createLoading = ref(false)

const editChannel = ref<ChannelInfo | null>(null)
const editForm = reactive<FormOf<UpdateChannelRequest>>({})
const editBaseURLsText = ref('')
const editAPIKeysText = ref('')
const editUpstreamsText = ref('')
const editModelRewritesText = ref('')
const editOptionsText = ref('')
const editLoading = ref(false)

const testingId = ref<number | null>(null)
const fetchingModelsId = ref<number | null>(null)
const testResult = ref<TestChannelResult | null>(null)
const fetchedModels = ref<{ name: string, models: string[] } | null>(null)
const showTestResult = computed({
  get: () => !!testResult.value,
  set: (open: boolean) => {
    if (!open) testResult.value = null
  }
})
const showFetchedModels = computed({
  get: () => !!fetchedModels.value,
  set: (open: boolean) => {
    if (!open) fetchedModels.value = null
  }
})
const showEdit = computed({
  get: () => !!editChannel.value,
  set: (open: boolean) => {
    if (!open) editChannel.value = null
  }
})

const channelTypeItems = [
  { label: 'OpenAI', value: 1 },
  { label: 'Azure', value: 2 },
  { label: 'Claude', value: 3 },
  { label: 'Gemini', value: 4 },
  { label: 'Qwen', value: 5 },
  { label: 'DeepSeek', value: 6 },
  { label: 'xAI', value: 7 },
  { label: 'RouterX', value: 8 },
  { label: 'OpenAI Compat', value: 100 },
]

const statusItems = [
  { label: '启用', value: 1 },
  { label: '禁用', value: 0 },
  { label: '维护', value: 2 },
]

const keySelectionItems = [
  { label: '轮询', value: 'round_robin' },
  { label: '随机', value: 'random' },
]

type KeySelectionMode = 'round_robin' | 'random'

/** 通道详情里 key_selection_mode 是自由字符串，写回请求前收窄成受支持的取值。 */
function toKeySelectionMode(value: string | undefined): KeySelectionMode | undefined {
  return value === 'round_robin' || value === 'random' ? value : undefined
}

const channelTypeLabels: Record<number, string> = Object.fromEntries(channelTypeItems.map(item => [item.value, item.label]))

async function fetchChannels() {
  loading.value = true
  try {
    const res = await apiGet<PaginatedResponse<ChannelInfo>>(`/v0/admin/channel?page=${page.value}&page_size=${pageSize}`)
    channels.value = res.data?.data || []
    total.value = res.data?.total || 0
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  let payload: CreateChannelRequest
  try {
    payload = buildCreatePayload()
  } catch (err) {
    toast.add({ title: '配置格式有误', description: err instanceof Error ? err.message : '请检查 JSON 配置', color: 'warning' })
    return
  }
  if (!payload.name || !payload.models || !hasAnyKey(payload)) {
    toast.add({ title: '提示', description: '请填写名称、模型和至少一个 API Key', color: 'warning' })
    return
  }
  createLoading.value = true
  try {
    await apiPost('/v0/admin/channel', payload)
    toast.add({ title: '成功', description: '通道已创建', color: 'success' })
    showCreate.value = false
    resetCreateForm()
    await fetchChannels()
  } finally {
    createLoading.value = false
  }
}

async function handleEdit() {
  if (!editChannel.value) return
  let payload: UpdateChannelRequest
  try {
    payload = buildEditPayload()
  } catch (err) {
    toast.add({ title: '配置格式有误', description: err instanceof Error ? err.message : '请检查 JSON 配置', color: 'warning' })
    return
  }
  editLoading.value = true
  try {
    await apiPut(`/v0/admin/channel/${editChannel.value.id}`, payload)
    toast.add({ title: '成功', description: '通道已更新', color: 'success' })
    editChannel.value = null
    await fetchChannels()
  } finally {
    editLoading.value = false
  }
}

async function handleTest(channel: ChannelInfo) {
  testingId.value = channel.id
  testResult.value = null
  try {
    const res = await apiPost<ApiResponse<TestChannelResult>>(`/v0/admin/channel/${channel.id}/test`)
    testResult.value = res.data || null
  } finally {
    testingId.value = null
  }
}

async function handleFetchModels(channel: ChannelInfo) {
  fetchingModelsId.value = channel.id
  fetchedModels.value = null
  try {
    const res = await apiGet<ApiResponse<FetchChannelModelsResult>>(`/v0/admin/channel/${channel.id}/models`)
    fetchedModels.value = { name: channel.name, models: res.data?.models || [] }
  } finally {
    fetchingModelsId.value = null
  }
}

async function handleToggle(channel: ChannelInfo) {
  const action = channel.status === 1 ? 'disable' : 'enable'
  await apiPatch(`/v0/admin/channel/${channel.id}/${action}`)
  toast.add({ title: '成功', description: channel.status === 1 ? '通道已禁用' : '通道已启用', color: 'success' })
  await fetchChannels()
}

async function handleDelete(channel: ChannelInfo) {
  const ok = await confirm({
    title: `删除通道「${channel.name}」？`,
    description: '删除后该通道的密钥和配置都会丢失。',
    consequences: [
      '只由这个通道承接的模型会开始返回 no_available_channel',
      '上游密钥无法找回，需要重新配置',
      '如果只是临时下线，用「禁用」而不是删除'
    ],
    confirmLabel: '删除',
    color: 'error',
    requireText: channel.name
  })
  if (!ok) return
  await apiDelete(`/v0/admin/channel/${channel.id}`)
  toast.add({ title: '已删除', description: `${channel.name} 已删除`, color: 'success' })
  await fetchChannels()
}

function startEdit(ch: ChannelInfo) {
  editChannel.value = ch
  for (const key of Object.keys(editForm) as Array<keyof UpdateChannelRequest>) {
    editForm[key] = undefined
  }
  editForm.idx = ch.idx
  editForm.type = ch.type
  editForm.name = ch.name
  editForm.models = ch.models
  editForm.base_url = ch.base_url
  editForm.key_selection_mode = toKeySelectionMode(ch.key_selection_mode)
  editForm.group = ch.group
  editForm.priority = ch.priority
  editForm.weight = ch.weight
  editForm.status = ch.status
  editBaseURLsText.value = (ch.base_urls || []).join('\n')
  editAPIKeysText.value = ''
  editUpstreamsText.value = ''
  editModelRewritesText.value = JSON.stringify(ch.model_rewrites || {}, null, 2)
  editOptionsText.value = JSON.stringify(ch.upstream_options || {}, null, 2)
}

function buildCreatePayload(): CreateChannelRequest {
  return {
    ...createForm,
    base_urls: parseList(createBaseURLsText.value),
    api_keys: parseList(createAPIKeysText.value),
    upstreams: parseUpstreams(createUpstreamsText.value),
    model_rewrites: parseStringObject(createModelRewritesText.value),
    upstream_options: parseObject(createOptionsText.value),
  }
}

function buildEditPayload(): UpdateChannelRequest {
  const payload: UpdateChannelRequest = { ...editForm }
  payload.base_urls = parseList(editBaseURLsText.value)
  if (editAPIKeysText.value.trim()) {
    payload.api_keys = parseList(editAPIKeysText.value)
  }
  if (editUpstreamsText.value.trim()) {
    payload.upstreams = parseUpstreams(editUpstreamsText.value)
  }
  if (editModelRewritesText.value.trim()) {
    payload.model_rewrites = parseStringObject(editModelRewritesText.value)
  }
  if (editOptionsText.value.trim()) {
    payload.upstream_options = parseObject(editOptionsText.value)
  }
  return payload
}

function resetCreateForm() {
  createForm.idx = 0
  createForm.type = 1
  createForm.name = ''
  createForm.models = ''
  createForm.base_url = ''
  createForm.api_key = ''
  createForm.key_selection_mode = 'round_robin'
  createForm.group = ''
  createForm.priority = 100
  createForm.weight = 10
  createForm.status = 1
  createBaseURLsText.value = ''
  createAPIKeysText.value = ''
  createUpstreamsText.value = ''
  createModelRewritesText.value = '{}'
  createOptionsText.value = '{}'
}

function parseList(value: string) {
  return value.split(/[\n,]/).map(item => item.trim()).filter(Boolean)
}

function parseObject(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return {}
  const parsed = JSON.parse(trimmed)
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('JSON 必须是对象')
  }
  return parsed as Record<string, unknown>
}

function parseStringObject(value: string) {
  const parsed = parseObject(value)
  return Object.fromEntries(Object.entries(parsed).map(([key, item]) => [key, String(item)]))
}

function parseUpstreams(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return []
  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed)
    if (!Array.isArray(parsed)) throw new Error('上游键值对 JSON 必须是数组')
    return parsed.map(item => ({
      base_url: String(item.base_url || '').trim(),
      api_key: String(item.api_key || '').trim(),
    })).filter(item => item.base_url || item.api_key)
  }
  return trimmed.split('\n').map((line) => {
    const [baseURL = '', apiKey = ''] = line.split('|')
    return { base_url: baseURL.trim(), api_key: apiKey.trim() }
  }).filter(item => item.base_url || item.api_key)
}

function hasAnyKey(payload: CreateChannelRequest) {
  return !!payload.api_key?.trim()
    || (payload.api_keys?.length ?? 0) > 0
    || (payload.upstreams ?? []).some(item => item.api_key?.trim())
}

onMounted(() => fetchChannels())
watch(page, () => fetchChannels())
</script>

<template>
  <div>
    <RxPageHeader description="通道是模型调用的上游出口。小白模式只需要单个 Base URL 加单个 API Key；多 Key、多 Base URL 和 upstreams 绑定在「高级配置」里。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="showCreate = true">添加通道</UButton>
      </template>
    </RxPageHeader>

    <RxDataTable
      v-model:page="page"
      :columns="columns"
      :rows="channels"
      :state="listState"
      :total="total"
      :page-size="pageSize"
      @retry="fetchChannels"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-network"
          title="还没有上游通道"
          description="至少需要一个启用的通道，模型调用才能找到可用上游。小白模式只要填 Base URL 和 API Key。"
          :action="{ label: '添加首个通道', icon: 'i-lucide-plus' }"
          @action="showCreate = true"
        />
      </template>

      <template #name-cell="{ row }">
        <div>
          <p class="font-medium">{{ row.original.name }}</p>
          <p class="text-xs text-muted">
            {{ channelTypeLabels[row.original.type] ?? `type ${row.original.type}` }}
            <span v-if="row.original.group" class="ml-1">· 分组 {{ row.original.group }}</span>
          </p>
        </div>
      </template>

      <template #models-cell="{ row }">
        <p class="text-xs font-mono max-w-xs truncate" :title="row.original.models">
          {{ row.original.models || '未配置' }}
        </p>
        <p v-if="row.original.model_rewrites && Object.keys(row.original.model_rewrites).length" class="text-xs text-muted">
          含 {{ Object.keys(row.original.model_rewrites).length }} 条模型重写
        </p>
      </template>

      <template #secret-cell="{ row }">
        <RxSecretMasked :count="row.original.api_key_count" />
        <p v-if="row.original.base_urls?.length" class="text-xs text-muted mt-0.5">
          {{ row.original.base_urls.length }} 个 Base URL
        </p>
        <p v-else-if="row.original.base_url" class="text-xs text-muted mt-0.5 truncate max-w-[14rem]">
          {{ row.original.base_url }}
        </p>
      </template>

      <template #health-cell="{ row }">
        <RxChannelHealthBadge :channel="row.original" />
        <p v-if="row.original.response_ms" class="text-xs text-muted mt-0.5">
          {{ row.original.response_ms }} ms
        </p>
      </template>

      <template #routing-cell="{ row }">
        <span class="text-xs text-muted tabular-nums">
          优先级 {{ row.original.priority ?? 0 }} · 权重 {{ row.original.weight ?? 0 }}
        </span>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex flex-wrap gap-1">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            :loading="testingId === row.original.id"
            @click="handleTest(row.original)"
          >
            测试
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            :loading="fetchingModelsId === row.original.id"
            @click="handleFetchModels(row.original)"
          >
            拉取模型
          </UButton>
          <UButton size="xs" color="neutral" variant="ghost" @click="startEdit(row.original)">编辑</UButton>
          <UButton size="xs" color="warning" variant="ghost" @click="handleToggle(row.original)">
            {{ row.original.status === 1 ? '禁用' : '启用' }}
          </UButton>
          <UButton size="xs" color="error" variant="ghost" @click="handleDelete(row.original)">删除</UButton>
        </div>
      </template>
    </RxDataTable>

    <!-- 创建：小白模式在前，高级配置折叠 -->
    <RxFormModal
      v-model:open="showCreate"
      title="添加通道"
      submit-label="创建"
      :loading="createLoading"
      width="max-w-2xl"
      @submit="handleCreate"
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <UFormField label="通道名称" required>
          <UInput v-model="createForm.name" placeholder="例如 openai-main" />
        </UFormField>
        <UFormField label="Provider 类型" required>
          <USelect v-model="createForm.type" :items="channelTypeItems" />
        </UFormField>
        <UFormField label="Base URL" class="md:col-span-2">
          <UInput v-model="createForm.base_url" placeholder="https://api.openai.com" />
        </UFormField>
        <UFormField label="API Key" required class="md:col-span-2">
          <UInput v-model="createForm.api_key" type="password" placeholder="上游厂商的密钥" autocomplete="off" />
          <template #help>保存后不会回显明文，只能替换。</template>
        </UFormField>
        <UFormField label="支持模型" required class="md:col-span-2">
          <UInput v-model="createForm.models" placeholder="gpt-4o-mini,gpt-4o；* 表示全部" />
          <template #help>逗号分隔；创建后可以用「拉取模型」从上游获取真实列表。</template>
        </UFormField>
      </div>

      <UCollapsible>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          trailing-icon="i-lucide-chevron-down"
          class="w-full justify-between"
        >
          高级配置（多 Key、多 Base URL、模型重写、路由）
        </UButton>
        <template #content>
          <div class="pt-3 space-y-3">
            <UAlert
              color="info"
              variant="subtle"
              icon="i-lucide-info"
              description="upstreams 里的 Base URL 和 Key 是绑定关系；外层 api_keys 和 base_urls 是简化能力，两者不会交叉组合。"
            />
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <UFormField label="多个 Base URL">
                <UTextarea v-model="createBaseURLsText" :rows="3" placeholder="每行一个" />
              </UFormField>
              <UFormField label="多个 API Key">
                <UTextarea v-model="createAPIKeysText" :rows="3" placeholder="每行一个" />
              </UFormField>
              <UFormField label="Key 选择策略">
                <USelect v-model="createForm.key_selection_mode" :items="keySelectionItems" />
              </UFormField>
              <UFormField label="通道分组">
                <UInput v-model="createForm.group" placeholder="留空为默认" />
              </UFormField>
              <UFormField label="优先级" help="数值大的先选。">
                <UInput v-model.number="createForm.priority" type="number" />
              </UFormField>
              <UFormField label="权重" help="同优先级内按权重随机。">
                <UInput v-model.number="createForm.weight" type="number" />
              </UFormField>
              <UFormField label="upstreams（JSON 数组）" class="md:col-span-2">
                <UTextarea v-model="createUpstreamsText" :rows="3" placeholder='[{"base_url":"...","api_key":"..."}]' />
              </UFormField>
              <UFormField label="模型重写（JSON 对象）" class="md:col-span-2">
                <UTextarea v-model="createModelRewritesText" :rows="2" />
                <template #help>只改传给上游的模型名，不影响账单里的原始请求模型。</template>
              </UFormField>
              <UFormField label="provider 参数（JSON 对象）" class="md:col-span-2">
                <UTextarea v-model="createOptionsText" :rows="2" />
              </UFormField>
            </div>
          </div>
        </template>
      </UCollapsible>
    </RxFormModal>

    <!-- 编辑 -->
    <RxFormModal
      v-model:open="showEdit"
      title="编辑通道"
      :loading="editLoading"
      width="max-w-2xl"
      @submit="handleEdit"
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <UFormField label="通道名称">
          <UInput v-model="editForm.name" />
        </UFormField>
        <UFormField label="Provider 类型">
          <USelect v-model="editForm.type" :items="channelTypeItems" />
        </UFormField>
        <UFormField label="Base URL" class="md:col-span-2">
          <UInput v-model="editForm.base_url" />
        </UFormField>
        <UFormField label="支持模型" class="md:col-span-2">
          <UInput v-model="editForm.models" />
        </UFormField>
        <UFormField label="状态">
          <USelect v-model="editForm.status" :items="statusItems" />
        </UFormField>
        <UFormField label="通道分组">
          <UInput v-model="editForm.group" />
        </UFormField>
      </div>

      <UCollapsible>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          trailing-icon="i-lucide-chevron-down"
          class="w-full justify-between"
        >
          高级配置
        </UButton>
        <template #content>
          <div class="pt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            <UFormField label="多个 Base URL">
              <UTextarea v-model="editBaseURLsText" :rows="3" placeholder="每行一个" />
            </UFormField>
            <UFormField label="替换 API Key">
              <UTextarea v-model="editAPIKeysText" :rows="3" placeholder="留空表示不修改；每行一个" />
              <template #help>留空即保持原有密钥不变。</template>
            </UFormField>
            <UFormField label="Key 选择策略">
              <USelect v-model="editForm.key_selection_mode" :items="keySelectionItems" />
            </UFormField>
            <UFormField label="优先级">
              <UInput v-model.number="editForm.priority" type="number" />
            </UFormField>
            <UFormField label="权重">
              <UInput v-model.number="editForm.weight" type="number" />
            </UFormField>
            <UFormField label="upstreams（JSON 数组）" class="md:col-span-2">
              <UTextarea v-model="editUpstreamsText" :rows="3" placeholder="留空表示不修改" />
            </UFormField>
            <UFormField label="模型重写（JSON 对象）" class="md:col-span-2">
              <UTextarea v-model="editModelRewritesText" :rows="2" />
            </UFormField>
            <UFormField label="provider 参数（JSON 对象）" class="md:col-span-2">
              <UTextarea v-model="editOptionsText" :rows="2" />
            </UFormField>
          </div>
        </template>
      </UCollapsible>
    </RxFormModal>

    <!-- 测试结果即「添加通道」的成功证据（§1 证据链） -->
    <UModal v-model:open="showTestResult" title="通道测试结果">
      <template #body>
        <div v-if="testResult" class="space-y-3">
          <RxStateBanner
            :state="testResult.success ? 'ready' : 'error'"
            :title="testResult.success ? '连通性正常' : '测试失败'"
            :description="testResult.success
              ? '通道能正常访问上游，可以承接模型调用。'
              : (testResult.error || '上游没有返回可用响应。')"
          />
          <RxKeyValueList
            :items="[
              { label: '响应耗时', value: testResult.response_ms ? `${testResult.response_ms} ms` : '--' },
              { label: '可用模型数', value: testResult.model_count ?? '--' }
            ]"
          />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="showFetchedModels" :title="`${fetchedModels?.name ?? ''} 的模型列表`">
      <template #body>
        <div v-if="fetchedModels" class="space-y-3">
          <div class="flex items-center justify-between">
            <p class="text-sm text-muted">共 {{ fetchedModels.models.length }} 个模型</p>
            <RxCopyButton :value="fetchedModels.models.join(',')" label="复制为逗号分隔" size="xs" variant="outline" />
          </div>
          <pre class="text-xs font-mono bg-elevated rounded p-3 max-h-80 overflow-auto">{{ fetchedModels.models.join('\n') }}</pre>
          <p class="text-xs text-muted">可以直接把上面的列表粘进通道的「支持模型」字段。</p>
        </div>
      </template>
    </UModal>
  </div>
</template>
