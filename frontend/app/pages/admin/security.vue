<script setup lang="ts">
import type { ApiResponse, RotateSecretsResult } from '~/types/api'
import { useConfirm } from '~/composables/useConfirm'

definePageMeta({
  layout: 'dashboard',
  // POST /v0/admin/security/rotate-secrets 在后端挂在 RequireSuperAdmin 之后
  middleware: ['setup', 'auth', 'admin', 'superadmin'],
  title: '安全运维',
  section: 'system',
  level: 'L3'
})

/**
 * docs/CONSOLE.md §5.5 + RB-204。
 *
 * 密钥轮换：把用旧 ENCRYPTION_KEY 加密的通道密钥和 settings 密文
 * 重新用当前 ENCRYPTION_KEY 加密。这是不可逆操作，必须双重确认。
 */
const { apiPost } = useApi()
const { confirm } = useConfirm()
const toast = useToast()

const previousKey = ref('')
const rotating = ref(false)
const result = ref<RotateSecretsResult | null>(null)

async function rotate() {
  if (!previousKey.value.trim()) {
    toast.add({ title: '提示', description: '请填写旧的 ENCRYPTION_KEY', color: 'warning' })
    return
  }

  const ok = await confirm({
    title: '确认轮换加密密钥？',
    description: '将用当前 ENCRYPTION_KEY 重新加密所有 enc:v1: 密文。',
    consequences: [
      '操作过程中如果中断，可能出现部分通道密钥无法解密',
      '开始前请确认已备份数据库',
      '集群部署必须所有实例都已换成同一个新密钥',
      '此操作会写入管理审计'
    ],
    confirmLabel: '开始轮换',
    color: 'error',
    requireText: 'ROTATE'
  })
  if (!ok) return

  rotating.value = true
  result.value = null
  try {
    const res = await apiPost<ApiResponse<RotateSecretsResult>>(
      '/v0/admin/security/rotate-secrets',
      { previous_encryption_key: previousKey.value }
    )
    result.value = res.data ?? null
    previousKey.value = ''
    toast.add({ title: '轮换完成', description: '结果见下方统计', color: 'success' })
  } catch {
    // useApi 已 toast
  } finally {
    rotating.value = false
  }
}

const resultItems = computed(() => {
  const r = result.value
  if (!r) return []
  return [
    { label: '扫描通道数', value: r.scanned_channels ?? 0 },
    { label: '已轮换通道数', value: r.rotated_channels ?? 0 },
    { label: '扫描配置项', value: r.scanned_settings ?? 0 },
    { label: '已轮换配置项', value: r.rotated_settings ?? 0 },
    { label: '已轮换密文总数', value: r.rotated_secrets ?? 0 },
    { label: '跳过的密文', value: r.skipped_secrets ?? 0 }
  ]
})

/** 有跳过的密文说明旧密钥解不开它们 —— 这是需要人工处理的信号。 */
const hasSkipped = computed(() => (result.value?.skipped_secrets ?? 0) > 0)
</script>

<template>
  <div class="max-w-2xl">
    <RxPageHeader description="高风险运维操作。所有动作都会写入管理审计。" />

    <UCard>
      <template #header>
        <h2 class="font-semibold">轮换加密密钥</h2>
      </template>

      <div class="space-y-4">
        <RxStateBanner
          state="degraded"
          title="操作前请先确认"
          description="ENCRYPTION_KEY 用于加密通道 API Key、OAuth client secret 和支付 provider 密钥。轮换前必须已经把环境变量换成新密钥并重启实例，这里填的是**旧**密钥。"
          runbook="RB-204"
        />

        <UFormField label="旧的 ENCRYPTION_KEY" required>
          <UInput
            v-model="previousKey"
            type="password"
            placeholder="轮换前使用的密钥"
            autocomplete="off"
          />
          <template #help>
            用它解开现有 enc:v1: 密文，再用当前生效的密钥重新加密。
          </template>
        </UFormField>

        <UButton color="error" :loading="rotating" icon="i-lucide-key-round" @click="rotate">
          开始轮换
        </UButton>
      </div>
    </UCard>

    <UCard v-if="result" class="mt-6">
      <template #header>
        <h2 class="font-semibold">轮换结果</h2>
      </template>

      <RxKeyValueList :items="resultItems" />

      <RxStateBanner
        v-if="hasSkipped"
        class="mt-4"
        state="degraded"
        title="有密文未能轮换"
        :description="`${result.skipped_secrets} 条密文用提供的旧密钥解不开，可能是更早的密钥加密的。这些通道需要重新配置密钥。`"
        runbook="RB-204"
        :actions="[{ label: '检查通道', to: '/admin/channels', icon: 'i-lucide-arrow-right' }]"
      />
      <RxStateBanner
        v-else
        class="mt-4"
        state="ready"
        title="所有密文已用新密钥重新加密"
        description="可以通过通道测试验证上游连通性。"
        :actions="[{ label: '测试通道', to: '/admin/channels', icon: 'i-lucide-arrow-right' }]"
      />
    </UCard>
  </div>
</template>
