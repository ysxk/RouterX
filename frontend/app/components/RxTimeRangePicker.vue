<script setup lang="ts">
/** 时间范围选择，输出后端筛选参数需要的 RFC3339 起止。 */
export interface TimeRange {
  start_time?: string
  end_time?: string
}

const model = defineModel<TimeRange>({ default: () => ({}) })

const PRESETS = [
  { label: '今日', days: 0 },
  { label: '近 7 天', days: 7 },
  { label: '近 30 天', days: 30 },
  { label: '全部', days: -1 }
] as const

const active = ref<string>('全部')

function apply(label: string, days: number) {
  active.value = label
  if (days < 0) {
    model.value = {}
    return
  }
  const end = new Date()
  const start = new Date()
  if (days === 0) {
    start.setHours(0, 0, 0, 0)
  } else {
    start.setDate(start.getDate() - days)
  }
  model.value = { start_time: start.toISOString(), end_time: end.toISOString() }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1">
    <UButton
      v-for="preset in PRESETS"
      :key="preset.label"
      size="xs"
      :color="active === preset.label ? 'primary' : 'neutral'"
      :variant="active === preset.label ? 'subtle' : 'ghost'"
      @click="apply(preset.label, preset.days)"
    >
      {{ preset.label }}
    </UButton>
  </div>
</template>
