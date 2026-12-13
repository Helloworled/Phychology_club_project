<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { Clock3, Flag, MessageCircle, Pencil, Trash2 } from 'lucide-vue-next'
import { createBottleComment, deleteBottle, getBottle, listBottleComments } from '@/api/bottles'
import type { Bottle, BottleComment, ReportTargetType } from '@/api/types'
import { useCursorList } from '@/composables/useCursorList'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { formatDateTime, pluralize } from '@/utils/format'
import { vAutoAnimate } from '@/directives/autoAnimate'
import MarkdownBody from '@/components/MarkdownBody.vue'
import TagList from '@/components/TagList.vue'
import BottleCommentItem from '@/components/BottleCommentItem.vue'
import MarkdownEditor from '@/components/editor/MarkdownEditor.vue'
import ReportDialog from '@/components/ReportDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import EmptyState from '@/components/EmptyState.vue'
import PaginationMore from '@/components/PaginationMore.vue'

const route = useRoute()
const router = useRouter()

const bottleId = computed(() => String(route.params.bottleId ?? ''))
const bottle = ref<Bottle | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)

const comments = useCursorList<BottleComment>((cursor) =>
  listBottleComments(bottleId.value, { cursor, limit: 20 }),
)

const commentBody = ref('')
const commentForm = useSubmit()

const reportTarget = ref<{ type: ReportTargetType; id: string } | null>(null)
const confirmBottleDelete = ref(false)
const deletingBottle = ref(false)

const reportOpen = computed({
  get: () => reportTarget.value !== null,
  set: (open: boolean) => {
    if (!open) reportTarget.value = null
  },
})

useDocumentTitle('Bottle')

const status = computed(() => {
  if (!bottle.value) return null
  if (bottle.value.isClosed) return { label: 'Closed', class: 'bg-surface-2 text-muted' }
  if (bottle.value.isFull) return { label: 'Full', class: 'bg-warning-soft text-warning' }
  return { label: 'Open', class: 'bg-success-soft text-success' }
})

const commentBlockReason = computed(() => {
  if (!bottle.value) return ''
  if (bottle.value.hasCommented) return 'You already commented on this bottle.'
  if (bottle.value.isClosed) return 'This bottle is closed and no longer accepts comments.'
  if (bottle.value.isFull) return 'This bottle has reached its comment limit.'
  return ''
})

const canComment = computed(() => Boolean(bottle.value) && !commentBlockReason.value)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    bottle.value = await getBottle(bottleId.value)
    await comments.reset()
  } catch (cause) {
    loadError.value = cause
  } finally {
    loading.value = false
  }
}

async function refreshBottle(): Promise<void> {
  try {
    bottle.value = await getBottle(bottleId.value)
    await comments.reset()
  } catch (cause) {
    toast.error('Could not refresh the bottle. Please reload the page.')
    if (import.meta.env.DEV) console.warn(cause)
  }
}

onMounted(load)

async function onSubmitComment(): Promise<void> {
  const trimmed = commentBody.value.trim()
  if (!canComment.value || trimmed.length < 1 || trimmed.length > 1000) return
  const result = await commentForm.submit(() => createBottleComment(bottleId.value, trimmed))
  if (!result.ok) return
  commentBody.value = ''
  toast.success('Comment posted.')
  await refreshBottle()
}

function openReport(type: ReportTargetType, id: string): void {
  reportTarget.value = { type, id }
}

async function onDeleteBottle(): Promise<void> {
  deletingBottle.value = true
  try {
    await deleteBottle(bottleId.value)
    toast.success('Bottle deleted.')
    await router.push({ name: 'bottles' })
  } catch {
    toast.error('Could not delete the bottle. Please try again.')
  } finally {
    deletingBottle.value = false
  }
}
</script>

<template>
  <div class="page">
    <RouterLink :to="{ name: 'bottles' }" class="text-xs text-muted hover:text-ink">
      ← Back to bottles
    </RouterLink>

    <LoadingState v-if="loading" class="mt-4" :rows="2" />
    <ErrorNotice v-else-if="loadError" class="mt-4" :error="loadError">
      <button type="button" class="link text-xs" @click="load">Retry</button>
      <RouterLink :to="{ name: 'bottles' }" class="link text-xs">Back to bottles</RouterLink>
    </ErrorNotice>

    <template v-else-if="bottle">
      <article class="card mt-4 p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span
              v-if="status"
              class="rounded-full px-2.5 py-0.5 text-xs font-medium"
              :class="status.class"
            >
              {{ status.label }}
            </span>
            <span class="inline-flex items-center gap-1 text-xs text-muted">
              <MessageCircle :size="12" aria-hidden="true" />
              {{ bottle.commentCount }}/150 {{ pluralize(bottle.commentCount, 'comment') }}
            </span>
            <span class="inline-flex items-center gap-1 text-xs text-muted">
              <Clock3 :size="12" aria-hidden="true" />
              <time :datetime="bottle.openUntil">Until {{ formatDateTime(bottle.openUntil) }}</time>
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <button
              v-if="!bottle.isOwn"
              type="button"
              class="btn-ghost btn-sm gap-1"
              @click="openReport('bottle', bottle.id)"
            >
              <Flag :size="13" aria-hidden="true" /> Report
            </button>
            <template v-else>
              <RouterLink
                :to="{ name: 'bottle-edit', params: { bottleId: bottle.id } }"
                class="btn-secondary btn-sm gap-1"
              >
                <Pencil :size="13" aria-hidden="true" /> Edit
              </RouterLink>
              <button
                type="button"
                class="btn-ghost btn-sm gap-1 text-danger hover:text-danger"
                @click="confirmBottleDelete = true"
              >
                <Trash2 :size="13" aria-hidden="true" /> Delete
              </button>
            </template>
          </div>
        </div>

        <div class="mt-4">
          <MarkdownBody :source="bottle.body" />
        </div>

        <div v-if="bottle.tags.length" class="mt-3">
          <TagList :tags="bottle.tags" />
        </div>

        <p v-if="bottle.isOwn" class="mt-3 text-xs text-muted">
          This is your bottle. No author is shown to anyone.
        </p>
      </article>

      <section class="mt-6" aria-labelledby="bottle-comments-heading">
        <h2 id="bottle-comments-heading" class="text-base font-semibold">Comments</h2>

        <div v-if="canComment" class="card mt-3 p-4">
          <form class="space-y-2.5" @submit.prevent="onSubmitComment">
            <MarkdownEditor
              v-model="commentBody"
              :min-length="1"
              :max-length="1000"
              :disabled="commentForm.pending.value"
              aria-label="Bottle comment"
              placeholder="Leave one thoughtful comment…"
            />
            <ErrorNotice v-if="commentForm.error.value" :error="commentForm.error.value" />
            <div class="flex justify-end">
              <button
                type="submit"
                class="btn-primary"
                :disabled="
                  commentForm.pending.value ||
                  commentBody.trim().length < 1 ||
                  commentBody.length > 1000
                "
              >
                {{ commentForm.pending.value ? 'Posting…' : 'Post comment' }}
              </button>
            </div>
          </form>
        </div>
        <p v-else-if="commentBlockReason" class="mt-2 text-sm text-muted">
          {{ commentBlockReason }}
        </p>

        <LoadingState
          v-if="comments.loading.value && comments.items.value.length === 0"
          class="mt-3"
          :rows="2"
        />
        <ErrorNotice v-else-if="comments.error.value" class="mt-3" :error="comments.error.value">
          <button type="button" class="link text-xs" @click="comments.reset()">Retry</button>
        </ErrorNotice>
        <EmptyState
          v-else-if="comments.items.value.length === 0"
          class="mt-3"
          title="No comments yet"
          description="Once someone replies, their words will appear here."
        />

        <div v-else v-auto-animate class="mt-1 divide-y divide-line">
          <BottleCommentItem
            v-for="comment in comments.items.value"
            :key="comment.id"
            :comment="comment"
            :can-interact="true"
            @changed="refreshBottle"
            @report="(id) => openReport('bottle_comment', id)"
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
        :open="confirmBottleDelete"
        title="Delete this bottle?"
        description="The bottle and its comments will be hidden. This cannot be undone in the app."
        confirm-label="Delete bottle"
        :danger="true"
        :pending="deletingBottle"
        @update:open="confirmBottleDelete = $event"
        @confirm="onDeleteBottle"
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
