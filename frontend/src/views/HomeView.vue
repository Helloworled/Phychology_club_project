<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ArrowRight, Feather, Waves } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <div class="page">
    <section class="relative overflow-hidden rounded-2xl border border-line bg-surface">
      <div
        class="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_120%_at_100%_0%,var(--accent-soft),transparent_70%)]"
        aria-hidden="true"
      />
      <div class="relative max-w-2xl px-6 py-12 sm:px-10 sm:py-16">
        <span class="chip-accent inline-flex items-center gap-1.5">
          <Feather :size="13" aria-hidden="true" /> A quiet community
        </span>
        <h1 class="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          Share what weighs on you, at your own pace.
        </h1>
        <p class="mt-3 max-w-xl text-base leading-7 text-muted">
          Tree Hollow is a place to write and respond with care. Floating Bottles let you release a
          thought and hear from someone new — anonymously, without pressure.
        </p>
        <div class="mt-6 flex flex-wrap items-center gap-2">
          <RouterLink :to="{ name: 'tree-hollow' }" class="btn-primary gap-1.5">
            Explore Tree Hollow
            <ArrowRight :size="16" aria-hidden="true" />
          </RouterLink>
          <RouterLink
            v-if="auth.isAuthenticated"
            :to="{ name: 'bottles' }"
            class="btn-secondary gap-1.5"
          >
            <Waves :size="16" aria-hidden="true" /> Floating Bottles
          </RouterLink>
          <template v-else>
            <RouterLink :to="{ name: 'login' }" class="btn-secondary">Sign in</RouterLink>
            <RouterLink :to="{ name: 'register' }" class="btn-ghost">Create account</RouterLink>
          </template>
        </div>
      </div>
    </section>

    <div class="mt-6 grid gap-4 sm:grid-cols-2">
      <RouterLink
        :to="{ name: 'tree-hollow' }"
        class="card group p-5 transition-colors hover:border-accent/40"
      >
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <Feather :size="17" class="text-accent" aria-hidden="true" /> Tree Hollow
        </h2>
        <p class="mt-2 text-sm leading-6 text-muted">
          Write posts in Markdown, reply in threads, and choose a reaction label to set the tone.
          Public posts are open to everyone; private posts stay yours.
        </p>
        <span
          class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent group-hover:underline"
        >
          Read the hollow <ArrowRight :size="14" aria-hidden="true" />
        </span>
      </RouterLink>

      <RouterLink
        :to="auth.isAuthenticated ? { name: 'bottles' } : { name: 'login' }"
        class="card group p-5 transition-colors hover:border-accent/40"
      >
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <Waves :size="17" class="text-accent" aria-hidden="true" /> Floating Bottles
        </h2>
        <p class="mt-2 text-sm leading-6 text-muted">
          Release a bottle and let the current carry it. Pick one up to read a stranger’s thoughts,
          and leave a single, thoughtful comment.
        </p>
        <span
          class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent group-hover:underline"
        >
          Find a bottle <ArrowRight :size="14" aria-hidden="true" />
        </span>
      </RouterLink>
    </div>
  </div>
</template>
