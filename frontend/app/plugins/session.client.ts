/**
 * 启动时恢复会话。
 *
 * 放在插件里而不是 auth 守卫里，是为了让「恢复会话」只发生一次，
 * 而不是每次路由变化都做一遍。
 */
export default defineNuxtPlugin(() => {
  const auth = useAuthStore()
  auth.restoreSession()

  // 不 await：localStorage 里的用户是登录那一刻的快照，额度会过期，
  // 但为此阻塞首屏不值得。需要准确额度的页面自己会再调一次 refreshSelf。
  if (auth.token) {
    void auth.refreshSelf()
  }
})
