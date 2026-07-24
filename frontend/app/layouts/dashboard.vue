<script setup lang="ts">
import type { ApiResponse, DashboardStats } from '~/types/api'
import { findNavItem } from '~/utils/navigation'
import { failedDependencies } from '~/utils/readiness'

const auth = useAuthStore()
const route = useRoute()
const { apiGet } = useApi()

const pageTitle = computed(() => route.meta.title ?? '')

const breadcrumb = computed(() => {
  const found = findNavItem(route.path)
  const items: Array<{ label: string, to?: string }> = []
  if (found) {
    items.push({ label: found.section.label })
    items.push({ label: found.item.label, to: found.item.to })
  }
  // 详情页在导航注册表里没有条目，用 page meta 的标题补一级。
  if (pageTitle.value && items.at(-1)?.label !== pageTitle.value) {
    items.push({ label: pageTitle.value })
  }
  return items
})

/**
 * 全局就绪横幅。
 *
 * docs/CONSOLE.md §5.1 要求看板展示 /ready 和依赖状态；放在 layout 里意味着
 * 依赖出问题时管理员在**任何**管理页都能看到，而不用先想到去点看板。
 */
const dashboard = ref<DashboardStats | null>(null)

const failedDeps = computed(() => failedDependencies(dashboard.value?.dependencies))

const notReady = computed(() => dashboard.value?.ready === false)

async function loadReadiness() {
  if (!auth.isAdmin) return
  try {
    const res = await apiGet<ApiResponse<DashboardStats>>('/v0/admin/dashboard', { silent: true })
    dashboard.value = res.data ?? null
  } catch {
    // 就绪状态拿不到不该打断页面本身
  }
}

onMounted(loadReadiness)

const mobileNavOpen = ref(false)

// 移动端点完链接要收起抽屉
watch(() => route.path, () => { mobileNavOpen.value = false })
</script>

<template>
  <UApp>
    <div class="flex h-screen overflow-hidden">
      <!-- 桌面侧边栏 -->
      <aside class="hidden lg:flex w-64 border-r border-default flex-col flex-shrink-0">
        <div class="h-16 flex items-center px-4 border-b border-default">
          <NuxtLink to="/" class="flex items-center gap-2 font-bold text-xl">
            <UIcon name="i-lucide-route" class="size-6 text-primary" />
            RouterX
          </NuxtLink>
        </div>

        <RxNavSidebar />

        <div class="p-3 border-t border-default">
          <div class="flex items-center gap-3">
            <UAvatar :text="(auth.user?.display_name || auth.user?.username || '?').charAt(0)" size="sm" />
            <div class="flex-1 min-w-0">
              <p class="text-sm font-medium truncate">
                {{ auth.user?.display_name || auth.user?.username }}
              </p>
              <p class="text-xs text-muted truncate">
                {{ auth.isSuperAdmin ? '超级管理员' : auth.isAdmin ? '管理员' : '用户' }}
              </p>
            </div>
            <UButton
              icon="i-lucide-log-out"
              color="neutral"
              variant="ghost"
              size="xs"
              title="退出登录"
              @click="auth.logout()"
            />
          </div>
        </div>
      </aside>

      <!-- 移动端抽屉 -->
      <USlideover v-model:open="mobileNavOpen" side="left" title="导航">
        <template #body>
          <RxNavSidebar />
        </template>
      </USlideover>

      <div class="flex-1 flex flex-col overflow-hidden">
        <header class="h-16 border-b border-default flex items-center justify-between gap-3 px-4 lg:px-6">
          <div class="flex items-center gap-3 min-w-0">
            <UButton
              class="lg:hidden"
              icon="i-lucide-menu"
              color="neutral"
              variant="ghost"
              aria-label="打开导航"
              @click="mobileNavOpen = true"
            />
            <div class="min-w-0">
              <UBreadcrumb
                v-if="breadcrumb.length > 1"
                :items="breadcrumb"
                class="hidden sm:flex text-xs"
              />
              <div class="text-lg font-semibold truncate">{{ pageTitle }}</div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <UColorModeButton />
          </div>
        </header>

        <main class="flex-1 overflow-y-auto p-4 lg:p-6">
          <RxStateBanner
            v-if="notReady"
            class="mb-6"
            state="blocked"
            title="服务未就绪"
            :description="`/ready 返回 ${dashboard?.ready_status || 'not_ready'}，部分功能可能不可用。`"
            :details="Object.fromEntries(failedDeps.map(d => [d.label, d.text]))"
            runbook="RB-001"
          />
          <slot />
        </main>
      </div>
    </div>
  </UApp>
</template>
