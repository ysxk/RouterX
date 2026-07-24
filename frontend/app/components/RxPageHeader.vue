<script setup lang="ts">
defineProps<{
  title?: string
  description?: string
}>()
</script>

<template>
  <div class="flex flex-wrap items-start justify-between gap-3 mb-6">
    <div class="min-w-0">
      <h1 v-if="title" class="text-lg font-semibold">{{ title }}</h1>
      <p v-if="description" class="text-sm text-muted mt-1">{{ description }}</p>
      <slot name="description" />
    </div>
    <div class="flex flex-wrap items-center gap-2 shrink-0">
      <slot name="actions" />
    </div>
  </div>
</template>
