<script setup lang="ts">
import { visibleSections, type NavSection } from '~/utils/navigation'

/**
 * 分组导航。
 *
 * 替换掉 layouts/dashboard.vue 里那两个按 isAdmin 整体切换的扁平数组 ——
 * 那个写法有两个问题：装不下 30 多个路由，而且管理员根本进不去 /dashboard/*，
 * 可他们自己也有额度、Token 和日志。
 *
 * 未落地的路由会被自动过滤掉（router.resolve 匹配不到就不渲染），
 * 所以分期交付过程中导航里不会出现点了 404 的项。
 */
const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const OPEN_KEY = 'routerx_nav_open'
const ADVANCED_KEY = 'routerx_nav_advanced'

const openGroups = ref<Record<string, boolean>>({})
const showAdvanced = ref(false)

function routeExists(path: string): boolean {
  return router.resolve(path).matched.length > 0
}

const sections = computed(() => visibleSections({
  isAdmin: auth.isAdmin,
  isSuperAdmin: auth.isSuperAdmin,
  showAdvanced: showAdvanced.value,
  routeExists
}))

function isOpen(section: NavSection): boolean {
  return openGroups.value[section.id] ?? section.defaultOpen
}

function toggle(section: NavSection) {
  openGroups.value = { ...openGroups.value, [section.id]: !isOpen(section) }
  if (import.meta.client) {
    localStorage.setItem(OPEN_KEY, JSON.stringify(openGroups.value))
  }
}

watch(showAdvanced, (value) => {
  if (import.meta.client) localStorage.setItem(ADVANCED_KEY, String(value))
})

onMounted(() => {
  try {
    const savedOpen = localStorage.getItem(OPEN_KEY)
    if (savedOpen) openGroups.value = JSON.parse(savedOpen)
    const savedAdvanced = localStorage.getItem(ADVANCED_KEY)
    if (savedAdvanced !== null) {
      showAdvanced.value = savedAdvanced === 'true'
    } else {
      // 没有偏好时：管理员默认打开高级区，普通用户默认关闭（渐进披露）。
      showAdvanced.value = auth.isAdmin
    }
  } catch {
    // localStorage 不可用（隐私模式）就用默认值
  }
})

/**
 * 高亮当前项。
 *
 * 不能直接用 startsWith：`/dashboard` 是每个 `/dashboard/*` 的前缀，
 * 那样「概览」会在所有用户页上都亮着。取**最长**匹配前缀才是当前项。
 */
const activePath = computed(() => {
  let best = ''
  for (const section of sections.value) {
    for (const item of section.items) {
      const matches = route.path === item.to || route.path.startsWith(`${item.to}/`)
      if (matches && item.to.length > best.length) best = item.to
    }
  }
  return best
})

function isActive(path: string): boolean {
  return activePath.value === path
}
</script>

<template>
  <nav class="flex-1 overflow-y-auto px-2 py-3">
    <div v-for="section in sections" :key="section.id" class="mb-1">
      <button
        type="button"
        class="w-full flex items-center gap-2 px-2 py-1.5 text-xs font-medium text-muted hover:text-default rounded transition"
        @click="toggle(section)"
      >
        <UIcon :name="section.icon" class="size-3.5 shrink-0" />
        <span class="flex-1 text-left">{{ section.label }}</span>
        <UIcon
          :name="isOpen(section) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
          class="size-3.5 shrink-0"
        />
      </button>

      <ul v-show="isOpen(section)" class="mt-0.5 space-y-0.5">
        <li v-for="item in section.items" :key="item.to">
          <NuxtLink
            :to="item.to"
            class="flex items-center gap-2 px-2 py-1.5 text-sm rounded transition"
            :class="isActive(item.to)
              ? 'bg-elevated text-highlighted font-medium'
              : 'text-default hover:bg-elevated/60'"
          >
            <UIcon :name="item.icon" class="size-4 shrink-0" />
            <span class="truncate">{{ item.label }}</span>
          </NuxtLink>
        </li>
      </ul>
    </div>

    <div class="mt-3 pt-3 border-t border-default">
      <label class="flex items-center gap-2 px-2 cursor-pointer">
        <USwitch v-model="showAdvanced" size="sm" />
        <span class="text-xs text-muted">显示高级功能</span>
      </label>
    </div>
  </nav>
</template>
