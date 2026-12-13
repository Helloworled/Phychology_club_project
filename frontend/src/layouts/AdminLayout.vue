<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import { Flag, ShieldCheck, Users } from 'lucide-vue-next'

const links = [
  { name: 'admin-home', label: 'Overview', icon: ShieldCheck },
  { name: 'admin-users', label: 'Users', icon: Users },
  { name: 'admin-reports', label: 'Reports', icon: Flag },
]
</script>

<template>
  <div class="page">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Administration</h1>
        <p class="mt-1 text-sm text-muted">Moderation, accounts, and platform maintenance.</p>
      </div>
      <span class="chip-accent gap-1.5">
        <ShieldCheck :size="14" aria-hidden="true" /> Admin access
      </span>
    </div>

    <nav class="mb-6 flex flex-wrap gap-1 border-b border-line pb-2" aria-label="Admin sections">
      <RouterLink
        v-for="link in links"
        :key="link.name"
        :to="{ name: link.name }"
        class="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink"
        active-class="bg-accent-soft text-accent-strong hover:bg-accent-soft hover:text-accent-strong"
      >
        <component :is="link.icon" :size="15" aria-hidden="true" />
        {{ link.label }}
      </RouterLink>
    </nav>

    <RouterView />
  </div>
</template>
