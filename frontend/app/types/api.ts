/**
 * 接口类型门面。
 *
 * 实体形状来自 `openapi.d.ts`（由 `bun run gen:api` 从 docs/apifox/openapi.yaml 生成）。
 * 手写类型漂移过一次：BillingInfo 声明了 remaining_quota / used_quota / total_calls，
 * 而后端只返回 call_count / total_quota / total_tokens，页面因此长期显示 NaN 而编译器不报错。
 *
 * 但生成结果不能全盘照收：
 * 1. spec 没给响应实体标 required，所有字段都是可选的 —— 对 id 这类必然存在的字段用
 *    WithRequired 收紧，否则每个 :key 和路径参数都要判空。
 * 2. spec 的枚举描述不可信（role 被写成 1/10/100，实际是 0/1/2），
 *    所以下面的枚举常量一律对照 Go 源码手写。
 */
import type { components } from './openapi'

type Schemas = components['schemas']

/** 把指定字段从可选变必选（保留原本的 null 可能性）。 */
type WithRequired<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: T[P] }

/**
 * 表单绑定用的形状：去掉 null。
 *
 * spec 给很多可选字段加了 `| null`，而 Nuxt UI 的 v-model 只接受
 * `string | number | undefined`。表单内部用 undefined 表示「没填」，
 * 提交时再由后端按缺省处理，语义一致且不用在每个 v-model 上判空。
 */
export type FormOf<T> = { [K in keyof T]: Exclude<T[K], null> }

// ---------------------------------------------------------------------------
// 响应包壳（spec 里是 allOf 组合，生成出来很难用，保持手写）
// ---------------------------------------------------------------------------

export interface ApiResponse<T = unknown> {
  success: boolean
  message: string
  data: T
}

export interface PaginatedResult<T = unknown> {
  total: number
  page: number
  page_size: number
  data: T[]
}

export type PaginatedResponse<T = unknown> = ApiResponse<PaginatedResult<T>>

// ---------------------------------------------------------------------------
// 初始化与会话
// ---------------------------------------------------------------------------

export type InitStatus = WithRequired<Schemas['SetupStatus'], 'initialized'>
export type SetupInitRequest = Schemas['SetupInitRequest']
/**
 * spec 把 `credential_type` 标成必填，但 internal/dto/auth.go 的 LoginRequest
 * 没有 `binding:"required"`，服务端会自己按默认口径处理。以 Go 为准放开。
 */
export type LoginRequest = Omit<Schemas['LoginRequest'], 'credential_type'> & {
  credential_type?: Schemas['LoginRequest']['credential_type']
}
/** 登录响应里的 user 用收紧过的 UserBrief，auth store 依赖 id/role/status 一定存在。 */
export type LoginResponse = Omit<Schemas['LoginResponse'], 'user'> & { user: UserBrief }
export type LoginCodeRequest = Schemas['LoginCodeRequest']
export type LoginCodeResponse = Schemas['LoginCodeResponse']
/** 同上：internal/dto/auth.go 的 register_method 没有 required 约束。 */
export type RegisterRequest = Omit<Schemas['RegisterRequest'], 'register_method'> & {
  register_method?: Schemas['RegisterRequest']['register_method']
}
export type RegisterCaptchaResponse = Schemas['RegisterCaptchaResponse']

// ---------------------------------------------------------------------------
// 用户
// ---------------------------------------------------------------------------

export type UserBrief = WithRequired<Schemas['UserBrief'], 'id' | 'username' | 'role' | 'status' | 'quota'>
export type UserIdentityBrief = WithRequired<Schemas['UserIdentityBrief'], 'id'>
export type UserGroupInfo = WithRequired<Schemas['UserGroupInfo'], 'id' | 'name'>
export type UserModelInfo = Schemas['UserModelInfo']
export type UserModelListResult = Schemas['UserModelListResult']

export type ChangePasswordRequest = Schemas['ChangePasswordRequest']
export type UpdateSelfRequest = Schemas['UpdateSelfRequest']
export type CancelSelfRequest = Schemas['CancelSelfRequest']
export type CreateUserRequest = Schemas['CreateUserRequest']
export type UpdateUserRequest = Schemas['UpdateUserRequest']
export type UpdateQuotaRequest = Schemas['UpdateQuotaRequest']
export type CreateUserGroupRequest = Schemas['CreateUserGroupRequest']
export type UpdateUserGroupRequest = Schemas['UpdateUserGroupRequest']

// ---------------------------------------------------------------------------
// API Key（后端实体名是 Token）
// ---------------------------------------------------------------------------

export type TokenInfo = WithRequired<Schemas['Token'], 'id' | 'name' | 'status'>
export type CreateTokenRequest = Schemas['CreateTokenRequest']
/** 只有创建和轮换的响应里带 `key` 明文，且只此一次。 */
export type CreateTokenResponse = Schemas['CreateTokenResponse']
export type UpdateTokenRequest = Schemas['UpdateTokenRequest']
export type TokenScope = Schemas['TokenScope']
export type UpdateTokenScopeRequest = Schemas['UpdateTokenScopeRequest']
export type TokenUsage = Schemas['TokenUsage']
export type TokenLeakWindow = Schemas['TokenLeakWindow']
export type TokenEventWindow = Schemas['TokenEventWindow']
/** 风险视图没有自己的 id，它嵌套的是完整 Token。 */
export type TokenRisk = Schemas['TokenRisk']
export type TokenMetadata = Schemas['TokenMetadata']
export type ReportTokenLeakRequest = Schemas['ReportTokenLeakRequest']
export type ReportTokenLeakResponse = Schemas['ReportTokenLeakResponse']
export type BatchDisableTokensRequest = Schemas['BatchDisableTokensRequest']
export type BatchDisableTokensResponse = Schemas['BatchDisableTokensResponse']
export type BatchExpireTokensRequest = Schemas['BatchExpireTokensRequest']
export type BatchExpireTokensResponse = Schemas['BatchExpireTokensResponse']

// ---------------------------------------------------------------------------
// 通道
// ---------------------------------------------------------------------------

export type ChannelInfo = WithRequired<Schemas['ChannelInfo'], 'id' | 'name' | 'type' | 'status'>
export type CreateChannelRequest = Schemas['CreateChannelRequest']
/**
 * spec 把 type / name / models 标成必填，但 internal/dto/channel.go 的
 * UpdateChannelRequest 全部是指针字段 —— 它本来就是 patch 语义。以 Go 为准。
 */
export type UpdateChannelRequest = Partial<Schemas['UpdateChannelRequest']>
export type TestChannelResult = Schemas['TestChannelResult']
export type FetchChannelModelsResult = Schemas['FetchChannelModelsResult']
export type ChannelUpstreamPublic = Schemas['ChannelUpstreamPublic']
export type ChannelUpstreamRequest = Schemas['ChannelUpstreamRequest']

/** 通道健康状态 —— 后端已经返回，用于 docs/CONSOLE.md §5.4 的故障状态。 */
export type ChannelHealthStatus = NonNullable<Schemas['ChannelInfo']['health_status']>
export type ChannelHealthReason = NonNullable<Schemas['ChannelInfo']['health_reason']>

// ---------------------------------------------------------------------------
// 日志与看板
// ---------------------------------------------------------------------------

export type LogEntry = WithRequired<Schemas['Log'], 'id' | 'model' | 'status'>
export type DashboardStats = Schemas['DashboardStats']
export type DashboardDependencies = Schemas['DashboardDependencies']
export type BillingStats = Schemas['BillingStats']
export type Usage = Schemas['Usage']

/** 日志里 usage 的来源口径。 */
export type UsageSource = NonNullable<Schemas['Log']['usage_source']>

// ---------------------------------------------------------------------------
// 额度、充值码与支付
// ---------------------------------------------------------------------------

export type QuotaTransactionInfo = WithRequired<Schemas['QuotaTransactionInfo'], 'id'>
export type RedemCodeInfo = WithRequired<Schemas['RedemCodeInfo'], 'id'>
export type CreateRedemCodesRequest = Schemas['CreateRedemCodesRequest']
export type RedeemCodeRequest = Schemas['RedeemCodeRequest']
export type RedeemCodeResult = Schemas['RedeemCodeResult']
export type PaymentProductInfo = Schemas['PaymentProductInfo']
export type PaymentProductAdminInfo = WithRequired<Schemas['PaymentProductAdminInfo'], 'id'>
export type UpsertPaymentProductRequest = Schemas['UpsertPaymentProductRequest']
export type PaymentOrderInfo = WithRequired<Schemas['PaymentOrderInfo'], 'order_no'>
export type CreatePaymentOrderRequest = Schemas['CreatePaymentOrderRequest']
export type PaymentManualAdjustmentRequest = Schemas['PaymentManualAdjustmentRequest']
export type PaymentManualAdjustmentResult = Schemas['PaymentManualAdjustmentResult']

// ---------------------------------------------------------------------------
// 价格
// ---------------------------------------------------------------------------

export type ModelPriceAdminInfo = WithRequired<Schemas['ModelPriceAdminInfo'], 'id'>
export type UpsertModelPriceRequest = Schemas['UpsertModelPriceRequest']
export type ChannelModelPriceAdminInfo = WithRequired<Schemas['ChannelModelPriceAdminInfo'], 'id'>
export type UpsertChannelModelPriceRequest = Schemas['UpsertChannelModelPriceRequest']

// ---------------------------------------------------------------------------
// 审计与告警
// ---------------------------------------------------------------------------

export type AdminAuditLogInfo = WithRequired<Schemas['AdminAuditLogInfo'], 'id'>
export type AlertEventInfo = WithRequired<Schemas['AlertEventInfo'], 'id'>
export type AlertDeliveryOutboxInfo = WithRequired<Schemas['AlertDeliveryOutboxInfo'], 'id'>
export type AlertDeliveryReplayResult = Schemas['AlertDeliveryReplayResult']

// ---------------------------------------------------------------------------
// 设置与安全
// ---------------------------------------------------------------------------

/**
 * 敏感项的 value 是**脱敏后**的（internal/handler/setting_handler.go 的
 * isSensitiveSetting + common.RedactSecret，形如 `abcd...wxyz` 或 `***`）。
 * 绝不能把读回来的值原样 PUT 回去，那会用掩码覆盖真实密钥。
 */
export type SettingEntry = WithRequired<Schemas['Setting'], 'key' | 'value'>
export type BatchSetSettingsRequest = Schemas['BatchSetSettingsRequest']
export type RotateSecretsRequest = Schemas['RotateSecretsRequest']
export type RotateSecretsResult = Schemas['RotateSecretsResult']
export type ReadyResponse = Schemas['ReadyResponse']

// ---------------------------------------------------------------------------
// 枚举常量
//
// 全部对照 Go 源码手写，不用 spec —— docs/apifox/openapi.yaml 的 role 参数描述
// 写的是「1=user, 10=admin, 100=super admin」，与实际实现不符。
// ---------------------------------------------------------------------------

/** internal/common/constants.go: RoleUser=0, RoleAdmin=1, RoleSuper=2 */
export const UserRole = {
  User: 0,
  Admin: 1,
  SuperAdmin: 2
} as const

/** internal/common/constants.go */
export const UserStatus = {
  Disabled: 0,
  Enabled: 1
} as const

/** internal/common/constants.go */
export const TokenStatus = {
  Disabled: 0,
  Enabled: 1
} as const

/** internal/common/constants.go */
export const ChannelType = {
  OpenAI: 1,
  Azure: 2,
  Claude: 3,
  Gemini: 4,
  Qwen: 5,
  DeepSeek: 6,
  XAI: 7,
  RouterX: 8,
  OpenAICompat: 100
} as const

export const CHANNEL_TYPE_LABELS: Record<number, string> = {
  1: 'OpenAI',
  2: 'Azure',
  3: 'Claude',
  4: 'Gemini',
  5: 'Qwen',
  6: 'DeepSeek',
  7: 'xAI',
  8: 'RouterX',
  100: 'OpenAI 兼容'
}

/** internal/common/constants.go */
export const ChannelStatus = {
  Disabled: 0,
  Enabled: 1,
  ManualOff: 2
} as const

/** internal/common/constants.go */
export const LogStatus = {
  Unknown: 0,
  Success: 1,
  Failed: 2
} as const

export const CHANNEL_HEALTH_LABELS: Record<string, string> = {
  healthy: '健康',
  disabled: '已禁用',
  tripped: '已熔断',
  probing: '探测中'
}

export const CHANNEL_HEALTH_REASON_LABELS: Record<string, string> = {
  ok: '正常',
  manual_status: '人工禁用',
  error_count_threshold: '错误数超阈值',
  cooldown_elapsed: '冷却结束待探测'
}

export const USAGE_SOURCE_LABELS: Record<string, string> = {
  '': '未知',
  upstream: '上游返回',
  minimum: '最低计费',
  adapter: 'adapter 解析',
  tokenizer: '本地分词',
  estimate: '本地估算'
}

// ---------------------------------------------------------------------------
// 辅助
// ---------------------------------------------------------------------------

/** 与 internal/handler/setting_handler.go:165 的 isSensitiveSetting 对齐。 */
const SENSITIVE_SETTING_PARTS = [
  'secret', 'password', 'token', 'api_key', 'apikey',
  'private_key', 'webhook_secret', 'client_secret', 'payment'
]

export function isSensitiveSettingKey(key: string): boolean {
  const lower = key.toLowerCase()
  return SENSITIVE_SETTING_PARTS.some(part => lower.includes(part))
}
