<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from '@/utils/markdown'

const props = withDefaults(
  defineProps<{
    source: string | null | undefined
    emptyText?: string
  }>(),
  { emptyText: 'No content.' },
)

const html = computed(() => (props.source ? renderMarkdown(props.source) : ''))
</script>

<template>
  <div v-if="source" class="prose-body" v-html="html" />
  <p v-else class="text-sm text-muted italic">{{ emptyText }}</p>
</template>
