<script setup lang="ts">
const props = withDefaults(defineProps<{
  value: string
  label?: string
  size?: 'xs' | 'sm' | 'md'
  variant?: 'ghost' | 'outline' | 'subtle' | 'solid' | 'link'
  /** 只显示图标。 */
  iconOnly?: boolean
}>(), {
  label: '复制',
  size: 'xs',
  variant: 'ghost',
  iconOnly: false
})

const toast = useToast()
const copied = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | null = null

async function copy() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(props.value)
    } else {
      // 非安全上下文（http 局域网部署）下 clipboard API 不可用，退回 execCommand。
      const area = document.createElement('textarea')
      area.value = props.value
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    copied.value = true
    if (resetTimer) clearTimeout(resetTimer)
    resetTimer = setTimeout(() => { copied.value = false }, 2000)
  } catch {
    toast.add({ title: '复制失败', description: '请手动选中后复制', color: 'error' })
  }
}

onScopeDispose(() => {
  if (resetTimer) clearTimeout(resetTimer)
})
</script>

<template>
  <UButton
    :size="size"
    :variant="variant"
    color="neutral"
    :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
    :title="label"
    :aria-label="label"
    @click="copy"
  >
    <template v-if="!iconOnly">{{ copied ? '已复制' : label }}</template>
  </UButton>
</template>
