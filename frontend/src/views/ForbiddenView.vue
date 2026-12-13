<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ShieldAlert } from 'lucide-vue-next'
</script>

<template>
  <div class="page-narrow text-center">
    <div class="mx-auto grid size-14 place-items-center rounded-full bg-danger-soft text-danger">
      <ShieldAlert :size="26" aria-hidden="true" />
    </div>
    <h1 class="mt-4 text-2xl font-semibold tracking-tight">You don’t have access to that page</h1>
    <p class="mt-2 text-sm text-muted">
      This area is limited to administrators. If you believe this is a mistake, contact a moderator.
    </p>
    <div class="mt-5 flex justify-center gap-2">
      <RouterLink :to="{ name: 'home' }" class="btn-primary">Back home</RouterLink>
      <RouterLink :to="{ name: 'tree-hollow' }" class="btn-secondary">Go to Tree Hollow</RouterLink>
    </div>
  </div>
</template>
