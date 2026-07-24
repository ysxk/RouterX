/**
 * 侧边栏导航注册表。
 *
 * 原来的 layouts/dashboard.vue 返回两个互斥的扁平数组、按 isAdmin 整体切换，
 * 有两个后果：装不下 30 多个路由，而且管理员根本进不去 /dashboard/* ——
 * 他们自己也有额度、Token 和日志。这里把「我的」分组对所有人渲染。
 *
 * 分组顺序体现 docs/CONSOLE.md §1 的渐进披露：L0/L1 默认展开，L2/L3 收起。
 */
export type UserLevel = 'L0' | 'L1' | 'L2' | 'L3'

export type NavSectionId = 'start' | 'mine' | 'manage' | 'diagnose' | 'operate' | 'system'

/** 可见性要求。superadmin 项对非超管**不渲染**而不是置灰（§1 forbidden：不泄露敏感资源）。 */
export type NavRequirement = 'user' | 'admin' | 'superadmin'

export interface NavItem {
  label: string
  icon: string
  to: string
  level: UserLevel
  require?: NavRequirement
}

export interface NavSection {
  id: NavSectionId
  label: string
  icon: string
  /** 分组本身的可见性；单项还可以再收紧。 */
  require?: NavRequirement
  /** L2/L3 分组默认收起。 */
  defaultOpen: boolean
  items: NavItem[]
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'start',
    label: '开始',
    icon: 'i-lucide-rocket',
    defaultOpen: true,
    items: [
      { label: '快速开始', icon: 'i-lucide-compass', to: '/dashboard/quickstart', level: 'L0' },
      { label: '概览', icon: 'i-lucide-layout-dashboard', to: '/dashboard', level: 'L0' }
    ]
  },
  {
    id: 'mine',
    label: '我的',
    icon: 'i-lucide-user',
    defaultOpen: true,
    items: [
      { label: 'API 令牌', icon: 'i-lucide-key', to: '/dashboard/tokens', level: 'L0' },
      { label: '调用日志', icon: 'i-lucide-scroll-text', to: '/dashboard/logs', level: 'L0' },
      { label: '可用模型', icon: 'i-lucide-boxes', to: '/dashboard/models', level: 'L1' },
      { label: '账单用量', icon: 'i-lucide-credit-card', to: '/dashboard/billing', level: 'L0' },
      { label: '额度与充值码', icon: 'i-lucide-ticket', to: '/dashboard/quota', level: 'L1' },
      { label: '充值下单', icon: 'i-lucide-shopping-cart', to: '/dashboard/payment', level: 'L3' },
      { label: '个人资料', icon: 'i-lucide-id-card', to: '/dashboard/profile', level: 'L0' }
    ]
  },
  {
    id: 'manage',
    label: '管理',
    icon: 'i-lucide-shield',
    require: 'admin',
    defaultOpen: true,
    items: [
      { label: '管理看板', icon: 'i-lucide-gauge', to: '/admin', level: 'L1' },
      { label: '用户管理', icon: 'i-lucide-users', to: '/admin/users', level: 'L1' },
      { label: '用户分组', icon: 'i-lucide-users-round', to: '/admin/groups', level: 'L1' },
      { label: '通道管理', icon: 'i-lucide-network', to: '/admin/channels', level: 'L1' },
      { label: '全局日志', icon: 'i-lucide-list', to: '/admin/logs', level: 'L1' }
    ]
  },
  {
    id: 'diagnose',
    label: '进阶诊断',
    icon: 'i-lucide-stethoscope',
    require: 'admin',
    defaultOpen: false,
    items: [
      { label: '调用诊断', icon: 'i-lucide-search-code', to: '/admin/diagnostics', level: 'L2' },
      { label: 'API Key 总览', icon: 'i-lucide-key-round', to: '/admin/tokens', level: 'L2' },
      { label: '告警', icon: 'i-lucide-bell-ring', to: '/admin/alerts', level: 'L2' }
    ]
  },
  {
    id: 'operate',
    label: '计费与运营',
    icon: 'i-lucide-coins',
    require: 'admin',
    defaultOpen: false,
    items: [
      { label: '模型价格', icon: 'i-lucide-tag', to: '/admin/pricing', level: 'L3' },
      { label: '充值码', icon: 'i-lucide-ticket-percent', to: '/admin/redeem', level: 'L3' },
      { label: '额度流水', icon: 'i-lucide-receipt', to: '/admin/quota-transactions', level: 'L3' },
      { label: '支付商品', icon: 'i-lucide-package', to: '/admin/payment-products', level: 'L3' }
    ]
  },
  {
    id: 'system',
    label: '系统',
    icon: 'i-lucide-settings',
    require: 'admin',
    defaultOpen: false,
    items: [
      { label: '管理员账号', icon: 'i-lucide-user-cog', to: '/admin/admins', level: 'L1' },
      { label: '系统设置', icon: 'i-lucide-sliders-horizontal', to: '/admin/settings', level: 'L1', require: 'superadmin' },
      { label: '管理审计', icon: 'i-lucide-file-clock', to: '/admin/audit', level: 'L2', require: 'superadmin' },
      { label: '安全运维', icon: 'i-lucide-shield-check', to: '/admin/security', level: 'L3', require: 'superadmin' }
    ]
  }
]

export interface NavVisibility {
  isAdmin: boolean
  isSuperAdmin: boolean
  /** 关闭时隐藏 L2/L3 项。 */
  showAdvanced: boolean
  /** 路由是否已注册 —— 未落地的页面不进导航，避免点出 404。 */
  routeExists: (path: string) => boolean
}

function meetsRequirement(require: NavRequirement | undefined, v: NavVisibility): boolean {
  if (require === 'superadmin') return v.isSuperAdmin
  if (require === 'admin') return v.isAdmin
  return true
}

function isAdvanced(level: UserLevel): boolean {
  return level === 'L2' || level === 'L3'
}

/** 按当前身份和「显示高级功能」开关过滤出可见分组。 */
export function visibleSections(v: NavVisibility): NavSection[] {
  return NAV_SECTIONS
    .filter(section => meetsRequirement(section.require, v))
    .map(section => ({
      ...section,
      items: section.items.filter(item =>
        meetsRequirement(item.require, v)
        && v.routeExists(item.to)
        && (v.showAdvanced || !isAdvanced(item.level))
      )
    }))
    .filter(section => section.items.length > 0)
}

/** 根据当前路径找到所属分组和条目，用于面包屑和高亮。 */
export function findNavItem(path: string): { section: NavSection, item: NavItem } | undefined {
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (item.to === path) return { section, item }
    }
  }
  // 详情页（如 /dashboard/tokens/3）归到最长的前缀匹配上。
  let best: { section: NavSection, item: NavItem } | undefined
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (path.startsWith(`${item.to}/`)) {
        if (!best || item.to.length > best.item.to.length) best = { section, item }
      }
    }
  }
  return best
}
