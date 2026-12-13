<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import { Feather } from 'lucide-vue-next'
</script>

<template>
  <div class="grid min-h-dvh place-items-center px-4 py-10">
    <div class="w-full max-w-md">
      <RouterLink :to="{ name: 'home' }" class="flex items-center justify-center gap-2">
        <span class="grid size-9 place-items-center rounded-xl bg-accent text-accent-ink">
          <Feather :size="18" />
        </span>
        <span class="text-lg font-semibold tracking-tight">Psychology Club</span>
      </RouterLink>

      <div class="card mt-6 p-6 sm:p-8">
        <RouterView />
      </div>

      <p class="mt-6 text-center text-xs text-muted">
        <RouterLink :to="{ name: 'home' }" class="hover:text-ink">← Back to home</RouterLink>
      </p>
    </div>
  </div>
</template>
