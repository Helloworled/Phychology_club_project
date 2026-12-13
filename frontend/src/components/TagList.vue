<script setup lang="ts">
import type { Tag } from '@/api/types'

const props = withDefaults(
  defineProps<{
    tags: Tag[]
    clickable?: boolean
    active?: string[]
  }>(),
  { clickable: false, active: () => [] },
)

const emit = defineEmits<{ select: [name: string] }>()

function isActive(name: string): boolean {
  return props.active.some((entry) => entry.toLowerCase() === name.toLowerCase())
}
</script>

<template>
  <ul v-if="tags.length" class="flex flex-wrap gap-1.5" aria-label="Tags">
    <li v-for="tag in tags" :key="tag.id">
      <button
        v-if="clickable"
        type="button"
        class="rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors"
        :class="
          isActive(tag.name)
            ? 'border-accent bg-accent-soft text-accent-strong'
            : 'border-line bg-surface-2 text-muted hover:border-accent/50 hover:text-ink'
        "
        :aria-pressed="isActive(tag.name)"
        @click="emit('select', tag.name)"
      >
        {{ tag.name }}
      </button>
      <span v-else class="chip">{{ tag.name }}</span>
    </li>
  </ul>
</template>
