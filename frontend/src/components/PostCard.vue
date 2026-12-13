<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { Clock3, Lock } from 'lucide-vue-next'
import type { TreeHollowPost } from '@/api/types'
import { formatRelative } from '@/utils/format'
import { markdownExcerpt } from '@/utils/markdown'
import TagList from './TagList.vue'
import UserBadge from './UserBadge.vue'

const props = defineProps<{
  post: TreeHollowPost
  toPrivate?: boolean
}>()

const target = computed(() =>
  props.toPrivate || props.post.visibility === 'private'
    ? { name: 'my-post-detail', params: { postId: props.post.id } }
    : { name: 'tree-hollow-detail', params: { postId: props.post.id } },
)

const excerpt = computed(() => markdownExcerpt(props.post.body, 180))
</script>

<template>
  <article class="card p-4 transition-colors hover:border-accent/40 sm:p-5">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <RouterLink :to="target" class="group block">
          <h3
            v-if="post.title"
            class="text-base font-semibold text-ink group-hover:text-accent-strong"
          >
            {{ post.title }}
          </h3>
          <p class="mt-1 line-clamp-3 text-sm text-muted">{{ excerpt }}</p>
        </RouterLink>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span v-if="post.visibility === 'private'" class="chip gap-1">
          <Lock :size="12" aria-hidden="true" /> Private
        </span>
        <slot name="actions" />
      </div>
    </div>

    <div v-if="post.tags.length" class="mt-3">
      <TagList :tags="post.tags" />
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      <UserBadge :nickname="post.authorNickname" />
      <span class="inline-flex items-center gap-1">
        <Clock3 :size="12" aria-hidden="true" />
        <time :datetime="post.createdAt">{{ formatRelative(post.createdAt) }}</time>
      </span>
    </div>
  </article>
</template>
