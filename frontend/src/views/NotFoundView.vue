<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { Compass } from 'lucide-vue-next'
</script>

<template>
  <div class="page-narrow text-center">
    <div class="mx-auto grid size-14 place-items-center rounded-full bg-surface-2 text-muted">
      <Compass :size="26" aria-hidden="true" />
    </div>
    <h1 class="mt-4 text-2xl font-semibold tracking-tight">Page not found</h1>
    <p class="mt-2 text-sm text-muted">The page you were looking for doesn’t exist or has moved.</p>
    <div class="mt-5 flex justify-center gap-2">
      <RouterLink :to="{ name: 'home' }" class="btn-primary">Back home</RouterLink>
      <RouterLink :to="{ name: 'tree-hollow' }" class="btn-secondary">Tree Hollow</RouterLink>
    </div>
  </div>
</template>
