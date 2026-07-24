<script setup lang="ts">
export interface KeyValueItem {
  label: string
  value: string | number | null | undefined
  /** 等宽字体，用于 id、hash、request_id。 */
  mono?: boolean
  copyable?: boolean
  /** 值为空时的占位。 */
  placeholder?: string
}

const props = withDefaults(defineProps<{
  items: KeyValueItem[]
  /** 隐藏值为空的行。 */
  hideEmpty?: boolean
}>(), {
  hideEmpty: false
})

const visible = computed(() =>
  props.hideEmpty
    ? props.items.filter(i => i.value !== null && i.value !== undefined && i.value !== '')
    : props.items
)

function display(item: KeyValueItem): string {
  if (item.value === null || item.value === undefined || item.value === '') {
    return item.placeholder ?? '--'
  }
  return String(item.value)
}
</script>

<template>
  <dl class="divide-y divide-default">
    <div
      v-for="item in visible"
      :key="item.label"
      class="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
    >
      <dt class="text-sm text-muted shrink-0">{{ item.label }}</dt>
      <dd class="text-sm text-right min-w-0 flex items-center gap-1" :class="item.mono ? 'font-mono break-all' : ''">
        <span>{{ display(item) }}</span>
        <RxCopyButton
          v-if="item.copyable && item.value"
          :value="String(item.value)"
          icon-only
          size="xs"
        />
      </dd>
    </div>
  </dl>
</template>
