import type { ApiResponse } from '~/types/api'
import { rawRequest, type ParseMode } from '~/utils/http'
import { ApiError } from '~/utils/apiError'

export interface ApiOptions {
  /**
   * 不弹 toast。渲染内联错误状态的页面应该用它，
   * 否则同一个失败会既进横幅又进 toast。
   */
  silent?: boolean
  headers?: Record<string, string>
  signal?: AbortSignal
}

interface InternalOptions extends ApiOptions {
  method?: string
  body?: unknown
  parse?: ParseMode
}

/** 后端 envelope 里可能出现的错误码字段（目前 /v0 只回 message，留作前向兼容）。 */
function readCode(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const code = (body as Record<string, unknown>).code
  return typeof code === 'string' && code ? code : undefined
}

function readMessage(body: unknown, fallbackStatus: number): string {
  if (body && typeof body === 'object') {
    const message = (body as Record<string, unknown>).message
    if (typeof message === 'string' && message) return message
  }
  return `HTTP ${fallbackStatus}`
}

export function useApi() {
  const auth = useAuthStore()
  const toast = useToast()

  async function request<T = unknown>(url: string, options: InternalOptions = {}): Promise<T> {
    const { method = 'GET', body, parse = 'json', silent, headers, signal } = options

    let res
    try {
      res = await rawRequest<unknown>(url, {
        method,
        body,
        parse,
        headers,
        signal,
        token: auth.token
      })
    } catch (err) {
      // rawRequest 只在网络层失败时抛（ApiError kind='network'）。
      if (!silent && err instanceof ApiError) {
        toast.add({ title: '错误', description: err.message, color: 'error' })
      }
      throw err
    }

    if (res.status === 401) {
      auth.logout()
      const err = new ApiError(readMessage(res.body, 401), {
        status: 401,
        kind: 'http',
        requestId: res.requestId,
        payload: res.body
      })
      if (!silent) {
        toast.add({ title: '未登录', description: '登录已过期，请重新登录', color: 'error' })
      }
      throw err
    }

    // blob / text 模式没有 envelope，只看 HTTP 状态。
    if (parse !== 'json') {
      if (!res.ok) {
        const err = new ApiError(`HTTP ${res.status}`, {
          status: res.status,
          kind: 'http',
          requestId: res.requestId,
          payload: res.body
        })
        if (!silent) toast.add({ title: '错误', description: err.message, color: 'error' })
        throw err
      }
      return res.body as T
    }

    const envelope = res.body as ApiResponse | undefined

    // 关键：后端有两条路径返回 HTTP 200 + success:false
    // （internal/handler/setup_handler.go 和 internal/middleware/setup.go 的未初始化拦截）。
    // 只看 response.ok 会把它们当成成功，页面于是静默渲染空数据。
    if (!res.ok || envelope?.success === false) {
      const err = new ApiError(readMessage(res.body, res.status), {
        status: res.ok ? 200 : res.status,
        kind: res.ok ? 'envelope' : 'http',
        code: readCode(res.body),
        requestId: res.requestId,
        payload: res.body
      })
      // 403 不登出 —— 它是「权限不够」而非「会话失效」，
      // 页面应该据此渲染 forbidden 状态并保持可恢复。
      if (!silent) {
        toast.add({
          title: err.isForbidden ? '权限不足' : '错误',
          description: err.message,
          color: 'error'
        })
      }
      throw err
    }

    return res.body as T
  }

  async function apiGet<T = unknown>(url: string, options?: ApiOptions): Promise<T> {
    return request<T>(url, { ...options })
  }

  async function apiPost<T = unknown>(url: string, body?: unknown, options?: ApiOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'POST', body })
  }

  async function apiPut<T = unknown>(url: string, body?: unknown, options?: ApiOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'PUT', body })
  }

  async function apiPatch<T = unknown>(url: string, body?: unknown, options?: ApiOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'PATCH', body })
  }

  async function apiDelete<T = unknown>(url: string, body?: unknown, options?: ApiOptions): Promise<T> {
    return request<T>(url, { ...options, method: 'DELETE', body })
  }

  /**
   * 下载接口（/v0/admin/log/export、/v0/admin/token/export 都返回 text/csv）。
   * 原来的客户端无条件调 response.json()，根本表达不了这两个接口。
   */
  async function apiDownload(url: string, fallbackName = 'download', options?: ApiOptions): Promise<void> {
    const res = await rawRequest<Blob>(url, {
      token: auth.token,
      parse: 'blob',
      headers: options?.headers,
      signal: options?.signal
    })

    if (!res.ok) {
      const err = new ApiError(`导出失败（HTTP ${res.status}）`, {
        status: res.status,
        kind: 'http',
        requestId: res.requestId
      })
      if (!options?.silent) {
        toast.add({ title: '错误', description: err.message, color: 'error' })
      }
      throw err
    }

    const href = URL.createObjectURL(res.body)
    const link = document.createElement('a')
    link.href = href
    link.download = res.filename || fallbackName
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(href)
  }

  return { apiGet, apiPost, apiPut, apiPatch, apiDelete, apiDownload }
}
