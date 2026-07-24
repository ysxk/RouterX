import { defineStore } from 'pinia'
import type { UserBrief, InitStatus, ApiResponse } from '~/types/api'
import { rawRequest } from '~/utils/http'

/**
 * 系统初始化状态。
 *
 * 关键在于 `uninitialized` 和 `unreachable` 必须分开：前者是「空库，需要建超管」，
 * 后者是「后端没应答」。把两者混成一个 boolean 会导致后端一抖动，
 * 已登录用户就被 setup 守卫踢去 /setup。
 */
export type InitState = 'unknown' | 'initialized' | 'uninitialized' | 'unreachable'

interface AuthState {
  token: string | null
  user: UserBrief | null
  initState: InitState
  loading: boolean
}

/** 并发去重：多个守卫同时触发时只发一次请求。 */
let initStatusInFlight: Promise<InitState> | null = null

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    token: null,
    user: null,
    initState: 'unknown',
    loading: false
  }),

  getters: {
    isLoggedIn: (state) => !!state.token && !!state.user,
    isAdmin: (state) => {
      if (!state.user) return false
      return state.user.role >= 1
    },
    isSuperAdmin: (state) => {
      if (!state.user) return false
      return state.user.role >= 2
    },
    isSystemReady: (state) => state.initState === 'initialized',
    /** 后端不可达 —— 页面应显示「无法连接到服务器」而不是跳转初始化。 */
    isBackendUnreachable: (state) => state.initState === 'unreachable'
  },

  actions: {
    async checkInitStatus(force = false): Promise<InitState> {
      // 'unreachable' 不缓存 —— 后端恢复后下一次导航应该重新探测，
      // 否则一次抖动会把状态永久钉死到重新加载页面为止。
      if (!force && this.initState !== 'unknown' && this.initState !== 'unreachable') {
        return this.initState
      }
      if (initStatusInFlight) {
        return initStatusInFlight
      }

      initStatusInFlight = (async (): Promise<InitState> => {
        try {
          const res = await rawRequest<ApiResponse<InitStatus>>('/v0/setup/status')
          if (res.body?.success === false) {
            // GET /v0/setup/status 是唯一会返回 HTTP 200 + success:false 的查询接口
            // （internal/handler/setup_handler.go 的 common.Fail），说明后端查不出状态。
            this.initState = 'unreachable'
          } else {
            this.initState = res.body?.data?.initialized ? 'initialized' : 'uninitialized'
          }
        } catch {
          this.initState = 'unreachable'
        }
        return this.initState
      })()

      try {
        return await initStatusInFlight
      } finally {
        initStatusInFlight = null
      }
    },

    /**
     * 从 /v0/user/self 刷新当前用户。
     * localStorage 里的用户是登录那一刻的冻结快照，额度和状态都会过期。
     */
    async refreshSelf(): Promise<void> {
      if (!this.token) return
      try {
        const res = await rawRequest<ApiResponse<UserBrief>>('/v0/user/self', { token: this.token })
        if (res.status === 401) {
          this.logout()
          return
        }
        if (res.ok && res.body?.success !== false && res.body?.data) {
          this.setUser(res.body.data)
        }
      } catch {
        // 网络失败不应该注销一个本来有效的会话
      }
    },

    setUser(user: UserBrief) {
      this.user = user
      if (import.meta.client) {
        localStorage.setItem('routerx_user', JSON.stringify(user))
      }
    },

    login(jwt: string, user: UserBrief) {
      this.token = jwt
      this.user = user
      if (import.meta.client) {
        localStorage.setItem('routerx_token', jwt)
        localStorage.setItem('routerx_user', JSON.stringify(user))
      }
    },

    logout() {
      this.token = null
      this.user = null
      if (import.meta.client) {
        localStorage.removeItem('routerx_token')
        localStorage.removeItem('routerx_user')
      }
      navigateTo('/login')
    },

    restoreSession() {
      if (!import.meta.client) return
      const token = localStorage.getItem('routerx_token')
      const userStr = localStorage.getItem('routerx_user')
      if (token && userStr) {
        try {
          this.token = token
          this.user = JSON.parse(userStr)
        } catch {
          this.logout()
        }
      }
    }
  }
})
