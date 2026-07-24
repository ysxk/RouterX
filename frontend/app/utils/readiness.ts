import type { DashboardDependencies } from '~/types/api'

/**
 * 依赖状态判读。
 *
 * 取值来自 internal/router/router.go 的 dashboardReadinessSummary()：
 *   Database:  "up" | "unavailable"
 *   Migration: "ok" | <问题摘要>
 *   Redis:     "not_required"（SQLite 单机）| "up" | "unavailable"
 *   LogDB:     "main_database"（未配独立日志库）| "up" | "unavailable"
 *   Setting:   "ok" | "not_initialized" | <问题 key>
 *
 * 注意 "not_required" 和 "main_database" 是**健康**取值，不是问题 ——
 * 简单地按 `value !== 'ok'` 判失败会把一套正常的单机部署显示成全红。
 */
const HEALTHY_VALUES = new Set(['up', 'ok', 'not_required', 'main_database', ''])

export const DEPENDENCY_LABELS: Record<string, string> = {
  database: '主数据库',
  migration: '数据库迁移',
  redis: 'Redis',
  log_db: '日志数据库',
  setting: '关键配置'
}

/** 健康取值的中文说明，避免直接把 `not_required` 这种内部字符串甩给运维。 */
const VALUE_LABELS: Record<string, string> = {
  up: '正常',
  ok: '正常',
  not_required: '当前模式不需要',
  main_database: '与主库共用',
  unavailable: '不可用',
  not_initialized: '尚未初始化'
}

export interface DependencyStatus {
  key: string
  label: string
  /** 原始取值，排障时仍然要能看到。 */
  raw: string
  /** 展示文案。 */
  text: string
  ok: boolean
}

export function describeDependencies(
  deps: DashboardDependencies | undefined | null
): DependencyStatus[] {
  if (!deps) return []
  return Object.entries(deps).map(([key, value]) => {
    const raw = String(value ?? '')
    const ok = HEALTHY_VALUES.has(raw)
    return {
      key,
      label: DEPENDENCY_LABELS[key] ?? key,
      raw,
      text: VALUE_LABELS[raw] ?? raw,
      ok
    }
  })
}

export function failedDependencies(
  deps: DashboardDependencies | undefined | null
): DependencyStatus[] {
  return describeDependencies(deps).filter(d => !d.ok)
}
