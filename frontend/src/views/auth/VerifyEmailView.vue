<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useIntervalFn } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { confirmEmailVerification, requestEmailVerification } from '@/api/auth'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Verify email')

const route = useRoute()
const router = useRouter()
const confirmForm = useSubmit()
const resendForm = useSubmit()

const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const code = ref('')
const cooldown = ref(0)

const sentBanner = computed(() => route.query.sent === '1')

const { pause, resume } = useIntervalFn(
  () => {
    if (cooldown.value > 0) {
      cooldown.value -= 1
      if (cooldown.value === 0) pause()
    }
  },
  1000,
  { immediate: false },
)

function startCooldown(seconds: number): void {
  cooldown.value = Math.max(1, Math.round(seconds))
  resume()
}

onMounted(() => {
  if (typeof route.query.email === 'string' && route.query.email) {
    // Keep the address visible but do not resend automatically.
    email.value = route.query.email
  }
})

async function onConfirm(): Promise<void> {
  const result = await confirmForm.submit(() =>
    confirmEmailVerification(email.value.trim(), code.value.trim()),
  )
  if (!result.ok) return
  toast.success('Email verified. You can sign in now.')
  await router.push({ name: 'login', query: { email: email.value.trim() } })
}

async function onResend(): Promise<void> {
  const result = await resendForm.submit(() => requestEmailVerification(email.value.trim()))
  if (result.ok) {
    toast.success('If the account exists and is unverified, a new code was sent.')
    startCooldown(60)
    return
  }
  if (result.error.status === 429) {
    startCooldown(result.error.retryAfter ?? 60)
  }
}
</script>

<template>
  <div>
    <h1 class="text-xl font-semibold tracking-tight">Verify your email</h1>
    <p class="mt-1 text-sm text-muted">
      Enter the 6-digit code sent to your email. Codes expire after a short time.
    </p>

    <p
      v-if="sentBanner"
      class="mt-4 rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-sm text-success"
      role="status"
    >
      If that email needs verification, a code is on its way.
    </p>

    <form class="mt-5 space-y-4" @submit.prevent="onConfirm">
      <FormField label="Email" for-id="verify-email" required>
        <input
          id="verify-email"
          v-model="email"
          type="email"
          class="input"
          autocomplete="email"
          required
          :disabled="confirmForm.pending.value"
        />
      </FormField>

      <FormField label="Verification code" for-id="verify-code" required hint="6 digits.">
        <input
          id="verify-code"
          v-model="code"
          type="text"
          inputmode="numeric"
          pattern="[0-9]{6}"
          maxlength="6"
          class="input tracking-[0.35em]"
          autocomplete="one-time-code"
          required
          :disabled="confirmForm.pending.value"
        />
      </FormField>

      <ErrorNotice v-if="confirmForm.error.value" :error="confirmForm.error.value" />

      <button
        type="submit"
        class="btn-primary w-full"
        :disabled="confirmForm.pending.value || code.trim().length !== 6"
      >
        {{ confirmForm.pending.value ? 'Verifying…' : 'Verify email' }}
      </button>
    </form>

    <div class="mt-4 flex items-center justify-between gap-3">
      <button
        type="button"
        class="btn-secondary"
        :disabled="resendForm.pending.value || cooldown > 0 || !email"
        @click="onResend"
      >
        <span v-if="cooldown > 0">Resend in {{ cooldown }}s</span>
        <span v-else>{{ resendForm.pending.value ? 'Sending…' : 'Resend code' }}</span>
      </button>
      <RouterLink :to="{ name: 'login' }" class="text-sm text-muted hover:text-ink">
        Back to sign in
      </RouterLink>
    </div>

    <ErrorNotice v-if="resendForm.error.value" :error="resendForm.error.value" class="mt-3" />
  </div>
</template>
