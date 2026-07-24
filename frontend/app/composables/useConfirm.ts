/**
 * 替换原生 confirm()。
 *
 * 原来 5 个页面用 `if (!confirm('确定删除？')) return` —— 原生弹窗没法说明后果、
 * 没法要求二次输入、在暗色主题里也格格不入。危险操作（删日志、轮换密钥）需要
 * 更强的确认形式。
 */
export interface ConfirmOptions {
  title: string
  description?: string
  /** 逐条列出这次操作的后果。 */
  consequences?: string[]
  confirmLabel?: string
  cancelLabel?: string
  color?: 'error' | 'warning' | 'primary'
  /** 要求用户手动输入这段文字才能确认，用于不可逆操作。 */
  requireText?: string
  icon?: string
}

interface ConfirmState extends ConfirmOptions {
  open: boolean
  resolve?: (value: boolean) => void
}

const DEFAULT_STATE: ConfirmState = { open: false, title: '' }

export function useConfirmState() {
  return useState<ConfirmState>('rx-confirm', () => ({ ...DEFAULT_STATE }))
}

export function useConfirm() {
  const state = useConfirmState()

  function confirm(options: ConfirmOptions): Promise<boolean> {
    // 上一个还没关就先拒掉，避免 resolve 悬空。
    state.value.resolve?.(false)
    return new Promise<boolean>((resolve) => {
      state.value = {
        ...options,
        confirmLabel: options.confirmLabel ?? '确定',
        cancelLabel: options.cancelLabel ?? '取消',
        color: options.color ?? 'error',
        open: true,
        resolve
      }
    })
  }

  return { confirm }
}
