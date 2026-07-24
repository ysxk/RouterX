<script setup lang="ts">
/**
 * 声明式筛选栏。
 *
 * 渐进披露（docs/CONSOLE.md §1）：默认只露前几个常用条件，其余收进「更多筛选」。
 * 已生效的条件用 chip 显示，避免用户被折叠区里的条件"隐形过滤"却不自知。
 */
export interface RxFilterOption {
  label: string
  value: string | number | undefined
}

export interface RxFilterField {
  key: string
  label: string
  type: 'text' | 'select' | 'number' | 'datetime'
  placeholder?: string
  options?: RxFilterOption[]
  /** 放进折叠区。 */
  advanced?: boolean
}

const props = withDefaults(defineProps<{
  fields: RxFilterField[]
  /** 有任意条件生效。 */
  active?: boolean
}>(), {
  active: false
})

const emit = defineEmits<{ reset: [] }>()

const filters = defineModel<Record<string, unknown>>('filters', { required: true })

const expanded = ref(false)

const basicFields = computed(() => props.fields.filter(f => !f.advanced))
const advancedFields = computed(() => props.fields.filter(f => f.advanced))

/** 折叠区里生效的条件数量 —— 收起时也要让用户知道有几条在起作用。 */
const activeAdvancedCount = computed(() =>
  advancedFields.value.filter((f) => {
    const v = filters.value[f.key]
    return v !== undefined && v !== null && v !== ''
  }).length
)

function update(key: string, value: unknown) {
  filters.value = { ...filters.value, [key]: value === '' ? undefined : value }
}

function reset() {
  emit('reset')
}
</script>

<template>
  <div class="mb-4 space-y-3">
    <div class="flex flex-wrap items-end gap-3">
      <div v-for="field in basicFields" :key="field.key" class="min-w-[10rem]">
        <label class="block text-xs text-muted mb-1">{{ field.label }}</label>
        <USelect
          v-if="field.type === 'select'"
          :model-value="(filters[field.key] as string | number | undefined)"
          :items="field.options ?? []"
          :placeholder="field.placeholder ?? '全部'"
          class="w-full"
          @update:model-value="update(field.key, $event)"
        />
        <UInput
          v-else
          :model-value="(filters[field.key] as string | number | undefined)"
          :type="field.type === 'number' ? 'number' : field.type === 'datetime' ? 'datetime-local' : 'text'"
          :placeholder="field.placeholder"
          class="w-full"
          @update:model-value="update(field.key, $event)"
        />
      </div>

      <UButton
        v-if="advancedFields.length"
        color="neutral"
        variant="ghost"
        size="sm"
        :icon="expanded ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'"
        @click="expanded = !expanded"
      >
        更多筛选
        <UBadge v-if="activeAdvancedCount" color="primary" variant="subtle" size="sm">
          {{ activeAdvancedCount }}
        </UBadge>
      </UButton>

      <UButton
        v-if="active"
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-lucide-filter-x"
        @click="reset"
      >
        清空筛选
      </UButton>

      <div class="ml-auto flex items-center gap-2">
        <slot name="actions" />
      </div>
    </div>

    <div v-if="expanded && advancedFields.length" class="flex flex-wrap items-end gap-3 rounded-lg border border-default p-3">
      <div v-for="field in advancedFields" :key="field.key" class="min-w-[10rem]">
        <label class="block text-xs text-muted mb-1">{{ field.label }}</label>
        <USelect
          v-if="field.type === 'select'"
          :model-value="(filters[field.key] as string | number | undefined)"
          :items="field.options ?? []"
          :placeholder="field.placeholder ?? '全部'"
          class="w-full"
          @update:model-value="update(field.key, $event)"
        />
        <UInput
          v-else
          :model-value="(filters[field.key] as string | number | undefined)"
          :type="field.type === 'number' ? 'number' : field.type === 'datetime' ? 'datetime-local' : 'text'"
          :placeholder="field.placeholder"
          class="w-full"
          @update:model-value="update(field.key, $event)"
        />
      </div>
    </div>
  </div>
</template>
