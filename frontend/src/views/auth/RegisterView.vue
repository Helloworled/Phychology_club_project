<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { register } from '@/api/auth'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Create account')

const router = useRouter()
const { pending, error, submit } = useSubmit()

const email = ref('')
const password = ref('')
const username = ref('')
const clientErrors = ref<Record<string, string>>({})

const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
  username: z
    .string()
    .trim()
    .max(100, 'Username must be 100 characters or fewer.')
    .regex(/^[A-Za-z0-9_-]*$/, 'Use only letters, digits, underscores, and hyphens.')
    .refine(
      (value) => value.length === 0 || value.length >= 3,
      'Username must be at least 3 characters.',
    ),
})

function validate(): boolean {
  const parsed = registerSchema.safeParse({
    email: email.value,
    password: password.value,
    username: username.value,
  })
  if (parsed.success) {
    clientErrors.value = {}
    return true
  }
  const next: Record<string, string> = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (typeof field === 'string' && !next[field]) next[field] = issue.message
  }
  clientErrors.value = next
  return false
}

async function onSubmit(): Promise<void> {
  if (!validate()) return
  const result = await submit(() =>
    register({
      email: email.value.trim(),
      password: password.value,
      username: username.value.trim() || undefined,
    }),
  )
  if (!result.ok) return

  toast.success('Account created. Check your email for the verification code.')
  await router.push({ name: 'verify-email', query: { email: email.value.trim(), sent: '1' } })
}

function serverField(name: string): string | undefined {
  return error.value?.fieldError(name) ?? clientErrors.value[name]
}
</script>

<template>
  <div>
    <h1 class="text-xl font-semibold tracking-tight">Create your account</h1>
    <p class="mt-1 text-sm text-muted">
      You’ll receive a 6-digit code by email. You can sign in once your email is verified.
    </p>

    <form class="mt-5 space-y-4" @submit.prevent="onSubmit" novalidate>
      <FormField label="Email" for-id="register-email" required :error="serverField('email')">
        <input
          id="register-email"
          v-model="email"
          type="email"
          class="input"
          autocomplete="email"
          required
          :disabled="pending"
        />
      </FormField>

      <FormField
        label="Password"
        for-id="register-password"
        required
        hint="12–128 characters."
        :error="serverField('password')"
      >
        <input
          id="register-password"
          v-model="password"
          type="password"
          class="input"
          autocomplete="new-password"
          required
          :disabled="pending"
        />
      </FormField>

      <FormField
        label="Username"
        for-id="register-username"
        hint="Optional. 3–100 characters; letters, digits, _ and - only. Generated for you if omitted."
        :error="serverField('username')"
      >
        <input
          id="register-username"
          v-model="username"
          type="text"
          class="input"
          autocomplete="username"
          :disabled="pending"
        />
      </FormField>

      <ErrorNotice v-if="error" :error="error" />

      <button type="submit" class="btn-primary w-full" :disabled="pending">
        {{ pending ? 'Creating account…' : 'Create account' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-muted">
      Already have an account?
      <RouterLink :to="{ name: 'login' }" class="link">Sign in</RouterLink>
    </p>
  </div>
</template>
