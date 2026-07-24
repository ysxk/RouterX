<script setup lang="ts">
import type { ApiResponse, SettingEntry } from '~/types/api'
import { isSensitiveSettingKey } from '~/types/api'

definePageMeta({
  layout: 'dashboard',
  // GET 和 PUT /v0/admin/setting 在后端都挂在 RequireSuperAdmin 之后
  // （internal/router/admin_router.go）。只挂 admin 的话 role=1 会进页面然后吃 403。
  middleware: ['setup', 'auth', 'admin', 'superadmin'],
  title: '系统设置'
})

const { apiGet, apiPut } = useApi()
const toast = useToast()

const settings = ref<SettingEntry[]>([])
const loading = ref(true)
const saving = ref(false)
const loadError = ref<string | null>(null)

/** 用户实际编辑过的值，key → 新值。只有这里的内容会被提交。 */
const edits = ref<Record<string, string>>({})

const sensitiveKeys = computed(() => new Set(
  settings.value.filter(s => isSensitiveSettingKey(s.key)).map(s => s.key)
))

const dirtyKeys = computed(() => Object.keys(edits.value))
const hasChanges = computed(() => dirtyKeys.value.length > 0)

/** 按 category 分组，category 为空的归到 general。 */
const groups = computed(() => {
  const map = new Map<string, SettingEntry[]>()
  for (const s of settings.value) {
    const cat = s.category || 'general'
    const list = map.get(cat)
    if (list) list.push(s)
    else map.set(cat, [s])
  }
  return [...map.entries()]
    .map(([category, items]) => ({
      category,
      items: [...items].sort((a, b) => a.key.localeCompare(b.key))
    }))
    .sort((a, b) => a.category.localeCompare(b.category))
})

async function fetchSettings() {
  loading.value = true
  loadError.value = null
  try {
    const res = await apiGet<ApiResponse<SettingEntry[]>>('/v0/admin/setting', { silent: true })
    settings.value = Array.isArray(res.data) ? res.data : []
    edits.value = {}
  } catch (err) {
    loadError.value = toErrorMessage(err, '设置加载失败')
  } finally {
    loading.value = false
  }
}

function omitKey(source: Record<string, string>, key: string): Record<string, string> {
  const { [key]: _removed, ...rest } = source
  return rest
}

function onEdit(key: string, value: string) {
  const original = settings.value.find(s => s.key === key)?.value ?? ''
  if (value === original) {
    // 改回原值就不再算作改动，避免把敏感项的脱敏掩码提交回去。
    edits.value = omitKey(edits.value, key)
    return
  }
  edits.value = { ...edits.value, [key]: value }
}

function resetKey(key: string) {
  edits.value = omitKey(edits.value, key)
}

async function saveSettings() {
  if (!hasChanges.value) return
  saving.value = true
  try {
    // 后端 BatchSet 绑定的是 map[string]string（internal/handler/setting_handler.go:44），
    // 不是 [{key,value}] 数组 —— 发数组会直接 400。
    //
    // 而且只提交改动过的键：敏感项读回来是脱敏掩码（`abcd...wxyz`），
    // 整表回写会用掩码覆盖真实密钥。
    await apiPut('/v0/admin/setting', { ...edits.value })
    toast.add({
      title: '已保存',
      description: `更新了 ${dirtyKeys.value.length} 项设置`,
      color: 'success'
    })
    await fetchSettings()
  } catch {
    // useApi 已经 toast
  } finally {
    saving.value = false
  }
}

onMounted(fetchSettings)
</script>

<template>
  <div>
    <UAlert
      v-if="loadError"
      class="mb-6"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="设置加载失败"
      :description="loadError"
    >
      <template #actions>
        <UButton size="xs" color="error" variant="outline" @click="fetchSettings">重试</UButton>
      </template>
    </UAlert>

    <div class="flex flex-wrap justify-between items-center gap-3 mb-6">
      <div>
        <p class="text-sm text-muted">仅超级管理员可修改。只有改动过的项会被提交。</p>
        <p v-if="hasChanges" class="text-sm text-warning mt-1">
          有 {{ dirtyKeys.length }} 项未保存的改动
        </p>
      </div>
      <div class="flex gap-2">
        <UButton
          v-if="hasChanges"
          color="neutral"
          variant="ghost"
          :disabled="saving"
          @click="edits = {}"
        >
          放弃改动
        </UButton>
        <UButton :loading="saving" :disabled="!hasChanges" @click="saveSettings">
          保存设置
        </UButton>
      </div>
    </div>

    <div v-if="loading" class="text-center py-12 text-muted">加载中...</div>

    <div v-else-if="settings.length === 0" class="text-center py-12">
      <UIcon name="i-lucide-settings" class="size-10 text-dimmed mx-auto mb-3" />
      <p class="text-muted">暂无设置项</p>
    </div>

    <div v-else class="space-y-6">
      <UCard v-for="group in groups" :key="group.category">
        <template #header>
          <div class="flex items-center gap-2">
            <h2 class="font-semibold">{{ group.category }}</h2>
            <UBadge color="neutral" variant="subtle" size="sm">{{ group.items.length }}</UBadge>
          </div>
        </template>

        <div class="divide-y divide-default">
          <div v-for="setting in group.items" :key="setting.key" class="py-4 first:pt-0 last:pb-0">
            <div class="flex flex-wrap items-center gap-2 mb-1">
              <label :for="`setting-${setting.key}`" class="text-sm font-medium font-mono">
                {{ setting.key }}
              </label>
              <UBadge
                v-if="sensitiveKeys.has(setting.key)"
                color="warning"
                variant="subtle"
                size="sm"
                icon="i-lucide-shield"
              >
                敏感
              </UBadge>
              <UBadge v-if="edits[setting.key] !== undefined" color="info" variant="subtle" size="sm">
                已修改
              </UBadge>
            </div>

            <p v-if="setting.description" class="text-xs text-muted mb-2">
              {{ setting.description }}
            </p>

            <div class="flex items-center gap-2">
              <UInput
                :id="`setting-${setting.key}`"
                :model-value="edits[setting.key] ?? setting.value"
                class="flex-1"
                :placeholder="sensitiveKeys.has(setting.key) ? '留空表示不修改' : ''"
                @update:model-value="onEdit(setting.key, String($event))"
              />
              <UButton
                v-if="edits[setting.key] !== undefined"
                icon="i-lucide-undo-2"
                color="neutral"
                variant="ghost"
                size="sm"
                title="撤销此项改动"
                @click="resetKey(setting.key)"
              />
            </div>

            <p v-if="sensitiveKeys.has(setting.key)" class="text-xs text-dimmed mt-1">
              当前值已脱敏显示，未修改则不会提交。
            </p>
          </div>
        </div>
      </UCard>
    </div>
  </div>
</template>
