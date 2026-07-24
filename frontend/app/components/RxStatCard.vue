<script setup lang="ts">
/**
 * 看板统计卡。
 *
 * `to` 是刻意设计的：docs/CONSOLE.md §5.1 要求「看板不能成为唯一事实源，
 * 所有汇总应能追溯到日志、账单事实或依赖状态」，所以每张卡都应该能下钻。
 */
withDefaults(defineProps<{
  label: string
  value: string | number | null | undefined
  icon: string
  /** 图标配色类，如 text-primary。 */
  color?: string
  /** 下钻目标；给了就整卡可点。 */
  to?: string
  hint?: string
}>(), {
  color: 'text-primary'
})
</script>

<template>
  <component
    :is="to ? 'NuxtLink' : 'div'"
    :to="to"
    class="block"
    :class="to ? 'transition hover:opacity-80' : ''"
  >
    <UCard>
      <div class="flex items-center gap-3">
        <UIcon :name="icon" :class="['size-8 shrink-0', color]" />
        <div class="min-w-0 flex-1">
          <!-- 标签不截断：6 列布局下窄卡片会把「用户总数」截成「用...」 -->
          <p class="text-sm text-muted leading-tight">{{ label }}</p>
          <p class="text-xl font-bold">{{ value ?? '--' }}</p>
          <p v-if="hint" class="text-xs text-dimmed truncate">{{ hint }}</p>
        </div>
        <UIcon v-if="to" name="i-lucide-chevron-right" class="size-4 text-dimmed shrink-0" />
      </div>
    </UCard>
  </component>
</template>
