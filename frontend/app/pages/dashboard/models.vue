<script setup lang="ts">
import type { UserModelInfo, UserModelListResult } from '~/types/api'
import { useResource } from '~/composables/useResource'

definePageMeta({
  layout: 'dashboard',
  middleware: ['setup', 'auth'],
  title: '可用模型',
  section: 'mine',
  level: 'L1'
})

/**
 * docs/CONSOLE.md §6 计费倍率：用户要能知道自己能调哪些模型、按什么规则计价。
 * 后端 /v0/user/models 返回 price_rule 和 pricing_ready，之前没有界面。
 */
const resource = useResource<UserModelListResult>('/v0/user/models')
const { data, state, error, refresh } = resource

const search = ref('')

const models = computed<UserModelInfo[]>(() => {
  const all = data.value?.models ?? []
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return all
  return all.filter(m =>
    (m.id ?? '').toLowerCase().includes(keyword) || (m.name ?? '').toLowerCase().includes(keyword)
  )
})

/** 没有定价规则的模型仍可调用，但会走默认计费口径 —— 要说清楚，不能用文案掩盖。 */
const unpricedCount = computed(() => (data.value?.models ?? []).filter(m => !m.pricing_ready).length)

const listState = computed(() => {
  if (state.value !== 'ready') return state.value
  return models.value.length ? 'ready' : 'empty'
})
</script>

<template>
  <div>
    <RxPageHeader description="这里列出当前账号可以调用的模型，以及各自的计价规则。模型名直接用于 /v1 请求的 model 字段。">
      <template #actions>
        <UInput v-model="search" placeholder="搜索模型" icon="i-lucide-search" class="w-56" />
      </template>
    </RxPageHeader>

    <RxStateBanner
      v-if="unpricedCount > 0"
      class="mb-4"
      state="degraded"
      title="部分模型尚未配置价格规则"
      :description="`有 ${unpricedCount} 个模型没有可用的计价规则，调用时会按系统默认口径计费。如需精确计价，请让管理员在模型价格中补充。`"
    />

    <RxStateSection :state="listState" :error="error" @retry="refresh">
      <template #empty>
        <RxEmptyState
          icon="i-lucide-boxes"
          :title="search ? '没有匹配的模型' : '暂无可用模型'"
          :description="search
            ? '换个关键词试试。'
            : '模型来自已启用的上游通道。没有可用通道时这里就是空的。'"
          :action="search
            ? { label: '清空搜索', icon: 'i-lucide-x' }
            : { label: '查看快速开始', to: '/dashboard/quickstart', icon: 'i-lucide-arrow-right' }"
          @action="search = ''"
        />
      </template>

      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        <UCard v-for="model in models" :key="model.id">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-mono text-sm font-medium truncate">{{ model.id }}</p>
              <p v-if="model.name && model.name !== model.id" class="text-xs text-muted truncate">
                {{ model.name }}
              </p>
            </div>
            <RxCopyButton :value="model.id ?? ''" icon-only size="xs" />
          </div>

          <div class="mt-3 flex items-center gap-2">
            <UBadge
              :color="model.pricing_ready ? 'success' : 'warning'"
              variant="subtle"
              size="sm"
            >
              {{ model.pricing_ready ? '已配置价格' : '未配置价格' }}
            </UBadge>
          </div>

          <p v-if="model.price_rule" class="mt-2 text-xs text-muted font-mono break-all">
            {{ model.price_rule }}
          </p>
        </UCard>
      </div>
    </RxStateSection>
  </div>
</template>
