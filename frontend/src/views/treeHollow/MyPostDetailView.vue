<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { CalendarDays, Lock, Pencil, Trash2 } from 'lucide-vue-next'
import { deletePost, getMyPost, listMyPostComments } from '@/api/treeHollow'
import type { ReportTargetType, TreeHollowComment, TreeHollowPost } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useCursorList } from '@/composables/useCursorList'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { formatRelative } from '@/utils/format'
import { vAutoAnimate } from '@/directives/autoAnimate'
import MarkdownBody from '@/components/MarkdownBody.vue'
import TagList from '@/components/TagList.vue'
import CommentNode from '@/components/CommentNode.vue'
import CommentComposer from '@/components/CommentComposer.vue'
import ReportDialog from '@/components/ReportDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import PaginationMore from '@/components/PaginationMore.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const postId = computed(() => String(route.params.postId ?? ''))
const post = ref<TreeHollowPost | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)

const comments = useCursorList<TreeHollowComment>((cursor) =>
  listMyPostComments(postId.value, { cursor, limit: 20 }),
)

const replyTarget = ref<TreeHollowComment | null>(null)
const reportTarget = ref<{ type: ReportTargetType; id: string } | null>(null)
const confirmPostDelete = ref(false)
const deletingPost = ref(false)

const reportOpen = computed({
  get: () => reportTarget.value !== null,
  set: (open: boolean) => {
    if (!open) reportTarget.value = null
  },
})

useDocumentTitle(() => post.value?.title ?? 'My post')

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    post.value = await getMyPost(postId.value)
    await comments.reset()
  } catch (cause) {
    loadError.value = cause
  } finally {
    loading.value = false
  }
}

onMounted(load)

function onReply(comment: TreeHollowComment): void {
  replyTarget.value = comment
}

function onCommentChanged(): void {
  replyTarget.value = null
  void comments.reset()
}

function openReport(type: ReportTargetType, id: string): void {
  reportTarget.value = { type, id }
}

async function onDeletePost(): Promise<void> {
  deletingPost.value = true
  try {
    await deletePost(postId.value)
    toast.success('Post deleted.')
    await router.push({ name: 'my-posts' })
  } catch {
    toast.error('Could not delete the post. Please try again.')
  } finally {
    deletingPost.value = false
  }
}
</script>

<template>
  <div class="page">
    <RouterLink :to="{ name: 'my-posts' }" class="text-xs text-muted hover:text-ink">
      ← Back to my posts
    </RouterLink>

    <LoadingState v-if="loading" class="mt-4" :rows="2" />
    <ErrorNotice v-else-if="loadError" class="mt-4" :error="loadError">
      <button type="button" class="link text-xs" @click="load">Retry</button>
    </ErrorNotice>

    <template v-else-if="post">
      <article class="card mt-4 p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h1 v-if="post.title" class="text-xl font-semibold tracking-tight">
              {{ post.title }}
            </h1>
            <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span v-if="post.visibility === 'private'" class="chip gap-1">
                <Lock :size="12" aria-hidden="true" /> Private
              </span>
              <span v-else class="chip">Public</span>
              <span class="inline-flex items-center gap-1">
                <CalendarDays :size="12" aria-hidden="true" />
                <time :datetime="post.createdAt">{{ formatRelative(post.createdAt) }}</time>
              </span>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <RouterLink
              :to="{ name: 'tree-hollow-edit', params: { postId: post.id } }"
              class="btn-secondary btn-sm gap-1"
            >
              <Pencil :size="13" aria-hidden="true" /> Edit
            </RouterLink>
            <button
              type="button"
              class="btn-ghost btn-sm gap-1 text-danger hover:text-danger"
              @click="confirmPostDelete = true"
            >
              <Trash2 :size="13" aria-hidden="true" /> Delete
            </button>
          </div>
        </div>

        <div v-if="post.tags.length" class="mt-3">
          <TagList :tags="post.tags" />
        </div>

        <div class="mt-4">
          <MarkdownBody :source="post.body" />
        </div>
      </article>

      <section class="mt-6" aria-labelledby="my-comments-heading">
        <h2 id="my-comments-heading" class="text-base font-semibold">Comments</h2>

        <div class="card mt-3 p-4">
          <CommentComposer
            :post-id="post.id"
            allow-reaction
            placeholder="Add a comment or note for yourself…"
            submit-label="Post comment"
            @submitted="onCommentChanged"
          />
        </div>

        <div v-if="replyTarget" class="card mt-3 p-4">
          <div class="mb-2 flex items-center justify-between gap-3">
            <p class="text-sm font-medium">
              Replying to
              <span class="text-accent-strong">{{
                replyTarget.authorNickname ?? 'a comment'
              }}</span>
            </p>
            <button type="button" class="btn-ghost btn-sm" @click="replyTarget = null">
              Cancel
            </button>
          </div>
          <CommentComposer
            :post-id="post.id"
            :parent-comment-id="replyTarget.id"
            placeholder="Write a reply…"
            submit-label="Post reply"
            cancelable
            @submitted="onCommentChanged"
            @cancel="replyTarget = null"
          />
        </div>

        <LoadingState
          v-if="comments.loading.value && comments.items.value.length === 0"
          class="mt-3"
          :rows="2"
        />
        <ErrorNotice v-else-if="comments.error.value" class="mt-3" :error="comments.error.value">
          <button type="button" class="link text-xs" @click="comments.reset()">Retry</button>
        </ErrorNotice>

        <div v-else v-auto-animate class="mt-1 divide-y divide-line">
          <CommentNode
            v-for="comment in comments.items.value"
            :key="comment.id"
            :comment="comment"
            :can-interact="auth.isAuthenticated"
            :current-username="auth.user?.username ?? null"
            @refresh="onCommentChanged"
            @reply="onReply"
            @report="(id) => openReport('tree_hollow_comment', id)"
          />
        </div>

        <PaginationMore
          v-if="comments.items.value.length > 0"
          :has-more="comments.hasMore.value"
          :loading="comments.loading.value"
          @load="comments.load()"
        />
      </section>

      <ConfirmDialog
        :open="confirmPostDelete"
        title="Delete this post?"
        description="The post and its comments will be hidden. This cannot be undone in the app."
        confirm-label="Delete post"
        :danger="true"
        :pending="deletingPost"
        @update:open="confirmPostDelete = $event"
        @confirm="onDeletePost"
      />

      <ReportDialog
        v-if="reportTarget"
        v-model:open="reportOpen"
        :target-type="reportTarget.type"
        :target-id="reportTarget.id"
      />
    </template>
  </div>
</template>
