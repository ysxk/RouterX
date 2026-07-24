export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuthStore()

  if (auth.initState === 'unknown' || auth.initState === 'unreachable') {
    await auth.checkInitStatus()
  }

  // 后端不可达时不跳转：页面自行渲染「无法连接到服务器」。
  // 把网络失败当成「未初始化」会在后端抖动时把已登录用户踢去 /setup。
  if (auth.initState === 'unreachable') {
    return
  }

  if (auth.initState === 'uninitialized' && to.path !== '/setup') {
    return navigateTo('/setup')
  }

  if (auth.initState === 'initialized' && to.path === '/setup') {
    return navigateTo('/login')
  }
})
