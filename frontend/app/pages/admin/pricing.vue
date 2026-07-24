<script setup lang="ts">
import type { ModelPriceAdminInfo, ChannelModelPriceAdminInfo } from '~/types/api'
import { usePaginatedList } from '~/composables/usePaginatedList'
import { formatDateTime } from '~/composables/useFormat'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth', 'admin'],
  title: '模型价格',
  section: 'operate',
  level: 'L3'
})

/**
 * docs/CONSOLE.md §6 计费倍率 / §7 价格策略。
 *
 * 两级价格：model_prices 是系统级基准，channel_model_prices 按通道覆盖。
 * 历史日志保存计费快照，改价不会改变旧账单的解释（docs/FLOWS.md）。
 */
const { apiPost, apiPut, apiPatch } = useApi()
const toast = useToast()

const tab = ref<'model' | 'channel'>('model')

const modelPrices = usePaginatedList<ModelPriceAdminInfo>({
  url: '/v0/admin/model-prices',
  syncQuery: false
})

const channelPrices = usePaginatedList<ChannelModelPriceAdminInfo>({
  url: '/v0/admin/channel-model-prices',
  syncQuery: false,
  immediate: false
})

const PRICE_MODE_LABELS: Record<string, string> = {
  request: '按次',
  token: '按 Token',
  second: '按秒',
  tiered: '阶梯'
}

const PRICE_MODE_ITEMS = Object.entries(PRICE_MODE_LABELS).map(([value, label]) => ({ label, value }))

const modelColumns = [
  { key: 'model', label: '模型' },
  { key: 'price_mode', label: '计价方式' },
  { key: 'price_expression', label: '价格表达式' },
  { key: 'rule_version', label: '规则版本', class: 'text-right' },
  { key: 'enabled', label: '状态' },
  { key: 'actions', label: '操作' }
]

const channelColumns = [
  { key: 'channel_id', label: '通道' },
  { key: 'model', label: '模型' },
  { key: 'price_mode', label: '计价方式' },
  { key: 'price_expression', label: '价格表达式' },
  { key: 'enabled', label: '状态' },
  { key: 'actions', label: '操作' }
]

interface PriceForm {
  model: string
  price_mode: string
  price_expression: string
  unit_tokens: number
  enabled: boolean
  channel_id?: number
}

const showForm = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const form = reactive<PriceForm>({
  model: '',
  price_mode: 'token',
  price_expression: '',
  unit_tokens: 1000,
  enabled: true,
  channel_id: undefined
})

function startCreate() {
  editingId.value = null
  form.model = ''
  form.price_mode = 'token'
  form.price_expression = ''
  form.unit_tokens = 1000
  form.enabled = true
  form.channel_id = undefined
  showForm.value = true
}

function startEditModel(price: ModelPriceAdminInfo) {
  editingId.value = price.id
  form.model = price.model ?? ''
  form.price_mode = price.price_mode ?? 'token'
  form.price_expression = price.price_expression ?? ''
  form.unit_tokens = price.unit_tokens ?? 1000
  form.enabled = price.enabled ?? true
  form.channel_id = undefined
  showForm.value = true
}

function startEditChannel(price: ChannelModelPriceAdminInfo) {
  editingId.value = price.id
  form.model = price.model ?? ''
  form.price_mode = price.price_mode ?? 'token'
  form.price_expression = price.price_expression ?? ''
  form.unit_tokens = price.unit_tokens ?? 1000
  form.enabled = price.enabled ?? true
  form.channel_id = price.channel_id
  showForm.value = true
}

const isChannelScope = computed(() => tab.value === 'channel')
const activeList = computed(() => (isChannelScope.value ? channelPrices : modelPrices))

async function save() {
  if (!form.model.trim() || !form.price_expression.trim()) {
    toast.add({ title: '提示', description: '请填写模型和价格表达式', color: 'warning' })
    return
  }
  if (isChannelScope.value && !form.channel_id) {
    toast.add({ title: '提示', description: '按通道定价需要指定通道 ID', color: 'warning' })
    return
  }
  saving.value = true
  const base = isChannelScope.value ? '/v0/admin/channel-model-prices' : '/v0/admin/model-prices'
  const payload = isChannelScope.value
    ? {
        channel_id: form.channel_id,
        model: form.model.trim(),
        price_mode: form.price_mode,
        price_expression: form.price_expression.trim(),
        unit_tokens: form.unit_tokens,
        enabled: form.enabled
      }
    : {
        model: form.model.trim(),
        price_mode: form.price_mode,
        price_expression: form.price_expression.trim(),
        unit_tokens: form.unit_tokens,
        enabled: form.enabled
      }
  try {
    if (editingId.value) {
      await apiPut(`${base}/${editingId.value}`, payload)
    } else {
      await apiPost(base, payload)
    }
    toast.add({ title: '已保存', description: '价格规则已更新，新调用起生效', color: 'success' })
    showForm.value = false
    await activeList.value.refresh()
  } catch {
    // useApi 已 toast
  } finally {
    saving.value = false
  }
}

async function toggle(id: number | undefined, enabled: boolean | undefined, channelScope: boolean) {
  if (!id) return
  const base = channelScope ? '/v0/admin/channel-model-prices' : '/v0/admin/model-prices'
  await apiPatch(`${base}/${id}/${enabled ? 'disable' : 'enable'}`)
  toast.add({ title: enabled ? '已停用' : '已启用', description: '价格规则状态已更新', color: 'success' })
  await activeList.value.refresh()
}

watch(tab, (value) => {
  if (value === 'channel') void channelPrices.refresh()
})
</script>

<template>
  <div>
    <RxPageHeader description="两级价格：系统级模型价格是基准，按通道定价可以覆盖它。历史日志保存计费快照，改价不会改变旧账单的解释。">
      <template #actions>
        <UButton icon="i-lucide-plus" @click="startCreate">新增价格规则</UButton>
      </template>
    </RxPageHeader>

    <div class="flex gap-1 mb-4">
      <UButton
        :color="tab === 'model' ? 'primary' : 'neutral'"
        :variant="tab === 'model' ? 'subtle' : 'ghost'"
        size="sm"
        @click="tab = 'model'"
      >
        系统模型价格
      </UButton>
      <UButton
        :color="tab === 'channel' ? 'primary' : 'neutral'"
        :variant="tab === 'channel' ? 'subtle' : 'ghost'"
        size="sm"
        @click="tab = 'channel'"
      >
        按通道定价
      </UButton>
    </div>

    <RxDataTable
      v-if="tab === 'model'"
      v-model:page="modelPrices.page.value"
      :columns="modelColumns"
      :rows="modelPrices.items.value"
      :state="modelPrices.state.value"
      :error="modelPrices.error.value"
      :total="modelPrices.total.value"
      :page-size="modelPrices.pageSize.value"
      @retry="modelPrices.refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-tag"
          title="还没有配置模型价格"
          description="没有价格规则时按系统默认口径计费。要精确计价就为常用模型配置规则。"
          :action="{ label: '新增价格规则', icon: 'i-lucide-plus' }"
          @action="startCreate"
        />
      </template>

      <template #model-cell="{ row }">
        <span class="font-mono text-sm">{{ row.original.model }}</span>
      </template>

      <template #price_mode-cell="{ row }">
        <UBadge color="neutral" variant="subtle" size="sm">
          {{ PRICE_MODE_LABELS[row.original.price_mode ?? ''] ?? row.original.price_mode }}
        </UBadge>
        <p v-if="row.original.unit_tokens" class="text-xs text-muted mt-0.5">
          每 {{ row.original.unit_tokens }} token
        </p>
      </template>

      <template #price_expression-cell="{ row }">
        <code class="text-xs break-all">{{ row.original.price_expression }}</code>
      </template>

      <template #rule_version-cell="{ row }">
        <div class="text-xs tabular-nums">
          <p>v{{ row.original.rule_version ?? 1 }}</p>
          <p class="text-dimmed">{{ formatDateTime(row.original.updated_at) }}</p>
        </div>
      </template>

      <template #enabled-cell="{ row }">
        <UBadge :color="row.original.enabled ? 'success' : 'neutral'" variant="subtle">
          {{ row.original.enabled ? '启用' : '停用' }}
        </UBadge>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex gap-1">
          <UButton size="xs" color="neutral" variant="ghost" @click="startEditModel(row.original)">
            编辑
          </UButton>
          <UButton
            size="xs"
            color="warning"
            variant="ghost"
            @click="toggle(row.original.id, row.original.enabled, false)"
          >
            {{ row.original.enabled ? '停用' : '启用' }}
          </UButton>
        </div>
      </template>
    </RxDataTable>

    <RxDataTable
      v-else
      v-model:page="channelPrices.page.value"
      :columns="channelColumns"
      :rows="channelPrices.items.value"
      :state="channelPrices.state.value"
      :error="channelPrices.error.value"
      :total="channelPrices.total.value"
      :page-size="channelPrices.pageSize.value"
      @retry="channelPrices.refresh"
    >
      <template #empty>
        <RxEmptyState
          icon="i-lucide-tags"
          title="还没有按通道定价"
          description="同一个模型在不同上游成本不同时，可以为特定通道单独定价，覆盖系统级基准。"
          :action="{ label: '新增通道价格', icon: 'i-lucide-plus' }"
          @action="startCreate"
        />
      </template>

      <template #channel_id-cell="{ row }">
        <span class="font-mono text-xs">#{{ row.original.channel_id }}</span>
      </template>

      <template #model-cell="{ row }">
        <span class="font-mono text-sm">{{ row.original.model }}</span>
      </template>

      <template #price_mode-cell="{ row }">
        <UBadge color="neutral" variant="subtle" size="sm">
          {{ PRICE_MODE_LABELS[row.original.price_mode ?? ''] ?? row.original.price_mode }}
        </UBadge>
      </template>

      <template #price_expression-cell="{ row }">
        <code class="text-xs break-all">{{ row.original.price_expression }}</code>
      </template>

      <template #enabled-cell="{ row }">
        <div class="flex flex-col gap-1">
          <UBadge :color="row.original.enabled ? 'success' : 'neutral'" variant="subtle" class="w-fit">
            {{ row.original.enabled ? '启用' : '停用' }}
          </UBadge>
          <span v-if="row.original.user_enabled === false" class="text-xs text-muted">用户不可见</span>
        </div>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex gap-1">
          <UButton size="xs" color="neutral" variant="ghost" @click="startEditChannel(row.original)">
            编辑
          </UButton>
          <UButton
            size="xs"
            color="warning"
            variant="ghost"
            @click="toggle(row.original.id, row.original.enabled, true)"
          >
            {{ row.original.enabled ? '停用' : '启用' }}
          </UButton>
        </div>
      </template>
    </RxDataTable>

    <RxFormModal
      v-model:open="showForm"
      :title="editingId ? '编辑价格规则' : '新增价格规则'"
      :loading="saving"
      @submit="save"
    >
      <UFormField v-if="isChannelScope" label="通道 ID" required>
        <UInput v-model.number="form.channel_id" type="number" placeholder="在通道管理里查看 ID" />
      </UFormField>
      <UFormField label="模型" required>
        <UInput v-model="form.model" placeholder="如 gpt-4o-mini" />
      </UFormField>
      <UFormField label="计价方式" required>
        <USelect v-model="form.price_mode" :items="PRICE_MODE_ITEMS" />
      </UFormField>
      <UFormField label="价格表达式" required help="表达式先算出基础费用，用户分组和通道分组倍率在其后应用。">
        <UInput v-model="form.price_expression" placeholder="如 prompt_tokens * 0.15 + completion_tokens * 0.6" />
      </UFormField>
      <UFormField label="计价单位 Token 数" help="按 Token 计价时，表达式结果对应多少 token。">
        <UInput v-model.number="form.unit_tokens" type="number" min="1" />
      </UFormField>
      <UFormField label="状态">
        <UCheckbox v-model="form.enabled" label="启用此规则" />
      </UFormField>
    </RxFormModal>
  </div>
</template>
