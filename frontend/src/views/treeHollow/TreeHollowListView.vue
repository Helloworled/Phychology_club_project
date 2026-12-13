<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import { Feather, Plus, Search } from 'lucide-vue-next'
import { getFeed, listPublicPosts } from '@/api/treeHollow'
import type { TreeHollowPost } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useCursorList } from '@/composables/useCursorList'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { vAutoAnimate } from '@/directives/autoAnimate'
import PostCard from '@/components/PostCard.vue'
import TagInput from '@/components/TagInput.vue'
import PaginationMore from '@/components/PaginationMore.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'

useDocumentTitle('Tree Hollow')

const auth = useAuthStore()

const q = ref('')
const selectedTags = ref<string[]>([])
const applyBlocks = ref(auth.isAuthenticated)

const list = useCursorList<TreeHollowPost>((cursor) => {
  const params = {
    q: q.value.trim() || undefined,
    tag: selectedTags.value.length ? selectedTags.value : undefined,
    cursor,
    limit: 20,
  }
  return auth.isAuthenticated && applyBlocks.value ? getFeed(params) : listPublicPosts(params)
})

const debouncedReset = useDebounceFn(() => {
  void list.reset()
}, 350)

onMounted(() => {
  void list.load(true)
})

watch(q, () => {
  debouncedReset()
})

watch(
  selectedTags,
  () => {
    debouncedReset()
  },
  { deep: true },
)

watch(applyBlocks, () => {
  void list.reset()
})
</script>

<template>
  <div class="page">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Tree Hollow</h1>
        <p class="mt-1 text-sm text-muted">
          Public thoughts and conversations. Take your time; there is no hurry here.
        </p>
      </div>
      <RouterLink
        v-if="auth.isAuthenticated"
        :to="{ name: 'tree-hollow-new' }"
        class="btn-primary gap-1.5"
      >
        <Plus :size="16" aria-hidden="true" /> New post
      </RouterLink>
      <RouterLink v-else :to="{ name: 'login' }" class="btn-secondary">Sign in to post</RouterLink>
    </div>

    <div class="card mt-5 space-y-3 p-4">
      <div class="relative">
        <Search
          :size="16"
          class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          v-model="q"
          type="search"
          class="input pl-9"
          placeholder="Search titles and bodies…"
          aria-label="Search posts"
        />
      </div>

      <div>
        <label for="post-tag-filter" class="field-label text-xs"
          >Filter by tags (all must match)</label
        >
        <TagInput
          id="post-tag-filter"
          v-model="selectedTags"
          :max="5"
          placeholder="Add a tag to filter"
        />
      </div>

      <label
        v-if="auth.isAuthenticated"
        class="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted"
      >
        <input v-model="applyBlocks" type="checkbox" class="accent-[var(--accent)]" />
        Apply my blocks to this feed
      </label>
    </div>

    <div class="mt-5">
      <LoadingState v-if="list.loading.value && list.items.value.length === 0" :rows="3" />

      <ErrorNotice v-else-if="list.error.value" :error="list.error.value">
        <button type="button" class="link text-xs" @click="list.reset()">Retry</button>
      </ErrorNotice>

      <EmptyState
        v-else-if="list.items.value.length === 0"
        title="No posts found"
        description="Try a different search or remove a tag filter."
      >
        <template #icon><Feather :size="18" aria-hidden="true" /></template>
      </EmptyState>

      <div v-else v-auto-animate class="space-y-3">
        <PostCard v-for="post in list.items.value" :key="post.id" :post="post" />
      </div>

      <PaginationMore
        v-if="list.items.value.length > 0"
        :has-more="list.hasMore.value"
        :loading="list.loading.value"
        @load="list.load()"
      />
    </div>
  </div>
</template>
