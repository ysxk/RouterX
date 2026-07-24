import type { ApiResponse } from '~/types/api'
import { ApiError } from '~/utils/apiError'

/** 单对象版的状态机，和 usePaginatedList 保持同一套语义。 */
export type ResourceState = 'loading' | 'ready' | 'empty' | 'error' | 'forbidden'

export interface UseResourceOptions {
  immediate?: boolean
  /** 轮询间隔（毫秒）。quickstart 的「等待首次调用」用得到。 */
  pollMs?: number
}

export function useResource<T>(
  url: string | (() => string),
  options: UseResourceOptions = {}
) {
  const { immediate = true, pollMs } = options
  const { apiGet } = useApi()

  const data = ref<T | null>(null) as Ref<T | null>
  const loading = ref(false)
  const error = ref<ApiError | null>(null)
  const loaded = ref(false)

  let sequence = 0
  let pollTimer: ReturnType<typeof setInterval> | null = null

  const state = computed<ResourceState>(() => {
    if (loading.value && !loaded.value) return 'loading'
    if (error.value) return error.value.isForbidden ? 'forbidden' : 'error'
    if (data.value === null || data.value === undefined) return 'empty'
    return 'ready'
  })

  async function refresh() {
    const seq = ++sequence
    loading.value = true
    error.value = null
    try {
      const target = typeof url === 'function' ? url() : url
      const res = await apiGet<ApiResponse<T>>(target, { silent: true })
      if (seq !== sequence) return
      data.value = res.data ?? null
      loaded.value = true
    } catch (err) {
      if (seq !== sequence) return
      error.value = err instanceof ApiError
        ? err
        : new ApiError(toErrorMessage(err), { kind: 'network' })
    } finally {
      if (seq === sequence) loading.value = false
    }
  }

  function startPolling(intervalMs: number) {
    stopPolling()
    pollTimer = setInterval(() => {
      void refresh()
    }, intervalMs)
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  onScopeDispose(stopPolling)

  if (immediate) {
    onMounted(() => {
      void refresh()
      if (pollMs) startPolling(pollMs)
    })
  }

  return { data, loading, error, state, refresh, startPolling, stopPolling }
}
