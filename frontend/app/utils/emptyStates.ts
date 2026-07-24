/**
 * 空状态预设，对应 docs/CONSOLE.md §9 的表格。
 *
 * 契约要求每个空状态都必须给出「首要动作」，所以 action 不是可选的。
 * 集中放在这里是为了保证同一种空状态在不同页面上说法一致。
 */
export interface EmptyStateAction {
  label: string
  to?: string
  icon?: string
}

export interface EmptyStatePreset {
  icon: string
  title: string
  description: string
  action: EmptyStateAction
}

export const EMPTY_STATES = {
  uninitialized: {
    icon: 'i-lucide-rocket',
    title: '系统尚未初始化',
    description: '需要创建第一个超级管理员才能开始使用。',
    action: { label: '开始初始化', to: '/setup', icon: 'i-lucide-arrow-right' }
  },
  noChannel: {
    icon: 'i-lucide-network',
    title: '还没有上游通道',
    description: '至少需要一个启用的通道，模型调用才能找到可用上游。',
    action: { label: '添加首个通道', to: '/admin/channels', icon: 'i-lucide-plus' }
  },
  noToken: {
    icon: 'i-lucide-key',
    title: '还没有 API Key',
    description: '调用 /v1 接口需要一个 sk- 开头的用户 API Key。',
    action: { label: '创建 API Key', to: '/dashboard/tokens', icon: 'i-lucide-plus' }
  },
  noLog: {
    icon: 'i-lucide-scroll-text',
    title: '还没有产生模型调用',
    description: '发起第一次调用后，这里会显示用量、额度消耗和命中的通道。',
    action: { label: '查看调用示例', to: '/dashboard/tokens', icon: 'i-lucide-terminal' }
  },
  insufficientQuota: {
    icon: 'i-lucide-wallet',
    title: '账户额度不足',
    description: '当前余额不足以发起模型调用。',
    action: { label: '查看额度与充值', to: '/dashboard/billing', icon: 'i-lucide-arrow-right' }
  },
  noPayment: {
    icon: 'i-lucide-credit-card',
    title: '尚未配置支付',
    description: '支付是可选能力，也可以由管理员直接调整额度或发放充值码。',
    action: { label: '了解额度来源', to: '/dashboard/billing', icon: 'i-lucide-arrow-right' }
  },
  noUser: {
    icon: 'i-lucide-users',
    title: '还没有其他用户',
    description: '可以创建普通用户并为其分配额度和分组。',
    action: { label: '创建用户', to: '/admin/users', icon: 'i-lucide-plus' }
  },
  noResult: {
    icon: 'i-lucide-search-x',
    title: '没有匹配的记录',
    description: '当前筛选条件下没有数据。',
    action: { label: '清空筛选', icon: 'i-lucide-filter-x' }
  }
} as const satisfies Record<string, EmptyStatePreset>

export type EmptyStateKey = keyof typeof EMPTY_STATES
