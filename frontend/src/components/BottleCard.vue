<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { Clock3, MessageCircle } from 'lucide-vue-next'
import type { Bottle } from '@/api/types'
import { formatDate, pluralize } from '@/utils/format'
import { markdownExcerpt } from '@/utils/markdown'
import TagList from './TagList.vue'

const props = defineProps<{ bottle: Bottle }>()

const state = computed(() => {
  if (props.bottle.isClosed) return { label: 'Closed', class: 'bg-surface-2 text-muted' }
  if (props.bottle.isFull) return { label: 'Full', class: 'bg-warning-soft text-warning' }
  return { label: 'Open', class: 'bg-success-soft text-success' }
})

const excerpt = computed(() => markdownExcerpt(props.bottle.body, 220))
</script>

<template>
  <article class="card p-4 transition-colors hover:border-accent/40 sm:p-5">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <RouterLink
          :to="{ name: 'bottle-detail', params: { bottleId: bottle.id } }"
          class="group block"
        >
          <p class="line-clamp-4 text-sm leading-6 text-ink group-hover:text-accent-strong">
            {{ excerpt }}
          </p>
        </RouterLink>
      </div>
      <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium" :class="state.class">
        {{ state.label }}
      </span>
    </div>

    <div v-if="bottle.tags.length" class="mt-3">
      <TagList :tags="bottle.tags" />
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      <span class="inline-flex items-center gap-1">
        <MessageCircle :size="12" aria-hidden="true" />
        {{ bottle.commentCount }} {{ pluralize(bottle.commentCount, 'comment') }}
      </span>
      <span class="inline-flex items-center gap-1">
        <Clock3 :size="12" aria-hidden="true" />
        <span v-if="bottle.isClosed">Closed {{ formatDate(bottle.openUntil) }}</span>
        <span v-else>Open until {{ formatDate(bottle.openUntil) }}</span>
      </span>
      <span v-if="bottle.hasCommented" class="chip">You commented</span>
      <span v-if="bottle.isOwn" class="chip-accent">Your bottle</span>
      <span v-if="bottle.isOwn && bottle.editsRemaining !== null" class="chip">
        {{ bottle.editsRemaining }} {{ pluralize(bottle.editsRemaining, 'edit') }} left
      </span>
    </div>

    <slot />
  </article>
</template>
