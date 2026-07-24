import type { PaginatedResponse } from '~/types/api'
import { withQuery } from '~/utils/http'
import { ApiError } from '~/utils/apiError'

/** docs/CONSOLE.md §1 的状态模型在列表场景下的投影。 */
export type ListState = 'loading' | 'ready' | 'empty' | 'error' | 'forbidden'

/** 后端 page_size 上限（docs/apifox/openapi.yaml 的 PageSize 参数）。 */
export const MAX_PAGE_SIZE = 100

export interface UsePaginatedListOptions<F extends Record<string, unknown>> {
  /** 列表接口路径，不含查询串。 */
  url: string
  /** 筛选条件初值，同时作为「清空筛选」的目标。 */
  filters?: F
  /** 固定查询参数，不参与筛选状态和 URL 同步。 */
  params?: Record<string, unknown>
  pageSize?: number
  immediate?: boolean
  /** 把 page 和筛选同步进地址栏，让筛选结果可以直接发给别人。 */
  syncQuery?: boolean
  /** 筛选变更防抖毫秒，避免输入框每个字符都发一次请求。 */
  debounceMs?: number
  /** 需要从地址栏字符串还原成 number 的筛选键。 */
  numericFilters?: Array<keyof F & string>
}

export function usePaginatedList<
  T,
  F extends Record<string, unknown> = Record<string, unknown>
>(options: UsePaginatedListOptions<F>) {
  const {
    url,
    filters: initialFilters = {} as F,
    params = {},
    pageSize: initialPageSize = 20,
    immediate = true,
    syncQuery = true,
    debounceMs = 300,
    numericFilters = []
  } = options

  const { apiGet } = useApi()
  const route = useRoute()
  const router = useRouter()

  const defaults = { ...initialFilters }
  const numericKeys = new Set<string>(numericFilters)

  function coerce(key: string, raw: unknown): unknown {
    const value = Array.isArray(raw) ? raw[0] : raw
    if (value === null || value === undefined || value === '') return undefined
    if (numericKeys.has(key)) {
      const num = Number(value)
      return Number.isNaN(num) ? undefined : num
    }
    return String(value)
  }

  function initialState(): { page: number, filters: F } {
    if (!syncQuery) return { page: 1, filters: { ...defaults } }
    const query = route.query
    const restored = { ...defaults } as Record<string, unknown>
    for (const key of Object.keys(defaults)) {
      if (query[key] !== undefined) restored[key] = coerce(key, query[key])
    }
    const parsedPage = Number(query.page)
    return {
      page: Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : 1,
      filters: restored as F
    }
  }

  const restored = initialState()

  const items = ref<T[]>([]) as Ref<T[]>
  const total = ref(0)
  const page = ref(restored.page)
  const pageSize = ref(Math.min(Math.max(1, initialPageSize), MAX_PAGE_SIZE))
  const loading = ref(false)
  const error = ref<ApiError | null>(null)
  const filters = ref<F>(restored.filters) as Ref<F>
  const loaded = ref(false)

  /** 丢弃过期响应：筛选连点时旧请求可能后到。 */
  let sequence = 0

  const state = computed<ListState>(() => {
    if (loading.value && !loaded.value) return 'loading'
    if (error.value) return error.value.isForbidden ? 'forbidden' : 'error'
    if (items.value.length === 0) return 'empty'
    return 'ready'
  })

  const hasActiveFilters = computed(() =>
    Object.entries(filters.value).some(([key, value]) => {
      if (value === undefined || value === null || value === '') return false
      return value !== defaults[key]
    })
  )

  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))

  function syncToQuery() {
    if (!syncQuery) return
    const next: Record<string, string> = {}
    for (const [key, value] of Object.entries(filters.value)) {
      if (value === undefined || value === null || value === '') continue
      next[key] = String(value)
    }
    if (page.value > 1) next.page = String(page.value)

    // 只在真的变了的时候写，避免 replace 循环。
    const current = route.query
    const sameLength = Object.keys(current).length === Object.keys(next).length
    const sameValues = Object.entries(next).every(([k, v]) => String(current[k] ?? '') === v)
    if (sameLength && sameValues) return

    router.replace({ query: next })
  }

  async function fetchPage() {
    const seq = ++sequence
    loading.value = true
    error.value = null
    try {
      const query = {
        ...params,
        ...filters.value,
        page: page.value,
        page_size: pageSize.value
      }
      const res = await apiGet<PaginatedResponse<T>>(withQuery(url, query), { silent: true })
      if (seq !== sequence) return
      items.value = res.data?.data ?? []
      total.value = res.data?.total ?? 0
      loaded.value = true
    } catch (err) {
      if (seq !== sequence) return
      error.value = err instanceof ApiError
        ? err
        : new ApiError(toErrorMessage(err), { kind: 'network' })
      items.value = []
      total.value = 0
    } finally {
      if (seq === sequence) loading.value = false
    }
  }

  async function refresh() {
    syncToQuery()
    await fetchPage()
  }

  function resetFilters() {
    filters.value = { ...defaults }
    page.value = 1
  }

  function setPage(next: number) {
    page.value = Math.min(Math.max(1, next), totalPages.value)
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null

  watch(filters, () => {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      // 筛选变了就回到第一页。page 本来就是 1 时 page 的 watcher 不会触发，
      // 所以这里要自己发请求；否则交给 page watcher，避免发两次。
      if (page.value !== 1) {
        page.value = 1
      } else {
        void refresh()
      }
    }, debounceMs)
  }, { deep: true })

  watch(page, () => {
    void refresh()
  })

  onScopeDispose(() => {
    if (debounceTimer) clearTimeout(debounceTimer)
  })

  if (immediate) {
    onMounted(() => {
      void refresh()
    })
  }

  return {
    items,
    total,
    totalPages,
    page,
    pageSize,
    loading,
    error,
    state,
    filters,
    hasActiveFilters,
    refresh,
    resetFilters,
    setPage
  }
}
