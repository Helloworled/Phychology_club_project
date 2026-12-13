<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ClockAlert } from 'lucide-vue-next'
import { useDocumentTitle } from '@/composables/useDocumentTitle'

useDocumentTitle('Account pending deletion')
</script>

<template>
  <div class="page-narrow">
    <div class="mx-auto grid size-14 place-items-center rounded-full bg-warning-soft text-warning">
      <ClockAlert :size="26" aria-hidden="true" />
    </div>
    <h1 class="mt-4 text-center text-2xl font-semibold tracking-tight">
      This account is scheduled for deletion
    </h1>
    <p class="mt-3 text-sm leading-6 text-muted">
      A deletion request was submitted for this account. The account is stalled immediately: you
      cannot sign in or change account data while the request is pending. The account and its
      remaining data are permanently deleted after the scheduled delay.
    </p>
    <p class="mt-3 text-sm leading-6 text-muted">
      Only an administrator can revert a pending request, and only before the scheduled deletion
      time. If you believe this is a mistake, contact a moderator.
    </p>
    <div class="mt-6 flex justify-center gap-2">
      <RouterLink :to="{ name: 'home' }" class="btn-primary">Back home</RouterLink>
      <RouterLink :to="{ name: 'login' }" class="btn-secondary">Try another account</RouterLink>
    </div>
  </div>
</template>
