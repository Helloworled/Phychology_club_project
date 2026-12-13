<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { Flag, ShieldCheck, Users } from 'lucide-vue-next'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { useAuthStore } from '@/stores/auth'

useDocumentTitle('Admin')
const auth = useAuthStore()
</script>

<template>
  <div>
    <p class="text-sm text-muted">
      Signed in as
      <span class="font-medium text-ink">{{ auth.displayName }}</span
      >.
      <span v-if="auth.isDev">Admin actions are recorded without an acting user.</span>
    </p>

    <div class="mt-4 grid gap-3 sm:grid-cols-2">
      <RouterLink
        :to="{ name: 'admin-users' }"
        class="card group p-5 transition-colors hover:border-accent/40"
      >
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <Users :size="17" class="text-accent" aria-hidden="true" /> Users
        </h2>
        <p class="mt-2 text-sm text-muted">
          Search accounts, create admins, inspect deletion requests, send admin messages, and manage
          bans.
        </p>
      </RouterLink>

      <RouterLink
        :to="{ name: 'admin-reports' }"
        class="card group p-5 transition-colors hover:border-accent/40"
      >
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <Flag :size="17" class="text-accent" aria-hidden="true" /> Reports
        </h2>
        <p class="mt-2 text-sm text-muted">
          Review the moderation queue, dismiss reports, remove content, or ban authors.
        </p>
      </RouterLink>
    </div>

    <div
      class="mt-4 flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs text-muted"
    >
      <ShieldCheck :size="14" class="mt-0.5 shrink-0" aria-hidden="true" />
      <p>
        Administrators cannot delete or ban themselves. Regular accounts handle deletion through the
        self-service request flow; an admin may revert a pending request before it is processed.
      </p>
    </div>
  </div>
</template>
