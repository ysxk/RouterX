/**
 * 超级管理员守卫（role >= 2）。
 *
 * 后端把 /v0/admin/setting、/v0/admin/audit、/v0/admin/security/rotate-secrets
 * 和管理员账号写操作都放在 middleware.RequireSuperAdmin() 之后
 * （见 internal/router/admin_router.go）。页面只挂 admin 守卫的话，
 * role=1 的管理员能进页面，然后在加载时吃一个 403。
 */
export default defineNuxtRouteMiddleware(() => {
  const auth = useAuthStore()

  if (!auth.isSuperAdmin) {
    return navigateTo(auth.isAdmin ? '/admin' : '/dashboard')
  }
})
