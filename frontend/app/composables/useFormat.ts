/**
 * 展示层格式化。额度相关的在 ~/utils/quota.ts。
 */
const DATE_TIME = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hour12: false
})

const DATE_ONLY = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit'
})

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(
  value: string | number | Date | null | undefined,
  placeholder = '--'
): string {
  const date = toDate(value)
  return date ? DATE_TIME.format(date) : placeholder
}

export function formatDate(
  value: string | number | Date | null | undefined,
  placeholder = '--'
): string {
  const date = toDate(value)
  return date ? DATE_ONLY.format(date) : placeholder
}

/** 「3 分钟前」「2 天前」。未来时间显示「x 后」。 */
export function formatRelativeTime(
  value: string | number | Date | null | undefined,
  placeholder = '--'
): string {
  const date = toDate(value)
  if (!date) return placeholder

  const diffMs = Date.now() - date.getTime()
  const future = diffMs < 0
  const abs = Math.abs(diffMs)

  const units: Array<[number, string]> = [
    [1000, '秒'],
    [60 * 1000, '分钟'],
    [60 * 60 * 1000, '小时'],
    [24 * 60 * 60 * 1000, '天']
  ]

  if (abs < 1000) return '刚刚'

  let label = ''
  for (let i = units.length - 1; i >= 0; i--) {
    const unit = units[i]
    if (!unit) continue
    const [ms, name] = unit
    if (abs >= ms) {
      label = `${Math.floor(abs / ms)} ${name}`
      break
    }
  }
  if (!label) return '刚刚'
  if (abs >= 30 * 24 * 60 * 60 * 1000) return formatDate(date)
  return future ? `${label}后` : `${label}前`
}

/** 毫秒 → 人类可读耗时。 */
export function formatDuration(ms: number | null | undefined, placeholder = '--'): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return placeholder
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)} s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes} 分 ${seconds} 秒`
}

/** 大数字缩写：12.3k / 4.5M。 */
export function formatCompact(value: number | null | undefined, placeholder = '--'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return placeholder
  if (Math.abs(value) < 1000) return String(value)
  if (Math.abs(value) < 1_000_000) return `${(value / 1000).toFixed(1)}k`
  return `${(value / 1_000_000).toFixed(1)}M`
}

export function formatPercent(
  value: number | null | undefined,
  digits = 1,
  placeholder = '--'
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return placeholder
  return `${(value * 100).toFixed(digits)}%`
}

/** 把 Date 转成后端筛选参数用的 RFC3339 字符串。 */
export function toRFC3339(value: Date | null | undefined): string | undefined {
  if (!value) return undefined
  return value.toISOString()
}

export function useFormat() {
  return {
    formatDateTime,
    formatDate,
    formatRelativeTime,
    formatDuration,
    formatCompact,
    formatPercent,
    toRFC3339
  }
}
