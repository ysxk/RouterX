<script setup lang="ts">
/** 多语言调用示例，用于快速开始页（docs/CONSOLE.md §3.4）。 */
export interface CodeSample {
  lang: string
  label: string
  code: string
}

const props = defineProps<{
  samples: CodeSample[]
}>()

const active = ref(0)
const current = computed(() => props.samples[active.value] ?? props.samples[0])
</script>

<template>
  <div class="rounded-lg border border-default overflow-hidden">
    <div class="flex items-center justify-between gap-2 border-b border-default bg-elevated px-2 py-1">
      <div class="flex gap-1 overflow-x-auto">
        <UButton
          v-for="(sample, i) in samples"
          :key="sample.lang"
          size="xs"
          :color="i === active ? 'primary' : 'neutral'"
          :variant="i === active ? 'subtle' : 'ghost'"
          @click="active = i"
        >
          {{ sample.label }}
        </UButton>
      </div>
      <RxCopyButton v-if="current" :value="current.code" size="xs" />
    </div>
    <pre class="text-xs font-mono p-3 overflow-x-auto"><code>{{ current?.code }}</code></pre>
  </div>
</template>
