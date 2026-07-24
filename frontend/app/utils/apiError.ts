/**
 * 统一的接口错误对象。
 *
 * 后端有两种失败外形：
 * - `common.FailWithStatus` —— 真实 HTTP 状态码 + `{success:false, message}`（绝大多数）
 * - `common.Fail` —— HTTP 200 + `{success:false, message}`（仅 setup 状态查询和未初始化拦截）
 *
 * 两种都要归一成 ApiError，否则 200 的那条会被当成成功。
 */
export type ApiErrorKind = 'network' | 'http' | 'envelope' | 'parse'

export class ApiError extends Error {
  readonly status: number
  readonly kind: ApiErrorKind
  readonly code?: string
  readonly requestId?: string
  readonly payload?: unknown

  constructor(message: string, init: {
    status?: number
    kind: ApiErrorKind
    code?: string
    requestId?: string
    payload?: unknown
    cause?: unknown
  }) {
    super(message)
    this.name = 'ApiError'
    this.status = init.status ?? 0
    this.kind = init.kind
    this.code = init.code
    this.requestId = init.requestId
    this.payload = init.payload
    if (init.cause !== undefined) this.cause = init.cause
  }

  /** 未登录或登录过期 —— 调用方应登出。 */
  get isUnauthorized(): boolean {
    return this.status === 401
  }

  /**
   * 权限不足 —— 调用方**不应**登出，而应渲染 forbidden 状态。
   * 例如普通管理员访问超管专属的 /v0/admin/setting。
   */
  get isForbidden(): boolean {
    return this.status === 403
  }

  /** 后端不可达（DNS、连接被拒、离线），区别于后端返回了错误。 */
  get isNetwork(): boolean {
    return this.kind === 'network'
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError
}

/** 任意异常 → 可展示的中文消息。 */
export function toErrorMessage(err: unknown, fallback = '请求失败'): string {
  if (isApiError(err)) return err.message || fallback
  if (err instanceof Error) return err.message || fallback
  return fallback
}
