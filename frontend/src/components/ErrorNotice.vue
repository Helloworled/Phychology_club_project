<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle } from 'lucide-vue-next'
import { toApiError, userMessageFor } from '@/api/errors'

const props = defineProps<{
  error?: unknown
  message?: string
  title?: string
}>()

const text = computed(() => {
  if (props.message) return props.message
  if (props.error !== undefined) return userMessageFor(toApiError(props.error))
  return 'Something went wrong.'
})
</script>

<template>
  <div
    class="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm text-danger"
    role="alert"
  >
    <AlertTriangle :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />
    <div class="min-w-0 space-y-1">
      <p v-if="title" class="font-semibold">{{ title }}</p>
      <p class="break-words">{{ text }}</p>
      <slot />
    </div>
  </div>
</template>
