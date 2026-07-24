import type { RunbookId } from './runbooks'

/**
 * 稳定错误码目录，转录自 docs/ERRORS.md 的 /v1 错误表。
 *
 * 控制台在日志、诊断和失败提示里都靠它把「一个 code」翻译成
 * 「发生了什么 / 下一步做什么 / 是否已经扣费」。
 * docs/CONSOLE.md §9 要求每个失败状态都必须给出下一步动作，所以 nextStep 是必填。
 */

/** 日志 error_source 的八个取值（docs/ERRORS.md）。 */
export type ErrorSource =
  | 'request' | 'auth' | 'quota' | 'route'
  | 'channel' | 'upstream' | 'billing' | 'system'

export const ERROR_SOURCE_LABELS: Record<ErrorSource, string> = {
  request: '请求',
  auth: '鉴权',
  quota: '额度',
  route: '路由',
  channel: '通道',
  upstream: '上游',
  billing: '计费',
  system: '系统'
}

export function errorSourceLabel(source: string | undefined | null): string {
  if (!source) return '未知'
  return ERROR_SOURCE_LABELS[source as ErrorSource] ?? source
}

/** 三态：明确是 / 明确否 / 不确定。 */
export type Tristate = boolean | 'maybe'

export interface ErrorEntry {
  code: string
  /** 短标题，用于徽章和表格。 */
  title: string
  /** 发生了什么。 */
  explain: string
  /** 下一步动作 —— docs/CONSOLE.md §9 要求必填。 */
  nextStep: string
  audience: 'user' | 'admin' | 'both'
  httpStatus: number
  source: ErrorSource
  runbook?: RunbookId
  /** 是否已经把请求发给上游厂商。 */
  calledUpstream: Tristate
  /** 是否产生了扣费。 */
  charged: Tristate
  /** 客户端是否可以保守重试。 */
  retryable: boolean
}

const ENTRIES: ErrorEntry[] = [
  // —— 初始化 ——
  {
    code: 'service_not_initialized',
    title: '系统未初始化',
    explain: '实例还没有完成首次初始化，尚未创建超级管理员。',
    nextStep: '先完成 /v0/setup/init 创建第一个超级管理员。',
    audience: 'admin', httpStatus: 503, source: 'system', runbook: 'RB-002',
    calledUpstream: false, charged: false, retryable: false
  },

  // —— 请求本身的问题 ——
  {
    code: 'invalid_request',
    title: '请求参数错误',
    explain: '请求转换或通用参数校验没通过。',
    nextStep: '按接口文档修正请求参数。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'invalid_json',
    title: 'JSON 解析失败',
    explain: '请求体不是合法 JSON。',
    nextStep: '检查并修正请求体 JSON 格式。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'invalid_multipart',
    title: '表单解析失败',
    explain: 'multipart 表单的 content-type、boundary 或字段有问题。',
    nextStep: '修正表单边界、字段名或文件。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'unsafe_multipart_file',
    title: '文件名不安全',
    explain: '上传文件名命中路径形态或危险扩展名扫描。',
    nextStep: '改用不带路径的正常图片/音频文件名重新上传。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'model_required',
    title: '缺少 model 字段',
    explain: '请求没有指定要调用的模型。',
    nextStep: '在请求体里补上 model 字段。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'invalid_embedding_input',
    title: 'Embeddings 输入非法',
    explain: 'input 的类型或内容不合法（空值、混合类型等）。',
    nextStep: '使用非空 string、非空 string 数组、token id 数组或其批量形式。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'embedding_batch_too_large',
    title: 'Embeddings 批量过大',
    explain: '字符串批量或 token 数组批量超过 2048。',
    nextStep: '把批量请求拆小后重试。',
    audience: 'user', httpStatus: 400, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },

  // —— 流式与协议能力边界 ——
  {
    code: 'unsupported_stream',
    title: '当前入口不支持流式',
    explain: '该入口协议或 APIType 尚未开放流式。',
    nextStep: '改为非流式请求，或等待对应协议的流式实现。',
    audience: 'user', httpStatus: 400, source: 'request', runbook: 'RB-005',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'unsupported_stream_channel',
    title: '通道不支持流式',
    explain: '流式请求命中了非 OpenAI SSE 形态的通道。',
    nextStep: '换用 OpenAI-compatible 流式通道，或改为非流式。',
    audience: 'admin', httpStatus: 502, source: 'channel', runbook: 'RB-005',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'unsupported_multipart_channel',
    title: '通道不支持文件表单',
    explain: '选中的上游 adapter 暂不支持 multipart 透传。',
    nextStep: '换用 OpenAI-compatible 通道。',
    audience: 'admin', httpStatus: 502, source: 'channel', runbook: 'RB-005',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'unsupported_api_type',
    title: '通道不支持该接口类型',
    explain: '选中的上游 adapter 不支持这个 APIType。',
    nextStep: '换用支持该 APIType 的通道，或对照 docs/PROTOCOLS.md 确认能力等级。',
    audience: 'admin', httpStatus: 502, source: 'channel', runbook: 'RB-005',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'unsupported_api',
    title: '接口不支持',
    explain: '已知前缀下访问了不支持的 API 路径。',
    nextStep: '换用受支持的接口路径。',
    audience: 'user', httpStatus: 404, source: 'request',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'model_not_found',
    title: '模型不存在',
    explain: '模型详情查询或模型匹配失败。',
    nextStep: '检查模型名是否正确，或查看可用模型列表。',
    audience: 'user', httpStatus: 404, source: 'route',
    calledUpstream: false, charged: false, retryable: false
  },

  // —— 鉴权与权限 ——
  {
    code: 'invalid_api_key',
    title: 'API Key 无效',
    explain: 'API Key 缺失或不存在。',
    nextStep: '确认使用的是 sk- 开头的 RouterX 用户 API Key，必要时重新创建。',
    audience: 'user', httpStatus: 401, source: 'auth', runbook: 'RB-003',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'expired_api_key',
    title: 'API Key 已过期',
    explain: 'API Key 超过了设置的过期时间。',
    nextStep: '创建新的 API Key，或轮换现有 Key。',
    audience: 'user', httpStatus: 401, source: 'auth', runbook: 'RB-003',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'user_disabled',
    title: '用户已禁用',
    explain: '账号被禁用或已软删除。',
    nextStep: '联系管理员启用账号。',
    audience: 'user', httpStatus: 403, source: 'auth',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'model_not_allowed',
    title: '无权访问该模型',
    explain: '策略或 API Key scope 禁止访问这个模型。',
    nextStep: '换用被允许的模型，或调整 API Key scope / 访问策略。',
    audience: 'both', httpStatus: 403, source: 'auth', runbook: 'RB-105',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'token_forbidden',
    title: 'API Key 被禁止',
    explain: 'Token 已禁用、已软删除，或被策略拒绝。',
    nextStep: '启用该 Key 或重新创建一个。',
    audience: 'user', httpStatus: 403, source: 'auth', runbook: 'RB-003',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'route_forbidden',
    title: '路由偏好越权',
    explain: 'API Key 或 channel-group scope 要求了无权访问的通道。',
    nextStep: '移除路由偏好，或让管理员调整权限。',
    audience: 'both', httpStatus: 403, source: 'route', runbook: 'RB-105',
    calledUpstream: false, charged: false, retryable: false
  },

  // —— 限流与额度 ——
  {
    code: 'rate_limit_exceeded',
    title: '触发限流',
    explain: '命中 RouterX 本地限流窗口。',
    nextStep: '降低并发或等待限流窗口过去后重试。',
    audience: 'user', httpStatus: 429, source: 'quota', runbook: 'RB-102',
    calledUpstream: false, charged: false, retryable: true
  },
  {
    code: 'rate_limit_unavailable',
    title: '限流依赖不可用',
    explain: '外部数据库或集群模式下 Redis 限流依赖不可用。',
    nextStep: '检查 Redis 连接和实例就绪状态，恢复后重试。',
    audience: 'admin', httpStatus: 503, source: 'system', runbook: 'RB-102A',
    calledUpstream: false, charged: false, retryable: true
  },
  {
    code: 'insufficient_quota',
    title: '额度不足',
    explain: '用户余额或该 API Key 的剩余预算不够本次调用。',
    nextStep: '充值、使用充值码，或联系管理员调整额度 / Key 预算。',
    audience: 'user', httpStatus: 429, source: 'quota', runbook: 'RB-004',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'insufficient_quota_after_usage',
    title: '实际用量超出可扣额度',
    explain: '上游返回的 usage 超过了预留的可扣额度。',
    nextStep: '调整预留策略和并发上限，必要时补充额度。',
    audience: 'admin', httpStatus: 429, source: 'billing', runbook: 'RB-104',
    calledUpstream: true, charged: 'maybe', retryable: false
  },

  // —— 路由与通道 ——
  {
    code: 'no_available_channel',
    title: '没有可用通道',
    explain: '没有任何启用的通道能承接这个模型的请求。',
    nextStep: '换一个模型，或让管理员检查通道启用状态、模型匹配和熔断状态。',
    audience: 'both', httpStatus: 502, source: 'route', runbook: 'RB-006',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'unsupported_channel',
    title: '通道类型无适配器',
    explain: '该通道类型还没有对应的 provider adapter。',
    nextStep: '禁用该通道，或换用受支持的 provider 类型。',
    audience: 'admin', httpStatus: 502, source: 'channel', runbook: 'RB-006',
    calledUpstream: false, charged: false, retryable: false
  },
  {
    code: 'upstream_secret_error',
    title: '上游密钥不可用',
    explain: '通道缺少下游密钥，或密钥无法解密。',
    nextStep: '检查 ENCRYPTION_KEY 和通道密钥配置（响应不会返回明文）。',
    audience: 'admin', httpStatus: 502, source: 'channel', runbook: 'RB-007',
    calledUpstream: false, charged: false, retryable: false
  },

  // —— 上游故障 ——
  {
    code: 'upstream_request_failed',
    title: '上游请求失败',
    explain: '网络错误或请求没能发出去。',
    nextStep: '检查网络连通性和上游可用性，非流式可保守重试。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-103',
    calledUpstream: 'maybe', charged: false, retryable: true
  },
  {
    code: 'upstream_response_failed',
    title: '上游响应读取失败',
    explain: '上游已响应，但响应体读取失败。',
    nextStep: '检查上游状态和响应大小，非流式可保守重试。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-103',
    calledUpstream: true, charged: 'maybe', retryable: true
  },
  {
    code: 'upstream_conversion_failed',
    title: '上游响应无法转换',
    explain: 'adapter 无法把上游响应转换成入口协议外形。',
    nextStep: '检查 adapter 与 APIType 的匹配情况，或降级字段。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-103',
    calledUpstream: true, charged: 'maybe', retryable: false
  },
  {
    code: 'usage_missing',
    title: '上游未返回 usage',
    explain: '上游成功但缺少 usage，且计费策略配置为 reject。',
    nextStep: '检查上游 usage 与 adapter，或把 billing.usage_missing_strategy 改回 minimum。',
    audience: 'admin', httpStatus: 502, source: 'billing', runbook: 'RB-104',
    calledUpstream: true, charged: false, retryable: false
  },
  {
    code: 'upstream_timeout',
    title: '上游超时',
    explain: '上游在 relay.timeout 内没有返回。',
    nextStep: '稍后重试；管理员检查上游耗时和超时设置。',
    audience: 'both', httpStatus: 504, source: 'upstream', runbook: 'RB-103',
    calledUpstream: 'maybe', charged: 'maybe', retryable: true
  },
  {
    code: 'upstream_400',
    title: '上游认为请求错误',
    explain: '上游返回 400，通常是转换后的请求参数不被接受。',
    nextStep: '检查请求参数和模型重写后的实际请求。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-101',
    calledUpstream: true, charged: false, retryable: false
  },
  {
    code: 'upstream_401',
    title: '上游认证失败',
    explain: '下游厂商拒绝了通道配置的密钥。',
    nextStep: '检查该通道的上游 API Key 是否有效。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-101',
    calledUpstream: true, charged: false, retryable: false
  },
  {
    code: 'upstream_403',
    title: '上游权限不足',
    explain: '下游账号没有访问该模型或该地区的权限。',
    nextStep: '检查上游账号权限、模型开通情况和 base URL 地区。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-101',
    calledUpstream: true, charged: false, retryable: false
  },
  {
    code: 'upstream_429',
    title: '上游限流',
    explain: '下游厂商对该账号限流。',
    nextStep: '降低并发、切换通道，或检查上游账号余额与 RPM/TPM 限制。',
    audience: 'admin', httpStatus: 429, source: 'upstream', runbook: 'RB-102',
    calledUpstream: true, charged: 'maybe', retryable: true
  },
  {
    code: 'upstream_5xx',
    title: '上游临时故障',
    explain: '下游厂商返回 5xx。',
    nextStep: '检查上游健康状态和熔断策略；默认 500/502/503/504 可按白名单重试。',
    audience: 'admin', httpStatus: 502, source: 'upstream', runbook: 'RB-103',
    calledUpstream: true, charged: 'maybe', retryable: true
  },

  // —— 计费与系统 ——
  {
    code: 'billing_failed',
    title: '计费失败',
    explain: '扣费事务或日志事实写入异常。',
    nextStep: '人工核对该 request_id 的账单与日志。',
    audience: 'admin', httpStatus: 500, source: 'billing', runbook: 'RB-104',
    calledUpstream: 'maybe', charged: 'maybe', retryable: false
  },
  {
    code: 'model_list_failed',
    title: '模型列表聚合失败',
    explain: '从通道聚合模型列表时出错。',
    nextStep: '检查各通道的模型列表拉取是否正常。',
    audience: 'admin', httpStatus: 500, source: 'system', runbook: 'RB-006',
    calledUpstream: 'maybe', charged: false, retryable: true
  },
  {
    code: 'internal_error',
    title: '内部错误',
    explain: '未分类的内部错误或 panic。',
    nextStep: '带上 request_id 查看系统日志。',
    audience: 'admin', httpStatus: 500, source: 'system',
    calledUpstream: 'maybe', charged: 'maybe', retryable: true
  }
]

export const ERROR_CATALOG: Record<string, ErrorEntry> = Object.fromEntries(
  ENTRIES.map(entry => [entry.code, entry])
)

export function getErrorEntry(code: string | undefined | null): ErrorEntry | undefined {
  if (!code) return undefined
  return ERROR_CATALOG[code]
}

/** 已知 code 用目录里的标题，未知 code 原样回显，避免用文案掩盖真实情况。 */
export function errorTitle(code: string | undefined | null, fallback = '未知错误'): string {
  if (!code) return fallback
  return ERROR_CATALOG[code]?.title ?? code
}

export function tristateLabel(value: Tristate): string {
  if (value === 'maybe') return '不确定'
  return value ? '是' : '否'
}
