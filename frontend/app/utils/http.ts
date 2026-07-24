import { ApiError } from './apiError'

/**
 * 无框架依赖的请求内核。
 *
 * 只负责：header 组装、Bearer 注入、request_id 捕获、按类型解析响应体。
 * 不做 toast、不做跳转、不碰 store —— 这样 useApi 和 auth store 可以共用同一条代码路径，
 * 而不会形成 useApi → useAuthStore → useApi 的循环。
 */

/** 后端默认的 request id 响应头，可由 settings `observability.request_id_header` 改写。 */
export const DEFAULT_REQUEST_ID_HEADER = 'X-Request-Id'

export type ParseMode = 'json' | 'text' | 'blob'

export interface RawRequestOptions {
  method?: string
  body?: unknown
  token?: string | null
  headers?: Record<string, string>
  signal?: AbortSignal
  /** 响应体解析方式，默认 json。CSV 导出用 blob。 */
  parse?: ParseMode
}

export interface RawResponse<T = unknown> {
  status: number
  ok: boolean
  body: T
  headers: Headers
  requestId?: string
  /** 从 Content-Disposition 解析出的文件名，仅 blob 模式下可能有值。 */
  filename?: string
}

function readRequestId(headers: Headers): string | undefined {
  // Headers.get 大小写不敏感，直接读默认头即可覆盖绝大多数部署。
  return headers.get(DEFAULT_REQUEST_ID_HEADER) ?? undefined
}

function readFilename(headers: Headers): string | undefined {
  const disposition = headers.get('Content-Disposition')
  if (!disposition) return undefined
  // RFC 5987 的 filename* 优先，其次是普通 filename。
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1])
    } catch {
      // 解析不出来就退回普通 filename
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  return plain?.[1]
}

export async function rawRequest<T = unknown>(
  url: string,
  options: RawRequestOptions = {}
): Promise<RawResponse<T>> {
  const { method = 'GET', body, token, headers: extraHeaders, signal, parse = 'json' } = options

  const headers: Record<string, string> = { ...extraHeaders }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers,
      signal,
      body: body === undefined
        ? undefined
        : isFormData
          ? (body as FormData)
          : JSON.stringify(body)
    })
  } catch (cause) {
    // 走到这里说明请求根本没送达（离线、DNS、连接被拒、被中止）。
    // 这必须和「后端返回了错误」区分开 —— auth store 依赖这个区分，
    // 否则后端抖一下就会把已登录用户判定成「系统未初始化」并踢去 /setup。
    throw new ApiError('无法连接到服务器', { kind: 'network', cause })
  }

  const requestId = readRequestId(response.headers)

  let parsed: unknown
  try {
    if (parse === 'blob') {
      parsed = await response.blob()
    } else if (parse === 'text') {
      parsed = await response.text()
    } else {
      const raw = await response.text()
      parsed = raw ? JSON.parse(raw) : {}
    }
  } catch (cause) {
    throw new ApiError('响应解析失败', {
      status: response.status,
      kind: 'parse',
      requestId,
      cause
    })
  }

  return {
    status: response.status,
    ok: response.ok,
    body: parsed as T,
    headers: response.headers,
    requestId,
    filename: parse === 'blob' ? readFilename(response.headers) : undefined
  }
}

/** 把查询参数拼成 query string，丢弃 undefined / null / 空字符串。 */
export function buildQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null || item === '') continue
        search.append(key, String(item))
      }
      continue
    }
    search.append(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

/** 拼接路径和查询参数。 */
export function withQuery(path: string, params: Record<string, unknown>): string {
  return `${path}${buildQuery(params)}`
}
