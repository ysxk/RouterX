<script setup lang="ts">
import type {
  PaginatedResponse,
  UserBrief,
  UserGroupInfo,
  CreateUserRequest,
  UpdateUserRequest,
  UpdateQuotaRequest,
} from '~/types/api'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota } from '~/utils/quota'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '用户管理'
})

const quotaUnit = QUOTA_PER_UNIT
const auth = useAuthStore()
const { apiGet, apiPost, apiPut, apiPatch, apiDelete } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const columns = [
  { key: 'username', label: '用户' },
  { key: 'role', label: '角色' },
  { key: 'quota', label: '额度', class: 'text-right' },
  { key: 'group', label: '分组' },
  { key: 'status', label: '状态' },
  { key: 'actions', label: '操作' }
]

const listState = computed<'loading' | 'ready' | 'empty'>(() => {
  if (loading.value && users.value.length === 0) return 'loading'
  return users.value.length ? 'ready' : 'empty'
})

/**
 * 普通管理员只能管理普通用户 —— 不能删除或降级管理员和超管（§5.2 权限边界）。
 * 超管也不该在列表里给自己留删除入口。
 */
function canManage(user: UserBrief): boolean {
  if (user.id === auth.user?.id) return false
  if (user.role >= 1) return auth.isSuperAdmin
  return true
}

const users = ref<UserBrief[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const keyword = ref('')
const roleFilter = ref<number | undefined>()
const statusFilter = ref<number | undefined>()
const groupFilterText = ref('')
const loading = ref(false)

/**
 * 表单形状和请求体不完全一样：表单里所有字段都有具体初值（不存在「未填」态），
 * 而 group_id 的 null 是有意义的 —— 它表示「清除分组」，不能退化成 undefined。
 */
interface CreateUserForm {
  username: string
  password: string
  display_name: string
  email: string
  role: number
  quota: number
  group_id: number | null
}

interface EditUserForm {
  display_name: string
  email: string
  status: number
  group_id: number | null
}

const showCreate = ref(false)
const createForm = reactive<CreateUserForm>({
  username: '',
  password: '',
  display_name: '',
  email: '',
  role: 0,
  quota: quotaUnit,
  group_id: null,
})
const createQuotaText = ref('1')
const createGroupText = ref('')

/**
 * 分组下拉的数据源。
 * 之前这里是让管理员手输一个裸数字 group_id —— 既记不住也校验不了。
 */
const groups = ref<UserGroupInfo[]>([])

const groupItems = computed(() => [
  { label: '默认分组（无）', value: '' },
  ...groups.value.map(g => ({ label: `${g.name}（×${(g.ratio ?? 1).toFixed(2)}）`, value: String(g.id) }))
])

const groupFilterItems = computed(() => [
  { label: '全部分组', value: '' },
  ...groups.value.map(g => ({ label: g.name ?? String(g.id), value: String(g.id) }))
])

async function fetchGroups() {
  try {
    const res = await apiGet<PaginatedResponse<UserGroupInfo>>('/v0/admin/groups?page=1&page_size=100', { silent: true })
    groups.value = res.data?.data ?? []
  } catch {
    // 分组拿不到时仍可管理用户，只是下拉为空
  }
}

function groupLabel(groupID: number | null | undefined): string {
  if (groupID === null || groupID === undefined) return '默认'
  return groups.value.find(g => g.id === groupID)?.name ?? `#${groupID}`
}
const createLoading = ref(false)

const editUser = ref<UserBrief | null>(null)
const editForm = reactive<EditUserForm>({
  display_name: '',
  email: '',
  status: 1,
  group_id: null,
})
const editGroupText = ref('')
const editLoading = ref(false)
const showEdit = computed({
  get: () => !!editUser.value,
  set: (open: boolean) => {
    if (!open) editUser.value = null
  }
})

const quotaUser = ref<UserBrief | null>(null)
const quotaForm = reactive<UpdateQuotaRequest>({ quota: 0 })
const quotaText = ref('0')
const quotaLoading = ref(false)
const showQuota = computed({
  get: () => !!quotaUser.value,
  set: (open: boolean) => {
    if (!open) quotaUser.value = null
  }
})

const roleItems = [
  { label: '用户', value: 0 },
]

const roleFilterItems = [
  { label: '全部角色', value: undefined },
  { label: '用户', value: 0 },
  { label: '管理员', value: 1 },
  { label: '超级管理员', value: 2 },
]

const statusItems = [
  { label: '启用', value: 1 },
  { label: '禁用', value: 0 },
]

const statusFilterItems = [
  { label: '全部状态', value: undefined },
  ...statusItems,
]

async function fetchUsers() {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(page.value),
      page_size: String(pageSize),
    })
    if (keyword.value.trim()) params.set('keyword', keyword.value.trim())
    if (roleFilter.value !== undefined) params.set('role', String(roleFilter.value))
    if (statusFilter.value !== undefined) params.set('status', String(statusFilter.value))
    let groupID: number | null
    try {
      groupID = parseOptionalID(groupFilterText.value)
    } catch (err) {
      toast.add({ title: '筛选条件有误', description: err instanceof Error ? err.message : '请检查分组 ID', color: 'warning' })
      return
    }
    if (groupID !== null) params.set('group_id', String(groupID))
    const res = await apiGet<PaginatedResponse<UserBrief>>(`/v0/admin/user?${params}`)
    users.value = res.data?.data || []
    total.value = res.data?.total || 0
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  let payload: CreateUserRequest
  try {
    payload = buildCreatePayload()
  } catch (err) {
    toast.add({ title: '配置格式有误', description: err instanceof Error ? err.message : '请检查额度或分组 ID', color: 'warning' })
    return
  }
  if (!payload.username.trim() || !payload.password) {
    toast.add({ title: '提示', description: '请填写用户名和密码', color: 'warning' })
    return
  }
  createLoading.value = true
  try {
    await apiPost('/v0/admin/user', payload)
    toast.add({ title: '成功', description: '用户已创建', color: 'success' })
    showCreate.value = false
    resetCreateForm()
    await fetchUsers()
  } finally {
    createLoading.value = false
  }
}

async function handleEdit() {
  if (!editUser.value) return
  let payload: UpdateUserRequest
  try {
    payload = buildEditPayload()
  } catch (err) {
    toast.add({ title: '配置格式有误', description: err instanceof Error ? err.message : '请检查分组 ID', color: 'warning' })
    return
  }
  editLoading.value = true
  try {
    await apiPut(`/v0/admin/user/${editUser.value.id}`, payload)
    toast.add({ title: '成功', description: '用户已更新', color: 'success' })
    editUser.value = null
    await fetchUsers()
  } finally {
    editLoading.value = false
  }
}

async function handleQuota() {
  if (!quotaUser.value) return
  try {
    quotaForm.quota = quotaToUnits(quotaText.value)
  } catch (err) {
    toast.add({ title: '配置格式有误', description: err instanceof Error ? err.message : '请检查额度', color: 'warning' })
    return
  }
  quotaLoading.value = true
  try {
    await apiPatch(`/v0/admin/user/${quotaUser.value.id}/quota`, quotaForm)
    toast.add({ title: '成功', description: '额度已调整', color: 'success' })
    quotaUser.value = null
    await fetchUsers()
  } finally {
    quotaLoading.value = false
  }
}

async function handleDelete(user: UserBrief) {
  const ok = await confirm({
    title: `删除用户「${user.username}」？`,
    description: '删除后该用户无法登录，其 API Key 也会立即失效。',
    consequences: [
      '该用户的所有 API Key 调用会返回 token_forbidden',
      '历史调用日志和额度流水仍会保留'
    ],
    confirmLabel: '删除',
    color: 'error',
    requireText: user.username
  })
  if (!ok) return
  await apiDelete(`/v0/admin/user/${user.id}`)
  toast.add({ title: '已删除', description: `${user.username} 已删除`, color: 'success' })
  await fetchUsers()
}

function startEdit(user: UserBrief) {
  editUser.value = user
  editForm.display_name = user.display_name || ''
  editForm.email = user.email || ''
  editForm.status = user.status
  editForm.group_id = user.group_id ?? null
  editGroupText.value = user.group_id ? String(user.group_id) : ''
}

function startQuota(user: UserBrief) {
  quotaUser.value = user
  quotaForm.quota = user.quota
  quotaText.value = quotaFromUnits(user.quota)
}

function buildCreatePayload(): CreateUserRequest {
  const groupID = parseOptionalID(createGroupText.value)
  createForm.quota = quotaToUnits(createQuotaText.value)
  createForm.group_id = groupID
  createForm.role = 0
  return {
    username: createForm.username.trim(),
    password: createForm.password,
    display_name: createForm.display_name.trim(),
    email: createForm.email.trim(),
    role: createForm.role,
    quota: createForm.quota,
    group_id: createForm.group_id,
  }
}

function buildEditPayload(): UpdateUserRequest {
  return {
    display_name: editForm.display_name.trim(),
    email: editForm.email.trim(),
    status: editForm.status,
    group_id: parseOptionalID(editGroupText.value),
  }
}

function resetCreateForm() {
  createForm.username = ''
  createForm.password = ''
  createForm.display_name = ''
  createForm.email = ''
  createForm.role = 0
  createForm.quota = quotaUnit
  createForm.group_id = null
  createQuotaText.value = '1'
  createGroupText.value = ''
}

function parseOptionalID(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error('分组 ID 必须是正整数')
  }
  return parsed
}

function quotaToUnits(value: string) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error('额度必须是非负数字')
  }
  return Math.round(parsed * quotaUnit)
}

function quotaFromUnits(value: number) {
  return (value / quotaUnit).toString()
}

function roleLabel(role: number) {
  if (role === 2) return '超级管理员'
  if (role === 1) return '管理员'
  return '用户'
}

function resetAndFetch() {
  page.value = 1
  fetchUsers()
}

onMounted(() => {
  fetchUsers()
  fetchGroups()
})
watch(page, () => fetchUsers())
</script>

<template>
  <div>
    <RxPageHeader description="额度调整会写入额度流水，可在「额度流水」中追溯。普通管理员不能创建或降级管理员账号。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="showCreate = true">创建用户</UButton>
      </template>
    </RxPageHeader>

    <div class="flex flex-wrap items-end gap-3 mb-4">
      <div class="min-w-[12rem]">
        <label class="block text-xs text-muted mb-1">搜索</label>
        <UInput v-model="keyword" placeholder="用户名或邮箱" class="w-full" @input="resetAndFetch" />
      </div>
      <div class="min-w-[9rem]">
        <label class="block text-xs text-muted mb-1">角色</label>
        <USelect v-model="roleFilter" :items="roleFilterItems" class="w-full" @change="resetAndFetch" />
      </div>
      <div class="min-w-[9rem]">
        <label class="block text-xs text-muted mb-1">状态</label>
        <USelect v-model="statusFilter" :items="statusFilterItems" class="w-full" @change="resetAndFetch" />
      </div>
      <div class="min-w-[10rem]">
        <label class="block text-xs text-muted mb-1">分组</label>
        <USelect
          v-model="groupFilterText"
          :items="groupFilterItems"
          placeholder="全部分组"
          class="w-full"
          @update:model-value="resetAndFetch"
        />
      </div>
    </div>

    <RxDataTable
      v-model:page="page"
      :columns="columns"
      :rows="users"
      :state="listState"
      :total="total"
      :page-size="pageSize"
      @retry="fetchUsers"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-users"
          title="没有匹配的用户"
          description="调整筛选条件，或创建一个新用户并为其分配额度和分组。"
          :action="{ label: '创建用户', icon: 'i-lucide-plus' }"
          @action="showCreate = true"
        />
      </template>

      <template #username-cell="{ row }">
        <div>
          <p class="font-medium">{{ row.original.username }}</p>
          <p v-if="row.original.display_name" class="text-xs text-muted">
            {{ row.original.display_name }}
          </p>
          <p v-if="row.original.email" class="text-xs text-dimmed">{{ row.original.email }}</p>
        </div>
      </template>

      <template #role-cell="{ row }">
        <UBadge
          :color="row.original.role === 2 ? 'error' : row.original.role === 1 ? 'warning' : 'neutral'"
          variant="subtle"
        >
          {{ roleLabel(row.original.role) }}
        </UBadge>
      </template>

      <template #quota-cell="{ row }">
        <span class="tabular-nums">{{ formatQuota(row.original.quota) }}</span>
      </template>

      <template #group-cell="{ row }">
        <span class="text-sm">{{ groupLabel(row.original.group_id) }}</span>
      </template>

      <template #status-cell="{ row }">
        <UBadge :color="row.original.status === 1 ? 'success' : 'error'" variant="subtle">
          {{ row.original.status === 1 ? '启用' : '禁用' }}
        </UBadge>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex flex-wrap gap-1">
          <UButton size="xs" color="neutral" variant="ghost" @click="startEdit(row.original)">编辑</UButton>
          <UButton size="xs" color="neutral" variant="ghost" @click="startQuota(row.original)">额度</UButton>
          <!-- 普通管理员不能删除管理员和超管（§5.2 权限边界） -->
          <UButton
            v-if="canManage(row.original)"
            size="xs"
            color="error"
            variant="ghost"
            @click="handleDelete(row.original)"
          >
            删除
          </UButton>
        </div>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showCreate"
      title="创建用户"
      submit-label="创建"
      :loading="createLoading"
      width="max-w-2xl"
      @submit="handleCreate"
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <UFormField label="用户名" required>
          <UInput v-model="createForm.username" autocomplete="off" />
        </UFormField>
        <UFormField label="密码" required>
          <UInput v-model="createForm.password" type="password" autocomplete="new-password" />
        </UFormField>
        <UFormField label="显示名称">
          <UInput v-model="createForm.display_name" />
        </UFormField>
        <UFormField label="邮箱">
          <UInput v-model="createForm.email" type="email" />
        </UFormField>
        <UFormField label="角色">
          <USelect v-model="createForm.role" :items="roleItems" />
        </UFormField>
        <UFormField label="分组">
          <USelect v-model="createGroupText" :items="groupItems" placeholder="默认分组（无）" />
        </UFormField>
        <UFormField label="初始额度" class="md:col-span-2">
          <UInput v-model="createQuotaText" type="number" min="0" step="0.01" />
        </UFormField>
      </div>
    </RxFormModal>

    <RxFormModal
      v-model:open="showEdit"
      title="编辑用户"
      :loading="editLoading"
      width="max-w-2xl"
      @submit="handleEdit"
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <UFormField label="显示名称">
          <UInput v-model="editForm.display_name" />
        </UFormField>
        <UFormField label="邮箱">
          <UInput v-model="editForm.email" type="email" />
        </UFormField>
        <UFormField label="分组">
          <USelect v-model="editGroupText" :items="groupItems" placeholder="默认分组（无）" />
        </UFormField>
        <UFormField label="状态">
          <USelect v-model="editForm.status" :items="statusItems" />
        </UFormField>
      </div>
    </RxFormModal>

    <RxFormModal
      v-model:open="showQuota"
      title="调整额度"
      :loading="quotaLoading"
      @submit="handleQuota"
    >
      <p v-if="quotaUser" class="text-sm text-muted">
        {{ quotaUser.username }} 当前额度：{{ formatQuota(quotaUser.quota) }}
      </p>
      <UFormField label="新额度" required help="这是设置为绝对值，不是增减。调整会写入额度流水。">
        <UInput v-model="quotaText" type="number" min="0" step="0.01" />
      </UFormField>
    </RxFormModal>
  </div>
</template>
