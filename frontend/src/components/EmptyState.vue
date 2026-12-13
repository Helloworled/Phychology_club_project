<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description?: string
  }>(),
  { description: '' },
)
</script>

<template>
  <div
    class="flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-6 py-12 text-center"
  >
    <div class="mb-3 grid size-11 place-items-center rounded-full bg-surface-2 text-muted">
      <slot name="icon">
        <span class="text-lg" aria-hidden="true">·</span>
      </slot>
    </div>
    <h3 class="text-sm font-semibold text-ink">{{ title }}</h3>
    <p v-if="description" class="mt-1 max-w-sm text-sm text-muted">{{ description }}</p>
    <div v-if="$slots.default" class="mt-4">
      <slot />
    </div>
  </div>
</template>
