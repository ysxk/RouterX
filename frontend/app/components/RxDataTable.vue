<script setup lang="ts" generic="T extends Record<string, unknown>">
import type { TableColumn } from '@nuxt/ui'
import type { ApiError } from '~/utils/apiError'
import type { ListState } from '~/composables/usePaginatedList'
import type { EmptyStateKey, EmptyStatePreset } from '~/utils/emptyStates'

/**
 * 表格包装器。
 *
 * 替换掉 7 个页面里手写的 `<table class="min-w-full">` —— 那些用的是
 * bg-gray-50 / border-gray-200 这类没有 dark: 变体的类，在暗色模式下读不清。
 * 收敛到这里之后，主题只需要在一个地方对。
 */
export interface RxColumn {
  key: string
  label: string
  /** 单元格额外 class，例如右对齐、等宽字体。 */
  class?: string
  sortable?: boolean
}

const props = withDefaults(defineProps<{
  columns: RxColumn[]
  rows: T[]
  state: ListState
  error?: ApiError | null
  empty?: EmptyStateKey | EmptyStatePreset
  /** 行主键字段名。 */
  rowKey?: string
  /** 传了 total 就渲染分页。 */
  total?: number
  pageSize?: number
  requiredRole?: string
}>(), {
  rowKey: 'id',
  pageSize: 20
})

const emit = defineEmits<{ retry: [] }>()

/** 双向绑定的当前页。 */
const page = defineModel<number>('page', { default: 1 })

const slots = useSlots()

const tableColumns = computed<TableColumn<T>[]>(() =>
  props.columns.map(col => ({
    accessorKey: col.key,
    header: col.label,
    enableSorting: col.sortable ?? false,
    meta: { class: { td: col.class, th: col.class } }
  }))
)

const showPagination = computed(() =>
  props.total !== undefined && props.total > props.pageSize && props.state === 'ready'
)
</script>

<template>
  <div>
    <RxStateSection
      :state="state"
      :error="error"
      :empty="empty"
      :required-role="requiredRole"
      @retry="emit('retry')"
    >
      <template #empty>
        <slot name="empty" />
      </template>

      <div class="rounded-lg border border-default overflow-hidden">
        <UTable
          :data="rows"
          :columns="tableColumns"
          :get-row-id="(row: T) => String(row[rowKey] ?? '')"
          :ui="{ base: 'min-w-full' }"
        >
          <!-- 把页面提供的所有具名插槽透传给 UTable（#<key>-cell 等） -->
          <template v-for="(_, name) in slots" #[name]="slotProps">
            <slot :name="name" v-bind="slotProps ?? {}" />
          </template>
        </UTable>
      </div>
    </RxStateSection>

    <div v-if="showPagination" class="flex justify-center mt-4">
      <UPagination
        v-model:page="page"
        :total="total"
        :items-per-page="pageSize"
      />
    </div>
  </div>
</template>
