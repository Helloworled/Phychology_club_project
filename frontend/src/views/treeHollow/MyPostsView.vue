<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { toast } from 'vue-sonner'
import { Lock, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { deletePost, listMyPosts } from '@/api/treeHollow'
import type { PostVisibility, TreeHollowPost } from '@/api/types'
import { useCursorList } from '@/composables/useCursorList'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { vAutoAnimate } from '@/directives/autoAnimate'
import PostCard from '@/components/PostCard.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import PaginationMore from '@/components/PaginationMore.vue'

useDocumentTitle('My posts')

const filter = ref<'all' | PostVisibility>('all')

const filterOptions: { value: 'all' | PostVisibility; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'public', label: 'Public' },
  { value: 'private', label: 'Private' },
]

function setFilter(value: 'all' | PostVisibility): void {
  filter.value = value
}

const list = useCursorList<TreeHollowPost>((cursor) =>
  listMyPosts({
    visibility: filter.value === 'all' ? undefined : filter.value,
    cursor,
    limit: 20,
  }),
)

const postToDelete = ref<TreeHollowPost | null>(null)
const deleting = ref(false)

onMounted(() => {
  void list.load(true)
})

watch(filter, () => {
  void list.reset()
})

async function onDelete(): Promise<void> {
  const target = postToDelete.value
  if (!target) return
  deleting.value = true
  try {
    await deletePost(target.id)
    list.remove((post) => post.id === target.id)
    toast.success('Post deleted.')
    postToDelete.value = null
  } catch {
    toast.error('Could not delete the post. Please try again.')
  } finally {
    deleting.value = false
  }
}

function onDeleteDialogOpen(open: boolean): void {
  if (!open) postToDelete.value = null
}
</script>

<template>
  <div class="page">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">My posts</h1>
        <p class="mt-1 text-sm text-muted">Public and private posts you have written.</p>
      </div>
      <RouterLink :to="{ name: 'tree-hollow-new' }" class="btn-primary gap-1.5">
        <Plus :size="16" aria-hidden="true" /> New post
      </RouterLink>
    </div>

    <div class="mt-4 flex flex-wrap gap-1" role="group" aria-label="Filter by visibility">
      <button
        v-for="option in filterOptions"
        :key="option.value"
        type="button"
        class="rounded-lg px-3 py-1.5 text-sm font-medium"
        :class="
          filter === option.value
            ? 'bg-accent-soft text-accent-strong'
            : 'text-muted hover:bg-surface-2 hover:text-ink'
        "
        :aria-pressed="filter === option.value"
        @click="setFilter(option.value)"
      >
        {{ option.label }}
      </button>
    </div>

    <div class="mt-5">
      <LoadingState v-if="list.loading.value && list.items.value.length === 0" :rows="3" />
      <ErrorNotice v-else-if="list.error.value" :error="list.error.value">
        <button type="button" class="link text-xs" @click="list.reset()">Retry</button>
      </ErrorNotice>
      <EmptyState
        v-else-if="list.items.value.length === 0"
        title="Nothing here yet"
        description="Write your first post to start a conversation."
      >
        <template #icon><Lock :size="18" aria-hidden="true" /></template>
        <RouterLink :to="{ name: 'tree-hollow-new' }" class="btn-primary">Write a post</RouterLink>
      </EmptyState>

      <div v-else v-auto-animate class="space-y-3">
        <PostCard v-for="post in list.items.value" :key="post.id" :post="post" to-private>
          <template #actions>
            <RouterLink
              :to="{ name: 'tree-hollow-edit', params: { postId: post.id } }"
              class="btn-ghost btn-sm gap-1"
              :aria-label="`Edit ${post.title ?? 'post'}`"
            >
              <Pencil :size="13" aria-hidden="true" />
            </RouterLink>
            <button
              type="button"
              class="btn-ghost btn-sm text-danger hover:text-danger"
              :aria-label="`Delete ${post.title ?? 'post'}`"
              @click="postToDelete = post"
            >
              <Trash2 :size="13" aria-hidden="true" />
            </button>
          </template>
        </PostCard>
      </div>

      <PaginationMore
        v-if="list.items.value.length > 0"
        :has-more="list.hasMore.value"
        :loading="list.loading.value"
        @load="list.load()"
      />
    </div>

    <ConfirmDialog
      :open="postToDelete !== null"
      title="Delete this post?"
      description="The post and its comments will be hidden from everyone."
      confirm-label="Delete post"
      :danger="true"
      :pending="deleting"
      @update:open="onDeleteDialogOpen"
      @confirm="onDelete"
    />
  </div>
</template>
