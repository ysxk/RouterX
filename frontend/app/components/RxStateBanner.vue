<script setup lang="ts">
import { getRunbook, runbookDocUrl, type RunbookId } from '~/utils/runbooks'
import { getErrorEntry, tristateLabel } from '~/utils/errorCatalog'

/**
 * docs/CONSOLE.md §1 的六态状态条。
 *
 * 契约要求「状态先于操作」：每个能力区先说明现在能不能用、为什么不能、下一步做什么，
 * 再给修改入口。error 态还必须带稳定 code 和 request_id（§9）。
 */
export type BannerState = 'ready' | 'empty' | 'blocked' | 'degraded' | 'forbidden' | 'error'

interface BannerAction {
  label: string
  to?: string
  icon?: string
  onClick?: () => void
}

const props = withDefaults(defineProps<{
  state: BannerState
  title: string
  description?: string
  /** 稳定错误码，用于展开解释和 Runbook。 */
  code?: string
  requestId?: string
  runbook?: RunbookId
  /** 附加事实，例如 { 通道: 'openai-main', 模型: 'gpt-4o-mini' }。 */
  details?: Record<string, string | number | undefined | null>
  actions?: BannerAction[]
  /** 需要哪个角色 —— forbidden 态用。不展示敏感资源信息。 */
  requiredRole?: string
}>(), {
  actions: () => []
})

const STATE_META: Record<BannerState, { color: 'success' | 'neutral' | 'error' | 'warning' | 'info', icon: string }> = {
  ready: { color: 'success', icon: 'i-lucide-circle-check' },
  empty: { color: 'neutral', icon: 'i-lucide-inbox' },
  blocked: { color: 'error', icon: 'i-lucide-octagon-x' },
  degraded: { color: 'warning', icon: 'i-lucide-triangle-alert' },
  forbidden: { color: 'warning', icon: 'i-lucide-lock' },
  error: { color: 'error', icon: 'i-lucide-circle-alert' }
}

const meta = computed(() => STATE_META[props.state])
const entry = computed(() => getErrorEntry(props.code))
/** 显式传入的 runbook 优先，否则用错误码目录里的映射。 */
const runbook = computed(() => getRunbook(props.runbook ?? entry.value?.runbook))

const detailEntries = computed(() =>
  Object.entries(props.details ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
)

const expanded = ref(false)
const hasDisclosure = computed(() => !!entry.value || !!runbook.value)
</script>

<template>
  <UAlert
    :color="meta.color"
    variant="subtle"
    :icon="meta.icon"
    :title="title"
  >
    <template #description>
      <div class="space-y-2">
        <p v-if="description">{{ description }}</p>

        <p v-if="state === 'forbidden' && requiredRole" class="text-sm">
          需要 <strong>{{ requiredRole }}</strong> 权限。
        </p>

        <!-- 错误码解释：说清楚发生了什么、是否已调上游、是否扣费、下一步 -->
        <p v-if="entry" class="text-sm">{{ entry.explain }}</p>
        <p v-if="entry" class="text-sm font-medium">下一步：{{ entry.nextStep }}</p>

        <dl v-if="detailEntries.length" class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <template v-for="[label, value] in detailEntries" :key="label">
            <dt class="text-muted">{{ label }}</dt>
            <dd class="font-mono break-all">{{ value }}</dd>
          </template>
        </dl>

        <div v-if="code || requestId" class="flex flex-wrap items-center gap-2 text-xs">
          <UBadge v-if="code" color="neutral" variant="outline" class="font-mono">{{ code }}</UBadge>
          <span v-if="requestId" class="text-muted font-mono">request_id: {{ requestId }}</span>
          <RxCopyButton v-if="requestId" :value="requestId" label="复制 request_id" size="xs" />
        </div>

        <div v-if="entry" class="flex flex-wrap gap-3 text-xs text-muted">
          <span>是否已调用上游：{{ tristateLabel(entry.calledUpstream) }}</span>
          <span>是否扣费：{{ tristateLabel(entry.charged) }}</span>
          <span>可否重试：{{ entry.retryable ? '可保守重试' : '不建议重试' }}</span>
        </div>

        <!-- Runbook 步骤内联展示：docs/ 不随 SPA 发布，只给链接对自部署运维是死路 -->
        <div v-if="hasDisclosure">
          <UButton
            size="xs"
            color="neutral"
            variant="link"
            class="px-0"
            :icon="expanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
            @click="expanded = !expanded"
          >
            {{ expanded ? '收起排查步骤' : '查看排查步骤' }}
          </UButton>

          <div v-if="expanded && runbook" class="mt-2 rounded border border-default p-3">
            <p class="text-sm font-medium mb-2">
              {{ runbook.id }} · {{ runbook.title }}
            </p>
            <ol class="list-decimal list-inside space-y-1 text-sm text-muted">
              <li v-for="(step, i) in runbook.steps" :key="i">{{ step }}</li>
            </ol>
            <ULink
              :to="runbookDocUrl(runbook.id)"
              target="_blank"
              class="text-xs mt-2 inline-block"
            >
              查看完整 Runbook 文档
            </ULink>
          </div>
        </div>
      </div>
    </template>

    <template v-if="actions.length" #actions>
      <UButton
        v-for="action in actions"
        :key="action.label"
        size="xs"
        :color="meta.color"
        variant="outline"
        :to="action.to"
        :icon="action.icon"
        @click="action.onClick?.()"
      >
        {{ action.label }}
      </UButton>
    </template>
  </UAlert>
</template>
