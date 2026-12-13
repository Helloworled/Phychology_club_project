<script setup lang="ts">
withDefaults(defineProps<{ hasMore: boolean; loading?: boolean; label?: string }>(), {
  loading: false,
  label: 'Load more',
})

defineEmits<{ load: [] }>()
</script>

<template>
  <div class="flex justify-center pt-2">
    <button
      v-if="hasMore"
      type="button"
      class="btn-secondary"
      :disabled="loading"
      @click="$emit('load')"
    >
      {{ loading ? 'Loading…' : label }}
    </button>
    <p v-else class="py-3 text-xs text-muted">You’re all caught up.</p>
  </div>
</template>
