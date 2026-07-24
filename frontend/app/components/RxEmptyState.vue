<script setup lang="ts">
import type { EmptyStateAction } from '~/utils/emptyStates'

/**
 * docs/CONSOLE.md §9 的空状态。
 *
 * `action` 是必填 prop，不是可选 —— 契约明确要求每个空状态都给出「首要动作」，
 * 光说「暂无数据」不满足合同。
 */
defineProps<{
  icon: string
  title: string
  description: string
  action: EmptyStateAction
  secondaryAction?: EmptyStateAction
}>()

const emit = defineEmits<{
  action: []
  secondary: []
}>()
</script>

<template>
  <div class="flex flex-col items-center justify-center text-center py-12 px-4">
    <UIcon :name="icon" class="size-10 text-dimmed mb-3" />
    <p class="font-medium mb-1">{{ title }}</p>
    <p class="text-sm text-muted max-w-md mb-4">{{ description }}</p>
    <div class="flex flex-wrap items-center justify-center gap-2">
      <UButton :to="action.to" :icon="action.icon" size="sm" @click="emit('action')">
        {{ action.label }}
      </UButton>
      <UButton
        v-if="secondaryAction"
        :to="secondaryAction.to"
        :icon="secondaryAction.icon"
        size="sm"
        color="neutral"
        variant="ghost"
        @click="emit('secondary')"
      >
        {{ secondaryAction.label }}
      </UButton>
    </div>
  </div>
</template>
