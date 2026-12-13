<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { safeRedirect } from '@/utils/returnUrl'
import { accountTypeLabel } from '@/utils/format'
import type { AccountType } from '@/api/types'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Sign in')

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const form = useSubmit()
const selectionForm = useSubmit()

const account = ref(typeof route.query.email === 'string' ? route.query.email : '')
const password = ref('')
const selectedType = ref<AccountType>('regular')

const target = computed(() => safeRedirect(route.query.redirect) ?? '/')
const errorCode = computed(() => form.error.value?.code ?? '')
const emailForVerification = computed(() =>
  account.value.includes('@') ? account.value.trim() : '',
)
const verificationTarget = computed(() =>
  emailForVerification.value
    ? { name: 'verify-email', query: { email: emailForVerification.value } }
    : { name: 'verify-email' },
)

async function onSubmit(): Promise<void> {
  const result = await form.submit(() => auth.login(account.value.trim(), password.value))
  if (!result.ok) return
  if (result.value === 'selection') {
    selectedType.value = auth.pendingSelection?.accounts[0]?.accountType ?? 'regular'
    return
  }
  await router.push(target.value)
}

async function onSelect(): Promise<void> {
  const result = await selectionForm.submit(() => auth.selectAccount(selectedType.value))
  if (result.ok) await router.push(target.value)
}

function cancelSelection(): void {
  selectionForm.clearError()
  auth.cancelSelection()
}
</script>

<template>
  <div>
    <h1 class="text-xl font-semibold tracking-tight">Welcome back</h1>
    <p class="mt-1 text-sm text-muted">Sign in with your email address or username.</p>

    <div v-if="auth.pendingSelection" class="mt-5 space-y-4">
      <p class="text-sm text-muted">
        More than one account matches these credentials. Choose which account to sign in to.
      </p>
      <fieldset class="space-y-2">
        <legend class="sr-only">Account type</legend>
        <label
          v-for="entry in auth.pendingSelection.accounts"
          :key="entry.accountType"
          class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2.5 text-sm hover:bg-surface-2"
        >
          <input
            v-model="selectedType"
            type="radio"
            name="account-type"
            :value="entry.accountType"
            class="accent-[var(--accent)]"
          />
          <span class="font-medium">{{ accountTypeLabel(entry.accountType) }}</span>
        </label>
      </fieldset>

      <ErrorNotice v-if="selectionForm.error.value" :error="selectionForm.error.value" />

      <div class="flex gap-2">
        <button
          type="button"
          class="btn-primary flex-1"
          :disabled="selectionForm.pending.value"
          @click="onSelect"
        >
          {{ selectionForm.pending.value ? 'Signing in…' : 'Continue' }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :disabled="selectionForm.pending.value"
          @click="cancelSelection"
        >
          Cancel
        </button>
      </div>
    </div>

    <form v-else class="mt-5 space-y-4" @submit.prevent="onSubmit">
      <FormField label="Email or username" for-id="login-account" required>
        <input
          id="login-account"
          v-model="account"
          type="text"
          class="input"
          autocomplete="username"
          required
          :disabled="form.pending.value"
        />
      </FormField>

      <FormField label="Password" for-id="login-password" required>
        <input
          id="login-password"
          v-model="password"
          type="password"
          class="input"
          autocomplete="current-password"
          required
          :disabled="form.pending.value"
        />
      </FormField>

      <div class="flex justify-end">
        <RouterLink :to="{ name: 'forgot-password' }" class="text-xs text-muted hover:text-ink">
          Forgot password?
        </RouterLink>
      </div>

      <ErrorNotice v-if="form.error.value" :error="form.error.value">
        <RouterLink
          v-if="errorCode === 'EMAIL_NOT_VERIFIED'"
          :to="verificationTarget"
          class="link text-xs"
        >
          Verify your email
        </RouterLink>
        <RouterLink
          v-if="errorCode === 'ACCOUNT_PENDING_DELETION'"
          :to="{ name: 'account-pending' }"
          class="link text-xs"
        >
          About pending deletion
        </RouterLink>
      </ErrorNotice>

      <button type="submit" class="btn-primary w-full" :disabled="form.pending.value">
        {{ form.pending.value ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-muted">
      New here?
      <RouterLink :to="{ name: 'register' }" class="link">Create an account</RouterLink>
    </p>
  </div>
</template>
