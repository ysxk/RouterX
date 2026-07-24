<script setup lang="ts">
import type { ApiError } from '~/utils/apiError'
import type { ListState } from '~/composables/usePaginatedList'
import { EMPTY_STATES, type EmptyStateKey, type EmptyStatePreset } from '~/utils/emptyStates'

/**
 * 列表/详情的状态包装器。
 *
 * 之前 7 个表格页各自手写 `v-if="loading" / v-else / v-if="empty"` 三连，
 * 而且都只写「暂无数据」，不满足 docs/CONSOLE.md §9 对空状态的要求。
 */
const props = defineProps<{
  state: ListState
  error?: ApiError | null
  /** 空状态预设名，或直接给一个完整定义。 */
  empty?: EmptyStateKey | EmptyStatePreset
  /** forbidden 态提示所需角色。 */
  requiredRole?: string
  /** 骨架屏行数。 */
  skeletonRows?: number
}>()

const emit = defineEmits<{ retry: [] }>()

const emptyPreset = computed<EmptyStatePreset | undefined>(() => {
  if (!props.empty) return undefined
  return typeof props.empty === 'string' ? EMPTY_STATES[props.empty] : props.empty
})
</script>

<template>
  <div>
    <!-- 加载：骨架屏而不是「加载中...」文字，避免布局跳动 -->
    <div v-if="state === 'loading'" class="space-y-2 py-2">
      <USkeleton v-for="i in (skeletonRows ?? 5)" :key="i" class="h-10 w-full" />
    </div>

    <RxStateBanner
      v-else-if="state === 'forbidden'"
      state="forbidden"
      title="没有访问权限"
      description="当前账号无权查看这里的内容。"
      :required-role="requiredRole"
      :request-id="error?.requestId"
    />

    <RxStateBanner
      v-else-if="state === 'error'"
      state="error"
      title="加载失败"
      :description="error?.message"
      :code="error?.code"
      :request-id="error?.requestId"
      :actions="[{ label: '重试', icon: 'i-lucide-refresh-cw', onClick: () => emit('retry') }]"
    />

    <template v-else-if="state === 'empty'">
      <slot name="empty">
        <RxEmptyState
          v-if="emptyPreset"
          :icon="emptyPreset.icon"
          :title="emptyPreset.title"
          :description="emptyPreset.description"
          :action="emptyPreset.action"
        />
        <div v-else class="py-12 text-center text-muted">暂无数据</div>
      </slot>
    </template>

    <slot v-else />
  </div>
</template>
