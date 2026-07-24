<script setup lang="ts">
import type { UserBrief, AdminAuditLogInfo, PaginatedResponse } from '~/types/api'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'
import { formatQuota } from '~/utils/quota'
import { formatRelativeTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '管理员账号',
  section: 'system',
  level: 'L1'
})

/**
 * docs/CONSOLE.md §5.3。
 *
 * 权限边界：GET /v0/admin/admin 是 Admin+，但 POST/PUT/DELETE 挂在
 * RequireSuperAdmin 之后（internal/router/admin_router.go:75-81）。
 * 所以普通管理员能看列表，但不该看到写操作按钮 —— 让他点了再吃 403 是糟糕的体验。
 */
const auth = useAuthStore()
const { apiGet, apiPost, apiPut, apiDelete } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const list = usePaginatedList<UserBrief>({
  url: '/v0/admin/admin',
  pageSize: 50,
  syncQuery: false
})
const { items, page, pageSize, total, state, error, refresh } = list

/** 最近登录/操作时间从审计日志推导 —— 用户表本身不记录这个。 */
const lastActionByUser = ref<Record<number, string>>({})

async function fetchRecentActions() {
  try {
    const res = await apiGet<PaginatedResponse<AdminAuditLogInfo>>(
      '/v0/admin/audit?page=1&page_size=100',
      { silent: true }
    )
    const map: Record<number, string> = {}
    for (const entry of res.data?.data ?? []) {
      const uid = entry.actor_user_id
      if (uid === undefined || !entry.created_at) continue
      // 列表按时间倒序，第一条即最近一次
      if (!map[uid]) map[uid] = entry.created_at
    }
    lastActionByUser.value = map
  } catch {
    // 普通管理员读不到审计（超管专属），这一列留空即可
  }
}

interface AdminForm {
  username: string
  password: string
  display_name: string
  email: string
  role: number
  quota: number
}

const showCreate = ref(false)
const createForm = reactive<AdminForm>({
  username: '',
  password: '',
  display_name: '',
  email: '',
  role: 1,
  quota: -1
})
const createLoading = ref(false)

const editAdmin = ref<UserBrief | null>(null)
const editForm = reactive({ display_name: '', email: '', status: 1 })
const editLoading = ref(false)
const showEdit = computed({
  get: () => !!editAdmin.value,
  set: (open: boolean) => { if (!open) editAdmin.value = null }
})

const columns = [
  { key: 'username', label: '账号' },
  { key: 'role', label: '角色' },
  { key: 'status', label: '状态' },
  { key: 'quota', label: '额度', class: 'text-right' },
  { key: 'last_action', label: '最近操作' },
  { key: 'actions', label: '操作' }
]

async function handleCreate() {
  if (!createForm.username.trim() || !createForm.password) {
    toast.add({ title: '提示', description: '请填写用户名和密码', color: 'warning' })
    return
  }
  createLoading.value = true
  try {
    await apiPost('/v0/admin/admin', { ...createForm, username: createForm.username.trim() })
    toast.add({ title: '已创建', description: `管理员 ${createForm.username} 已创建`, color: 'success' })
    showCreate.value = false
    createForm.username = ''
    createForm.password = ''
    createForm.display_name = ''
    createForm.email = ''
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    createLoading.value = false
  }
}

function startEdit(admin: UserBrief) {
  editAdmin.value = admin
  editForm.display_name = admin.display_name || ''
  editForm.email = admin.email || ''
  editForm.status = admin.status
}

async function handleEdit() {
  if (!editAdmin.value) return
  editLoading.value = true
  try {
    await apiPut(`/v0/admin/admin/${editAdmin.value.id}`, editForm)
    toast.add({ title: '已保存', description: '管理员信息已更新', color: 'success' })
    editAdmin.value = null
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    editLoading.value = false
  }
}

async function handleDelete(admin: UserBrief) {
  const ok = await confirm({
    title: `删除管理员「${admin.username}」？`,
    description: '该账号将失去所有管理权限。',
    consequences: [
      '该账号无法再登录控制台',
      '此操作会写入管理审计'
    ],
    confirmLabel: '删除',
    color: 'error',
    requireText: admin.username
  })
  if (!ok) return
  await apiDelete(`/v0/admin/admin/${admin.id}`)
  toast.add({ title: '已删除', description: `${admin.username} 已删除`, color: 'success' })
  await refresh()
}

/** 超管不能误删/误禁自己（§5.2 保护规则）。 */
function isSelf(admin: UserBrief): boolean {
  return admin.id === auth.user?.id
}

onMounted(fetchRecentActions)
</script>

<template>
  <div>
    <RxPageHeader description="管理员账号的创建、修改和删除仅超级管理员可操作；普通管理员只能查看列表。">
      <template #actions>
        <UButton v-if="auth.isSuperAdmin" icon="i-lucide-plus" @click="showCreate = true">
          创建管理员
        </UButton>
      </template>
    </RxPageHeader>

    <RxStateBanner
      v-if="!auth.isSuperAdmin"
      class="mb-4"
      state="forbidden"
      title="只读视图"
      description="创建、修改和删除管理员账号需要超级管理员权限。"
      required-role="超级管理员"
    />

    <RxDataTable
      v-model:page="page"
      :columns="columns"
      :rows="items"
      :state="state"
      :error="error"
      :total="total"
      :page-size="pageSize"
      @retry="refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-user-cog"
          title="还没有其他管理员"
          description="当前只有初始化时创建的超级管理员。可以再建管理员分担日常运维。"
          :action="{ label: '创建管理员', icon: 'i-lucide-plus' }"
          @action="showCreate = true"
        />
      </template>

      <template #username-cell="{ row }">
        <div>
          <p class="font-medium">
            {{ row.original.username }}
            <UBadge v-if="isSelf(row.original)" color="info" variant="subtle" size="sm">本人</UBadge>
          </p>
          <p v-if="row.original.display_name" class="text-xs text-muted">
            {{ row.original.display_name }}
          </p>
          <p v-if="row.original.email" class="text-xs text-dimmed">{{ row.original.email }}</p>
        </div>
      </template>

      <template #role-cell="{ row }">
        <UBadge :color="row.original.role === 2 ? 'error' : 'warning'" variant="subtle">
          {{ row.original.role === 2 ? '超级管理员' : '管理员' }}
        </UBadge>
      </template>

      <template #status-cell="{ row }">
        <UBadge :color="row.original.status === 1 ? 'success' : 'neutral'" variant="subtle">
          {{ row.original.status === 1 ? '启用' : '禁用' }}
        </UBadge>
      </template>

      <template #quota-cell="{ row }">
        <span class="tabular-nums">{{ formatQuota(row.original.quota) }}</span>
      </template>

      <template #last_action-cell="{ row }">
        <span class="text-xs text-muted">
          {{ lastActionByUser[row.original.id]
            ? formatRelativeTime(lastActionByUser[row.original.id])
            : '无记录' }}
        </span>
      </template>

      <template #actions-cell="{ row }">
        <div v-if="auth.isSuperAdmin" class="flex gap-1">
          <UButton size="xs" color="neutral" variant="ghost" @click="startEdit(row.original)">
            编辑
          </UButton>
          <!-- 不给自己留删除入口，避免超管误操作把自己删掉 -->
          <UButton
            v-if="!isSelf(row.original)"
            size="xs"
            color="error"
            variant="ghost"
            @click="handleDelete(row.original)"
          >
            删除
          </UButton>
        </div>
        <span v-else class="text-xs text-dimmed">—</span>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showCreate"
      title="创建管理员"
      submit-label="创建"
      :loading="createLoading"
      @submit="handleCreate"
    >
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
      <UFormField label="角色" help="只能创建普通管理员；超级管理员由初始化流程产生。">
        <USelect v-model="createForm.role" :items="[{ label: '管理员', value: 1 }]" />
      </UFormField>
    </RxFormModal>

    <RxFormModal
      v-model:open="showEdit"
      title="编辑管理员"
      :loading="editLoading"
      @submit="handleEdit"
    >
      <UFormField label="显示名称">
        <UInput v-model="editForm.display_name" />
      </UFormField>
      <UFormField label="邮箱">
        <UInput v-model="editForm.email" type="email" />
      </UFormField>
      <UFormField label="状态">
        <USelect
          v-model="editForm.status"
          :items="[{ label: '启用', value: 1 }, { label: '禁用', value: 0 }]"
          :disabled="!!editAdmin && isSelf(editAdmin)"
        />
        <template v-if="!!editAdmin && isSelf(editAdmin)" #help>
          不能禁用自己的账号。
        </template>
      </UFormField>
    </RxFormModal>
  </div>
</template>
