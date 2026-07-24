<script setup lang="ts">
import type { ChannelInfo } from '~/types/api'
import { CHANNEL_HEALTH_LABELS, CHANNEL_HEALTH_REASON_LABELS } from '~/types/api'
import { formatDuration } from '~/composables/useFormat'

/**
 * 通道健康状态。
 *
 * health_status / health_reason / cooldown_remaining_seconds 后端一直在返回
 * （internal/dto/channel.go），前端此前完全没用。它们直接满足
 * docs/CONSOLE.md §5.4 的故障状态和 §8 的通道健康要求。
 */
const props = defineProps<{ channel: ChannelInfo }>()

const COLORS: Record<string, 'success' | 'neutral' | 'error' | 'warning'> = {
  healthy: 'success',
  disabled: 'neutral',
  tripped: 'error',
  probing: 'warning'
}

const status = computed(() => props.channel.health_status ?? 'healthy')
const color = computed(() => COLORS[status.value] ?? 'neutral')
const label = computed(() => CHANNEL_HEALTH_LABELS[status.value] ?? status.value)

const reason = computed(() => {
  const raw = props.channel.health_reason
  // reason='ok' 时没有额外信息，不用占版面。
  if (!raw || raw === 'ok') return undefined
  return CHANNEL_HEALTH_REASON_LABELS[raw] ?? raw
})

const cooldown = computed(() => {
  const seconds = props.channel.cooldown_remaining_seconds
  if (!seconds || seconds <= 0) return undefined
  return formatDuration(seconds * 1000)
})
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <UBadge :color="color" variant="subtle">{{ label }}</UBadge>
    <span v-if="reason" class="text-xs text-muted">{{ reason }}</span>
    <span v-if="cooldown" class="text-xs text-muted">冷却剩余 {{ cooldown }}</span>
    <UBadge
      v-if="(channel.error_count ?? 0) > 0"
      color="warning"
      variant="outline"
      size="sm"
    >
      错误 {{ channel.error_count }}
    </UBadge>
  </div>
</template>
