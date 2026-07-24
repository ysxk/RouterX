<script setup lang="ts">
import type { PaymentProductAdminInfo } from '~/types/api'
import type { RxFilterField } from '~/components/RxFilterBar.vue'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatQuota, parseQuotaInput, toQuotaInput } from '~/utils/quota'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '支付商品',
  section: 'operate',
  level: 'L3'
})

/**
 * docs/CONSOLE.md §7 支付产品。
 *
 * 关键安全边界：金额、额度和商品配置都以服务端为准，
 * 下单时客户端提交的只有 product_id，绝不信任客户端传来的价格。
 */
const { apiPost, apiPut, apiPatch } = useApi()
const toast = useToast()

type ProductFilters = { keyword?: string, enabled?: string }

const list = usePaginatedList<PaymentProductAdminInfo, ProductFilters>({
  url: '/v0/admin/payment/products',
  filters: { keyword: undefined, enabled: undefined }
})
const { items, page, pageSize, total, state, error, filters, hasActiveFilters, refresh, resetFilters } = list

const filterFields: RxFilterField[] = [
  { key: 'keyword', label: '搜索', type: 'text', placeholder: '商品名或 ID' },
  {
    key: 'enabled',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: undefined },
      { label: '已上架', value: 'true' },
      { label: '已下架', value: 'false' }
    ]
  }
]

const columns = [
  { key: 'name', label: '商品' },
  { key: 'amount', label: '售价', class: 'text-right' },
  { key: 'quota', label: '到账额度', class: 'text-right' },
  { key: 'enabled', label: '状态' },
  { key: 'actions', label: '操作' }
]

interface ProductForm {
  product_id: string
  name: string
  amount: string
  currency: string
  quotaText: string
  bonusQuotaText: string
  enabled: boolean
}

const showForm = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const form = reactive<ProductForm>({
  product_id: '',
  name: '',
  amount: '',
  currency: 'CNY',
  quotaText: '',
  bonusQuotaText: '0',
  enabled: true
})

const CURRENCY_ITEMS = [
  { label: 'CNY 人民币', value: 'CNY' },
  { label: 'USD 美元', value: 'USD' },
  { label: 'EUR 欧元', value: 'EUR' }
]

function startCreate() {
  editingId.value = null
  form.product_id = ''
  form.name = ''
  form.amount = ''
  form.currency = 'CNY'
  form.quotaText = ''
  form.bonusQuotaText = '0'
  form.enabled = true
  showForm.value = true
}

function startEdit(product: PaymentProductAdminInfo) {
  editingId.value = product.id
  form.product_id = product.product_id ?? ''
  form.name = product.name ?? ''
  form.amount = product.amount ?? ''
  form.currency = product.currency ?? 'CNY'
  // base_quota 是不含赠送的部分；编辑时按它回填，避免把赠送额度重复算进基础额度
  form.quotaText = String(toQuotaInput(product.base_quota ?? product.quota))
  form.bonusQuotaText = String(toQuotaInput(product.bonus_quota ?? 0))
  form.enabled = product.enabled ?? true
  showForm.value = true
}

async function save() {
  if (!form.product_id.trim() || !form.name.trim() || !form.amount.trim()) {
    toast.add({ title: '提示', description: '请填写商品 ID、名称和售价', color: 'warning' })
    return
  }
  const quota = parseQuotaInput(form.quotaText)
  if (quota <= 0) {
    toast.add({ title: '提示', description: '到账额度必须大于 0', color: 'warning' })
    return
  }
  saving.value = true
  const payload = {
    product_id: form.product_id.trim(),
    name: form.name.trim(),
    amount: form.amount.trim(),
    currency: form.currency,
    quota,
    bonus_quota: parseQuotaInput(form.bonusQuotaText),
    enabled: form.enabled
  }
  try {
    if (editingId.value) {
      await apiPut(`/v0/admin/payment/products/${editingId.value}`, payload)
    } else {
      await apiPost('/v0/admin/payment/products', payload)
    }
    toast.add({ title: '已保存', description: '商品配置已更新', color: 'success' })
    showForm.value = false
    await refresh()
  } catch {
    // useApi 已 toast
  } finally {
    saving.value = false
  }
}

async function toggle(product: PaymentProductAdminInfo) {
  await apiPatch(`/v0/admin/payment/products/${product.id}/${product.enabled ? 'disable' : 'enable'}`)
  toast.add({
    title: product.enabled ? '已下架' : '已上架',
    description: `${product.name} 状态已更新`,
    color: 'success'
  })
  await refresh()
}
</script>

<template>
  <div>
    <RxPageHeader description="商品的金额和额度以服务端配置为准。下单时客户端只提交 product_id，不接受客户端传来的价格。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="startCreate">新增商品</UButton>
      </template>
    </RxPageHeader>

    <RxFilterBar
      v-model:filters="filters"
      :fields="filterFields"
      :active="hasActiveFilters"
      @reset="resetFilters"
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
          icon="i-lucide-package"
          title="还没有支付商品"
          description="支付是可选能力。不配置也可以用管理员调额或充值码发放额度。"
          :action="{ label: '新增商品', icon: 'i-lucide-plus' }"
          :secondary-action="{ label: '改用充值码', to: '/admin/redeem' }"
          @action="startCreate"
        />
      </template>

      <template #name-cell="{ row }">
        <div>
          <p class="font-medium">{{ row.original.name }}</p>
          <p class="text-xs text-muted font-mono">{{ row.original.product_id }}</p>
        </div>
      </template>

      <template #amount-cell="{ row }">
        <span class="tabular-nums">{{ row.original.amount }} {{ row.original.currency }}</span>
      </template>

      <template #quota-cell="{ row }">
        <div class="text-sm tabular-nums">
          <p>{{ formatQuota(row.original.quota) }}</p>
          <p v-if="(row.original.bonus_quota ?? 0) > 0" class="text-xs text-success">
            含赠送 {{ formatQuota(row.original.bonus_quota) }}
          </p>
        </div>
      </template>

      <template #enabled-cell="{ row }">
        <UBadge :color="row.original.enabled ? 'success' : 'neutral'" variant="subtle">
          {{ row.original.enabled ? '已上架' : '已下架' }}
        </UBadge>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex gap-1">
          <UButton size="xs" color="neutral" variant="ghost" @click="startEdit(row.original)">编辑</UButton>
          <UButton size="xs" color="warning" variant="ghost" @click="toggle(row.original)">
            {{ row.original.enabled ? '下架' : '上架' }}
          </UButton>
        </div>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showForm"
      :title="editingId ? '编辑商品' : '新增商品'"
      :loading="saving"
      width="max-w-xl"
      @submit="save"
    >
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <UFormField label="商品 ID" required help="下单时客户端提交的就是这个 ID。">
          <UInput v-model="form.product_id" placeholder="如 pack-10" :disabled="!!editingId" />
        </UFormField>
        <UFormField label="商品名称" required>
          <UInput v-model="form.name" placeholder="如 入门包" />
        </UFormField>
        <UFormField label="售价" required help="按支付渠道的金额格式填写，如 9.90。">
          <UInput v-model="form.amount" placeholder="9.90" />
        </UFormField>
        <UFormField label="币种" required>
          <USelect v-model="form.currency" :items="CURRENCY_ITEMS" />
        </UFormField>
        <UFormField label="基础到账额度" required>
          <UInput v-model="form.quotaText" type="number" step="0.01" min="0" />
        </UFormField>
        <UFormField label="赠送额度">
          <UInput v-model="form.bonusQuotaText" type="number" step="0.01" min="0" />
        </UFormField>
      </div>
      <UFormField label="上架状态">
        <UCheckbox v-model="form.enabled" label="用户可见并可下单" />
      </UFormField>
    </RxFormModal>
  </div>
</template>
