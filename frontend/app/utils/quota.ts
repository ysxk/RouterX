/**
 * 额度单位换算。
 *
 * 后端所有额度字段都是 int64 基础单位，1 个展示单位 = 100_000_000 基础单位。
 * 对应 internal/common/constants.go 的 QuotaPerUnit / QuotaUnlimited。
 */
export const QUOTA_PER_UNIT = 100_000_000

/** internal/common/constants.go: QuotaUnlimited = -1 */
export const UNLIMITED_QUOTA = -1

export const UNLIMITED_LABEL = '无限'

export function isUnlimitedQuota(value: number | null | undefined): boolean {
  return value === UNLIMITED_QUOTA
}

/**
 * 基础单位 → 展示字符串。
 *
 * -1 是「无限」哨兵，必须渲染成文字；直接做除法会得到 `-0.00`，
 * 看起来像「欠费」。
 */
export function formatQuota(
  value: number | null | undefined,
  digits = 2,
  placeholder = '--'
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return placeholder
  if (isUnlimitedQuota(value)) return UNLIMITED_LABEL
  return (value / QUOTA_PER_UNIT).toFixed(digits)
}

/** 单次调用消耗通常很小，用 4 位小数。 */
export function formatQuotaFine(value: number | null | undefined, placeholder = '--'): string {
  return formatQuota(value, 4, placeholder)
}

/** 展示单位 → 基础单位（表单输入用）。 */
export function parseQuotaInput(input: string | number | null | undefined): number {
  if (input === null || input === undefined || input === '') return 0
  const num = typeof input === 'number' ? input : Number(input)
  if (Number.isNaN(num)) return 0
  return Math.round(num * QUOTA_PER_UNIT)
}

/** 基础单位 → 展示单位数值（供输入框回填，不做格式化）。 */
export function toQuotaInput(value: number | null | undefined): number {
  if (value === null || value === undefined || isUnlimitedQuota(value)) return 0
  return value / QUOTA_PER_UNIT
}

/** token 数这类大整数加千分位。 */
export function formatCount(value: number | null | undefined, placeholder = '--'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return placeholder
  return value.toLocaleString('zh-CN')
}
