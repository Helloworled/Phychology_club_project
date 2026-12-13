<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { LogOut, ShieldCheck, UserRound } from 'lucide-vue-next'
import { requestDeletion } from '@/api/users'
import { useAuthStore } from '@/stores/auth'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { accountTypeLabel, formatDate } from '@/utils/format'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Profile')

const auth = useAuthStore()
const router = useRouter()
const deletionForm = useSubmit()

const keepPosts = ref(true)
const confirmOpen = ref(false)

const user = computed(() => auth.user)
const isRegular = computed(() => user.value?.accountType === 'regular')

async function onLogout(): Promise<void> {
  await auth.logout()
  await router.push({ name: 'home' })
}

async function onRequestDeletion(): Promise<void> {
  const result = await deletionForm.submit(() => requestDeletion(keepPosts.value))
  if (!result.ok) {
    if (result.error.code === 'DELETION_ALREADY_REQUESTED') {
      confirmOpen.value = false
      toast.error('A deletion request is already pending for this account.')
    }
    return
  }
  confirmOpen.value = false
  toast.success('Deletion requested. You have been signed out.')
  await auth.logout()
  await router.push({ name: 'account-pending' })
}
</script>

<template>
  <div class="page-narrow">
    <h1 class="text-2xl font-semibold tracking-tight">Profile</h1>
    <p class="mt-1 text-sm text-muted">Account details and session controls.</p>

    <div v-if="user" class="card mt-5 divide-y divide-line">
      <div class="flex items-center justify-between gap-3 p-4">
        <div class="flex items-center gap-3">
          <span
            class="grid size-10 place-items-center rounded-full bg-accent-soft text-accent-strong"
          >
            <UserRound :size="19" aria-hidden="true" />
          </span>
          <div>
            <p class="font-semibold">{{ user.username }}</p>
            <p class="text-xs text-muted">{{ accountTypeLabel(user.accountType) }}</p>
          </div>
        </div>
        <span v-if="auth.isAdmin" class="chip-accent gap-1">
          <ShieldCheck :size="12" aria-hidden="true" /> Admin
        </span>
      </div>

      <dl class="grid gap-3 p-4 text-sm sm:grid-cols-2">
        <div>
          <dt class="text-xs text-muted">Email</dt>
          <dd class="mt-0.5 break-all">{{ user.email }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">Email verified</dt>
          <dd class="mt-0.5">{{ user.emailVerified ? 'Yes' : 'No' }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">Account type</dt>
          <dd class="mt-0.5">{{ accountTypeLabel(user.accountType) }}</dd>
        </div>
        <div>
          <dt class="text-xs text-muted">Member since</dt>
          <dd class="mt-0.5">{{ formatDate(user.createdAt) }}</dd>
        </div>
      </dl>

      <div class="flex flex-wrap items-center justify-between gap-2 p-4">
        <RouterLink :to="{ name: 'blocks' }" class="btn-secondary btn-sm">Blocked users</RouterLink>
        <button
          type="button"
          class="btn-ghost btn-sm gap-1.5 text-danger hover:text-danger"
          @click="onLogout"
        >
          <LogOut :size="15" aria-hidden="true" /> Sign out
        </button>
      </div>
    </div>

    <section class="mt-8" aria-labelledby="delete-account-heading">
      <h2 id="delete-account-heading" class="text-base font-semibold">Account deletion</h2>

      <p
        v-if="!isRegular"
        class="mt-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm text-muted"
      >
        Admin accounts cannot use the self-service deletion flow. Another admin must delete this
        account.
      </p>

      <div v-else class="card mt-3 p-4">
        <p class="text-sm text-muted">
          Requesting deletion immediately stalls the account. The account is permanently deleted
          after the configured delay (7 days). You cannot revert a request; an administrator can
          revert it before the scheduled time.
        </p>

        <fieldset class="mt-3 space-y-2">
          <legend class="field-label">What should happen to your posts?</legend>
          <label
            class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3 py-2.5 text-sm hover:bg-surface-2"
          >
            <input v-model="keepPosts" type="radio" :value="true" class="mt-0.5" />
            <span>
              <span class="block font-medium">Keep my posts</span>
              <span class="block text-xs text-muted">
                Posts and bottles remain, with no author. Your comments elsewhere are removed.
              </span>
            </span>
          </label>
          <label
            class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3 py-2.5 text-sm hover:bg-surface-2"
          >
            <input v-model="keepPosts" type="radio" :value="false" class="mt-0.5" />
            <span>
              <span class="block font-medium">Delete my posts</span>
              <span class="block text-xs text-muted">
                Your posts, bottles, and all comments on them are deleted.
              </span>
            </span>
          </label>
        </fieldset>

        <div class="mt-4 flex justify-end">
          <button type="button" class="btn-danger" @click="confirmOpen = true">
            Request account deletion
          </button>
        </div>
      </div>
    </section>

    <ConfirmDialog
      :open="confirmOpen"
      title="Schedule this account for deletion?"
      confirm-label="Yes, schedule deletion"
      cancel-label="Keep my account"
      :danger="true"
      :pending="deletionForm.pending.value"
      @update:open="confirmOpen = $event"
      @confirm="onRequestDeletion"
    >
      <p>
        This signs you out immediately and blocks all account use. The account will be permanently
        deleted after 7 days.
        <strong class="text-ink">This cannot be undone by you.</strong>
      </p>
      <ErrorNotice v-if="deletionForm.error.value" class="mt-3" :error="deletionForm.error.value" />
    </ConfirmDialog>
  </div>
</template>
