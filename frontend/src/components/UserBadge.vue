<script setup lang="ts">
import { computed } from 'vue'
import { ShieldAlert } from 'lucide-vue-next'

const props = defineProps<{
  nickname: string | null
  deletedLabel?: string
}>()

const label = computed(() => props.nickname ?? props.deletedLabel ?? 'Deleted author')
</script>

<template>
  <span class="inline-flex items-center gap-1.5 text-sm">
    <ShieldAlert v-if="!nickname" :size="14" class="text-muted" aria-hidden="true" />
    <span :class="nickname ? 'font-medium text-ink' : 'text-muted italic'">{{ label }}</span>
  </span>
</template>
