/**
 * 故障处理 Runbook 索引，转录自 docs/RUNBOOKS.md。
 *
 * 为什么把检查步骤内联进来而不是只放一个链接：docs/ 不随 SPA 发布，
 * 自部署运维打开控制台时点不到那份 Markdown。链接仍然保留，但步骤要能就地看到。
 */
export type RunbookId =
  | 'RB-001' | 'RB-002' | 'RB-003' | 'RB-004' | 'RB-005' | 'RB-006' | 'RB-007'
  | 'RB-101' | 'RB-102' | 'RB-102A' | 'RB-103' | 'RB-104' | 'RB-105'
  | 'RB-201' | 'RB-202' | 'RB-203' | 'RB-204' | 'RB-205'

export type RunbookAudience = 'user' | 'admin' | 'ops'

export interface Runbook {
  id: RunbookId
  title: string
  audience: RunbookAudience
  /** docs/RUNBOOKS.md 的「检查顺序」。 */
  steps: string[]
}

export const RUNBOOKS: Record<RunbookId, Runbook> = {
  'RB-001': {
    id: 'RB-001',
    title: '/ready 不就绪',
    audience: 'ops',
    steps: [
      '看返回字段：是 database、jwt、迁移、Redis、ENCRYPTION_KEY 还是 settings。',
      '如果是数据库：确认 SQL_DSN 指向正确环境，迁移没有 dirty 状态。',
      '如果是 JWT：生产和多实例必须固定 JWT_SECRET 或可用的数据库 jwt.secret。',
      '如果是密钥：生产必须固定 ENCRYPTION_KEY 或 KMS，且能解密已有 enc:v1: 密文。',
      '如果是 settings：检查 settings 注册表默认值、类型和 Redis 缓存刷新。'
    ]
  },
  'RB-002': {
    id: 'RB-002',
    title: '初始化失败',
    audience: 'admin',
    steps: [
      '调用 GET /v0/setup/status 看 initialized。',
      '未初始化时检查用户名、密码、邮箱格式和数据库写入错误。',
      '已初始化时不要再次创建超级管理员；走登录、找回或管理员账号恢复流程。',
      '检查初始化是否写入默认 settings，尤其是 jwt.secret、限流、Relay 和日志默认值。'
    ]
  },
  'RB-003': {
    id: 'RB-003',
    title: '模型调用返回 invalid_api_key',
    audience: 'user',
    steps: [
      '确认请求头是 Authorization: Bearer sk-...。',
      '确认使用的是用户 API Key，不是管理员登录 JWT，也不是上游厂商 API Key。',
      '确认 API Key 没被禁用、删除、过期或复制时缺字符。',
      'API Key 明文只在创建时展示；忘记后只能新建或轮换。'
    ]
  },
  'RB-004': {
    id: 'RB-004',
    title: '模型调用返回 insufficient_quota',
    audience: 'user',
    steps: [
      '看 API Key 是有限额度还是无限额度。',
      '有限额度 API Key：同时检查用户总额度和 Key 剩余预算是否足够。',
      '无限额度 API Key：检查用户总额度是否足够。',
      '检查用户是否被禁用，或管理员是否调整过额度。',
      '看模型调用日志是否存在；预检失败不应调用上游，也不应产生模型消费扣费。'
    ]
  },
  'RB-005': {
    id: 'RB-005',
    title: '流式不被支持',
    audience: 'user',
    steps: [
      '确认客户端 SDK 或业务代码是否默认打开 streaming。',
      '如果需要 OpenAI Chat 流式，确认路由命中 OpenAI、OpenAI-compatible、xAI、Qwen、DeepSeek 或 RouterX-compatible 通道。',
      '如果当前只能使用 Anthropic/Gemini 原生流式，临时改为非流式请求。',
      '如果 code 是 unsupported_api_type，检查 docs/PROTOCOLS.md 中该 provider 与 APIType 的能力等级。'
    ]
  },
  'RB-006': {
    id: 'RB-006',
    title: '返回 no_available_channel',
    audience: 'admin',
    steps: [
      '检查是否存在启用的通道。',
      '检查通道 models 是否包含请求模型，或模型重写规则是否正确。',
      '检查该入口协议、APIType 和 provider 组合是否达到可用等级（docs/PROTOCOLS.md）。',
      '检查通道 error_count 是否超过熔断阈值。',
      '检查用户分组、模型分组、channel_group 和 API Key scope 是否把候选通道过滤掉。',
      '检查优先级和权重是否导致只有不可用通道被选中。'
    ]
  },
  'RB-007': {
    id: 'RB-007',
    title: '返回 upstream_secret_error',
    audience: 'admin',
    steps: [
      '检查通道是否配置了 api_key、api_keys 或 upstreams[].api_key。',
      '检查生产 ENCRYPTION_KEY 或 KMS 是否可用。',
      '检查是否把加密密文迁移到了无法解密的新实例。',
      '检查密钥轮换是否只更新了一部分实例或一部分通道。'
    ]
  },
  'RB-101': {
    id: 'RB-101',
    title: '下游返回 401 或 403',
    audience: 'admin',
    steps: [
      '确认 channel_id、provider、base URL 和模型。',
      '检查下游 API Key 是否有效、是否具备模型权限。',
      '检查 base URL 是否使用了正确协议、路径和地区。',
      '检查模型重写后传给上游的模型名。',
      '检查是否把 OpenAI-compatible Key 配到了非兼容 provider。'
    ]
  },
  'RB-102': {
    id: 'RB-102',
    title: '下游返回 429',
    audience: 'admin',
    steps: [
      '区分 RouterX 本地 rate_limit_exceeded 和上游 upstream_429。',
      '检查上游账号余额、RPM/TPM 限制和地区限制。',
      '检查是否需要临时降低该通道权重或禁用通道。',
      '检查非流式请求是否可以安全切换其他候选通道。'
    ]
  },
  'RB-102A': {
    id: 'RB-102A',
    title: '本地返回 rate_limit_unavailable',
    audience: 'ops',
    steps: [
      '检查当前是否为外部数据库或集群模式；SQLite 单镜像通常可降级运行。',
      '检查 /ready 是否因 Redis 返回 not ready。',
      '检查 routerx_redis_errors_total 指标的 rate_limit_* 维度。',
      '恢复 Redis 连接后重试同一请求。'
    ]
  },
  'RB-103': {
    id: 'RB-103',
    title: '下游 5xx 或超时',
    audience: 'admin',
    steps: [
      '检查下游状态页、网络连通性、DNS 和代理配置。',
      '检查 relay.timeout 是否过短。',
      '检查是否只有单个通道异常，还是所有 provider 异常。',
      '检查 relay.retry_count 是否仍为 0；大于 0 时非流式会按候选通道有限重试。',
      '检查 relay.retry_on_status 是否包含该上游状态码；默认只有 429/500/502/503/504。',
      '400/401/403 默认不重试；流式写出后不能跨通道切换。'
    ]
  },
  'RB-104': {
    id: 'RB-104',
    title: '账单和日志不一致',
    audience: 'admin',
    steps: [
      '用 request_id 或时间窗口找到模型调用日志。',
      '检查 usage 来源：上游返回、估算、最小扣费还是人工修正。',
      '检查扣费口径：有限 API Key 同时扣用户额度和 Key 预算，无限 API Key 只扣用户额度。',
      '检查扣费和日志是否在同一事务内完成。',
      '检查是否有并发请求导致余额预检和实际扣费之间出现竞争。',
      '检查管理员人工调整额度是否有审计记录。'
    ]
  },
  'RB-105': {
    id: 'RB-105',
    title: 'API Key / channel-group scope 未按预期生效',
    audience: 'admin',
    steps: [
      '确认 routerx 是保留扩展参数，不会透传到不认识该字段的上游。',
      '检查管理员策略是否禁止用户指定通道或分组。',
      '检查用户分组、模型分组、通道分组是否允许该通道。',
      '检查模型名重写前后的匹配规则。',
      '检查通道优先级、权重和熔断状态。'
    ]
  },
  'RB-201': {
    id: 'RB-201',
    title: 'Redis 不可用或缺失',
    audience: 'ops',
    steps: [
      '判断当前模式：SQLite 单镜像、外部数据库、集群。',
      '检查 Redis 连接字符串、认证、网络、容量和慢查询。',
      '确认 settings 读取是否能退回 DB。',
      '确认限流是 fail-open 还是 fail-closed，特别是登录、注册、验证码和 /v1。'
    ]
  },
  'RB-202': {
    id: 'RB-202',
    title: '数据库迁移失败',
    audience: 'ops',
    steps: [
      '停止滚动发布，避免多个实例继续争抢迁移。',
      '查看迁移版本、dirty 状态和失败 SQL。',
      '确认是否有备份或 staging 验证记录。',
      '判断是 SQL 方言差异、权限不足、数据冲突还是迁移顺序错误。'
    ]
  },
  'RB-203': {
    id: 'RB-203',
    title: 'API Key 泄露',
    audience: 'admin',
    steps: [
      '立即禁用或删除泄露 Token。',
      '查询最近使用时间、IP、模型、用量和错误峰值。',
      '判断是否只影响一个用户 Token，还是管理端或日志系统泄露。',
      '通知用户创建新 Key，并检查业务侧配置。'
    ]
  },
  'RB-204': {
    id: 'RB-204',
    title: 'ENCRYPTION_KEY 丢失或错误',
    audience: 'ops',
    steps: [
      '确认所有实例是否使用同一个 ENCRYPTION_KEY 或 KMS。',
      '检查密钥是否被轮换但没有完成重加密。',
      '判断是否还能从密钥管理系统或备份恢复。',
      '统计受影响的 enc:v1: 密文数量。'
    ]
  },
  'RB-205': {
    id: 'RB-205',
    title: '支付回调失败或重复',
    audience: 'ops',
    steps: [
      '查看 payment order、payment event 和 webhook event id。',
      '校验 provider 签名，不信任客户端提交的金额、额度和商品信息。',
      '检查订单金额、币种、商品、状态和用户归属。',
      '检查是否已经入账，重复回调必须幂等。',
      '检查支付密钥配置。'
    ]
  }
}

export function getRunbook(id: RunbookId | undefined | null): Runbook | undefined {
  if (!id) return undefined
  return RUNBOOKS[id]
}

/** 文档仓库地址，可在 app.config.ts 覆盖。 */
export const DEFAULT_DOCS_BASE_URL = 'https://github.com/jellyfish-p/RouterX/blob/main/docs'

export function runbookDocUrl(id: RunbookId, docsBaseUrl = DEFAULT_DOCS_BASE_URL): string {
  return `${docsBaseUrl}/RUNBOOKS.md#${id.toLowerCase()}`
}
