<script setup lang="ts">
withDefaults(defineProps<{ label?: string; rows?: number }>(), { label: 'Loading…', rows: 3 })
</script>

<template>
  <div class="space-y-3" role="status" aria-live="polite">
    <div v-for="row in rows" :key="row" class="card p-4">
      <div class="animate-pulse space-y-2" aria-hidden="true">
        <div class="h-3.5 w-1/3 rounded bg-surface-2" />
        <div class="h-3 w-full rounded bg-surface-2" />
        <div class="h-3 w-4/5 rounded bg-surface-2" />
      </div>
    </div>
    <span class="sr-only">{{ label }}</span>
  </div>
</template>
