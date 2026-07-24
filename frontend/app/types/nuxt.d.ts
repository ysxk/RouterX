/**
 * 给 definePageMeta 补上项目自定义的字段。
 *
 * 没有这层增强时，layouts/dashboard.vue 只能写 `route.meta.title as string`，
 * 拼错字段名不会有任何类型报错。
 */
import type { NavSectionId, UserLevel } from '~/utils/navigation'

declare module '#app' {
  interface PageMeta {
    /** 页头和面包屑显示的标题。 */
    title?: string
    /** 所属导航分组，用于面包屑和侧边栏高亮。 */
    section?: NavSectionId
    /** 用户成熟度层级，L2/L3 默认收进「高级」区（docs/CONSOLE.md §1 渐进披露）。 */
    level?: UserLevel
  }
}

export {}
