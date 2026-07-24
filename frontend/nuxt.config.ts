export default defineNuxtConfig({
  ssr: false,

  app: {
    baseURL: '/',
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      link: [{ rel: 'icon', href: '/favicon.ico' }]
    }
  },

  // @nuxt/eslint 必须注册为模块，否则 .nuxt/eslint.config.mjs 不会生成，
  // 而根目录的 eslint.config.mjs 正是从那里 import —— 缺了它 `bun run lint` 直接崩。
  modules: ['@nuxt/ui', '@pinia/nuxt', '@nuxt/eslint'],

  css: ['~/assets/css/main.css'],

  nitro: {
    preset: 'static'
  },

  devtools: { enabled: true },

  devServer: {
    port: 5173
  },

  vite: {
    server: {
      proxy: {
        '/v0': {
          target: 'http://localhost:3000',
          changeOrigin: true
        },
        '/v1': {
          target: 'http://localhost:3000',
          changeOrigin: true
        },
        '/health': {
          target: 'http://localhost:3000',
          changeOrigin: true
        }
      }
    }
  },
  compatibilityDate: '2025-12-01'
})
