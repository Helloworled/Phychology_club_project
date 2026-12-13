<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import { requestPasswordReset } from '@/api/auth'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Forgot password')

const { pending, error, submit } = useSubmit()
const email = ref('')
const submitted = ref(false)

async function onSubmit(): Promise<void> {
  const result = await submit(() => requestPasswordReset(email.value.trim()))
  if (result.ok) submitted.value = true
}
</script>

<template>
  <div>
    <h1 class="text-xl font-semibold tracking-tight">Forgot your password?</h1>
    <p class="mt-1 text-sm text-muted">
      Enter your account email and we’ll send a reset code if the account is eligible.
    </p>

    <div v-if="submitted" class="mt-5 space-y-4" role="status">
      <p
        class="rounded-lg border border-success/30 bg-success-soft px-3 py-2.5 text-sm text-success"
      >
        If an active, verified account exists for that email, a reset code has been sent. The
        response is the same for every address.
      </p>
      <RouterLink :to="{ name: 'reset-password', query: { email } }" class="btn-primary w-full">
        I have a code
      </RouterLink>
      <RouterLink :to="{ name: 'login' }" class="btn-secondary w-full">Back to sign in</RouterLink>
    </div>

    <form v-else class="mt-5 space-y-4" @submit.prevent="onSubmit">
      <FormField label="Email" for-id="forgot-email" required>
        <input
          id="forgot-email"
          v-model="email"
          type="email"
          class="input"
          autocomplete="email"
          required
          :disabled="pending"
        />
      </FormField>

      <ErrorNotice v-if="error" :error="error" />

      <button type="submit" class="btn-primary w-full" :disabled="pending">
        {{ pending ? 'Sending…' : 'Send reset code' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-muted">
      Remembered it?
      <RouterLink :to="{ name: 'login' }" class="link">Sign in</RouterLink>
    </p>
  </div>
</template>
