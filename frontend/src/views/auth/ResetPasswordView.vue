<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { confirmPasswordReset } from '@/api/auth'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Reset password')

const route = useRoute()
const router = useRouter()
const { pending, error, submit } = useSubmit()

const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const code = ref('')
const newPassword = ref('')

async function onSubmit(): Promise<void> {
  if (newPassword.value.length < 12 || newPassword.value.length > 128) return
  const result = await submit(() =>
    confirmPasswordReset(email.value.trim(), code.value.trim(), newPassword.value),
  )
  if (!result.ok) return
  toast.success('Password updated. Please sign in with your new password.')
  await router.push({ name: 'login', query: { email: email.value.trim() } })
}
</script>

<template>
  <div>
    <h1 class="text-xl font-semibold tracking-tight">Reset your password</h1>
    <p class="mt-1 text-sm text-muted">
      Enter the code from your email and choose a new password. Password reset is available for
      regular accounts only.
    </p>

    <form class="mt-5 space-y-4" @submit.prevent="onSubmit">
      <FormField label="Email" for-id="reset-email" required>
        <input
          id="reset-email"
          v-model="email"
          type="email"
          class="input"
          autocomplete="email"
          required
          :disabled="pending"
        />
      </FormField>

      <FormField label="Reset code" for-id="reset-code" required hint="6 digits.">
        <input
          id="reset-code"
          v-model="code"
          type="text"
          inputmode="numeric"
          pattern="[0-9]{6}"
          maxlength="6"
          class="input tracking-[0.35em]"
          autocomplete="one-time-code"
          required
          :disabled="pending"
        />
      </FormField>

      <FormField label="New password" for-id="reset-password" required hint="12–128 characters.">
        <input
          id="reset-password"
          v-model="newPassword"
          type="password"
          class="input"
          autocomplete="new-password"
          required
          :disabled="pending"
        />
      </FormField>

      <ErrorNotice v-if="error" :error="error" />

      <button
        type="submit"
        class="btn-primary w-full"
        :disabled="pending || newPassword.length < 12 || newPassword.length > 128"
      >
        {{ pending ? 'Updating…' : 'Update password' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-muted">
      Need a new code?
      <RouterLink :to="{ name: 'forgot-password' }" class="link">Request another</RouterLink>
    </p>
  </div>
</template>
