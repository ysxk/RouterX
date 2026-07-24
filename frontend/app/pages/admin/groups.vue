<script setup lang="ts">
import type { UserGroupInfo } from '~/types/api'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { useConfirm } from '~/composables/useConfirm'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '用户分组',
  section: 'manage',
  level: 'L1'
})

/**
 * docs/CONSOLE.md §5.2 的分组管理。
 *
 * 后端 /v0/admin/groups 一直有完整 CRUD，但没有界面 ——
 * users.vue 只能让管理员手输一个裸数字 group_id，既记不住也校验不了。
 *
 * ratio 是计费倍率：最终扣费 = 基础额度 × 分组倍率（docs/BILLING.md）。
 */
const { apiPost, apiPut, apiDelete } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const list = usePaginatedList<UserGroupInfo>({ url: '/v0/admin/groups', syncQuery: false })
const { items, page, pageSize, total, state, error, refresh } = list

interface GroupForm {
  name: string
  ratio: number
}

const showForm = ref(false)
const editing = ref<UserGroupInfo | null>(null)
const form = reactive<GroupForm>({ name: '', ratio: 1 })
const saving = ref(false)

const columns = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: '分组名' },
  { key: 'ratio', label: '计费倍率' },
  { key: 'actions', label: '操作' }
]

function startCreate() {
  editing.value = null
  form.name = ''
  form.ratio = 1
  showForm.value = true
}

function startEdit(group: UserGroupInfo) {
  editing.value = group
  form.name = group.name ?? ''
  form.ratio = group.ratio ?? 1
  showForm.value = true
}

async function save() {
  if (!form.name.trim()) {
    toast.add({ title: '提示', description: '请填写分组名', color: 'warning' })
    return
  }
  saving.value = true
  try {
    if (editing.value) {
      await apiPut(`/v0/admin/groups/${editing.value.id}`, { name: form.name.trim(), ratio: form.ratio })
      toast.add({ title: '已保存', description: '分组已更新', color: 'success' })
    } else {
      await apiPost('/v0/admin/groups', { name: form.name.trim(), ratio: form.ratio })
      toast.add({ title: '已创建', description: '分组已创建', color: 'success' })
    }
    showForm.value = false
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    saving.value = false
  }
}

async function remove(group: UserGroupInfo) {
  const ok = await confirm({
    title: `删除分组「${group.name}」？`,
    description: '删除前请确认没有用户仍在该分组内。',
    consequences: [
      '仍在该分组的用户会失去分组带来的通道访问权限',
      '分组倍率不再参与这些用户的计费'
    ],
    confirmLabel: '删除',
    color: 'error'
  })
  if (!ok) return
  await apiDelete(`/v0/admin/groups/${group.id}`)
  toast.add({ title: '已删除', description: `${group.name} 已删除`, color: 'success' })
  await refresh()
}
</script>

<template>
  <div>
    <RxPageHeader description="分组决定用户的计费倍率和可访问的通道分组。倍率会在基础额度之上相乘。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="startCreate">创建分组</UButton>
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
      @retry="refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-users-round"
          title="还没有用户分组"
          description="不分组时所有用户使用默认倍率。需要按客户或团队区分计费和通道权限时再创建。"
          :action="{ label: '创建分组', icon: 'i-lucide-plus' }"
          @action="startCreate"
        />
      </template>

      <template #id-cell="{ row }">
        <span class="font-mono text-xs">{{ row.original.id }}</span>
      </template>

      <template #name-cell="{ row }">
        <span class="font-medium">{{ row.original.name }}</span>
      </template>

      <template #ratio-cell="{ row }">
        <span class="tabular-nums">×{{ (row.original.ratio ?? 1).toFixed(2) }}</span>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex gap-1">
          <UButton size="xs" color="neutral" variant="ghost" @click="startEdit(row.original)">编辑</UButton>
          <UButton size="xs" color="error" variant="ghost" @click="remove(row.original)">删除</UButton>
        </div>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showForm"
      :title="editing ? '编辑分组' : '创建分组'"
      :loading="saving"
      @submit="save"
    >
      <UFormField label="分组名" required>
        <UInput v-model="form.name" placeholder="例如 vip" />
      </UFormField>
      <UFormField label="计费倍率" help="1.00 表示按基础价计费；0.80 表示八折；1.50 表示加价 50%。">
        <UInput v-model.number="form.ratio" type="number" step="0.01" min="0" />
      </UFormField>
    </RxFormModal>
  </div>
</template>
