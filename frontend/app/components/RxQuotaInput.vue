<script setup lang="ts">
import { QUOTA_PER_UNIT, UNLIMITED_QUOTA, toQuotaInput, parseQuotaInput } from '~/utils/quota'

/**
 * 额度输入：展示单位 ↔ int64 基础单位，并处理 -1 无限哨兵。
 *
 * 后端所有额度都是 `value * 100_000_000` 的整数，直接让用户填基础单位既反直觉
 * 又容易点错一个零。
 */
const props = withDefaults(defineProps<{
  allowUnlimited?: boolean
  label?: string
  placeholder?: string
  disabled?: boolean
}>(), {
  allowUnlimited: false,
  placeholder: '0'
})

/** 基础单位的额度值。allowUnlimited 时 -1 表示无限。 */
const model = defineModel<number>({ default: 0 })
const unlimited = defineModel<boolean>('unlimited', { default: false })

const text = ref(String(toQuotaInput(model.value)))

// 外部改动（例如打开编辑弹窗填充）要同步到输入框，但别覆盖用户正在敲的内容。
watch(model, (value) => {
  const next = String(toQuotaInput(value))
  if (next !== text.value && !unlimited.value) text.value = next
})

watch(unlimited, (isUnlimited) => {
  if (!props.allowUnlimited) return
  model.value = isUnlimited ? UNLIMITED_QUOTA : parseQuotaInput(text.value)
})

function onInput(value: string | number) {
  text.value = String(value)
  if (unlimited.value) return
  model.value = parseQuotaInput(text.value)
}
</script>

<template>
  <div class="space-y-2">
    <UCheckbox v-if="allowUnlimited" v-model="unlimited" label="无限额度" :disabled="disabled" />
    <UInput
      v-if="!allowUnlimited || !unlimited"
      :model-value="text"
      type="number"
      step="0.01"
      min="0"
      :placeholder="placeholder"
      :disabled="disabled"
      @update:model-value="onInput"
    >
      <template #trailing>
        <span class="text-xs text-dimmed">额度单位</span>
      </template>
    </UInput>
    <p v-if="!allowUnlimited || !unlimited" class="text-xs text-dimmed">
      1 额度单位 = {{ QUOTA_PER_UNIT.toLocaleString('zh-CN') }} 基础单位
    </p>
  </div>
</template>
