<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { Flag, Pencil, Reply, Trash2 } from 'lucide-vue-next'
import { deleteComment, updateComment } from '@/api/treeHollow'
import type { ReactionLabel, TreeHollowComment } from '@/api/types'
import { formatRelative, REACTION_LABELS, reactionLabelText } from '@/utils/format'
import { useSubmit } from '@/composables/useSubmit'
import MarkdownBody from './MarkdownBody.vue'
import UserBadge from './UserBadge.vue'
import MarkdownEditor from './editor/MarkdownEditor.vue'
import ErrorNotice from './ErrorNotice.vue'
import ConfirmDialog from './ConfirmDialog.vue'

const props = withDefaults(
  defineProps<{
    comment: TreeHollowComment
    canInteract?: boolean
    currentUsername?: string | null
    depth?: number
  }>(),
  { canInteract: false, currentUsername: null, depth: 0 },
)

const emit = defineEmits<{
  refresh: []
  reply: [comment: TreeHollowComment]
  report: [commentId: string]
}>()

const editing = ref(false)
const draft = ref('')
const draftReaction = ref<ReactionLabel | ''>('')
const confirmDelete = ref(false)
const deleting = ref(false)
const editorRef = ref<{ flush?: () => void } | null>(null)
const { pending, error, submit } = useSubmit()

const isOwn = computed(
  () =>
    Boolean(props.comment.authorNickname) &&
    Boolean(props.currentUsername) &&
    props.comment.authorNickname === props.currentUsername,
)

const isTopLevel = computed(() => props.comment.parentCommentId === null)
const reactionText = computed(() => reactionLabelText(props.comment.reactionLabel))

function beginEdit(): void {
  draft.value = props.comment.body ?? ''
  draftReaction.value = props.comment.reactionLabel ?? ''
  editing.value = true
}

function cancelEdit(): void {
  editing.value = false
}

async function saveEdit(): Promise<void> {
  editorRef.value?.flush?.()
  const body = draft.value.trim()
  if (body.length < 1) return
  const payload = isTopLevel.value
    ? { body, reactionLabel: (draftReaction.value || null) as ReactionLabel | null }
    : { body }
  const result = await submit(() => updateComment(props.comment.id, payload))
  if (result.ok) {
    editing.value = false
    toast.success('Comment updated.')
    emit('refresh')
  }
}

async function onDelete(): Promise<void> {
  deleting.value = true
  try {
    await deleteComment(props.comment.id)
    confirmDelete.value = false
    toast.success('Comment deleted.')
    emit('refresh')
  } catch (cause) {
    toast.error('Could not delete the comment. Please try again.')
    if (import.meta.env.DEV) console.warn(cause)
  } finally {
    deleting.value = false
  }
}

function onReply(): void {
  emit('reply', props.comment)
}
</script>

<template>
  <div :class="depth > 0 ? 'ml-2 border-l border-line pl-3 sm:ml-3 sm:pl-4' : ''">
    <div class="py-2.5">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <UserBadge :nickname="comment.authorNickname" />
        <time class="text-xs text-muted" :datetime="comment.createdAt">
          {{ formatRelative(comment.createdAt) }}
        </time>
        <span
          v-if="isTopLevel && reactionText"
          class="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-strong"
        >
          {{ reactionText }}
        </span>
      </div>

      <div v-if="comment.isDeleted" class="mt-1.5 text-sm text-muted italic" role="status">
        Comment deleted.
      </div>

      <template v-else>
        <div v-if="editing" class="mt-2 space-y-2">
          <MarkdownEditor
            ref="editorRef"
            v-model="draft"
            :min-length="1"
            :max-length="1000"
            aria-label="Edit comment body"
            :autofocus="true"
          />
          <div v-if="isTopLevel" class="max-w-xs">
            <label :for="`edit-reaction-${comment.id}`" class="field-label text-xs">Reaction</label>
            <select :id="`edit-reaction-${comment.id}`" v-model="draftReaction" class="input">
              <option value="">No reaction label</option>
              <option v-for="option in REACTION_LABELS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>
          <ErrorNotice v-if="error" :error="error" />
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" :disabled="pending" @click="cancelEdit">
              Cancel
            </button>
            <button
              type="button"
              class="btn-primary"
              :disabled="pending || draft.trim().length < 1 || draft.trim().length > 1000"
              @click="saveEdit"
            >
              {{ pending ? 'Saving…' : 'Save' }}
            </button>
          </div>
        </div>

        <div v-else class="mt-1.5">
          <MarkdownBody :source="comment.body" empty-text="No comment body." />
        </div>

        <div v-if="!editing" class="mt-1.5 flex flex-wrap items-center gap-1">
          <button v-if="canInteract" type="button" class="btn-ghost btn-sm gap-1" @click="onReply">
            <Reply :size="13" aria-hidden="true" /> Reply
          </button>
          <template v-if="isOwn">
            <button type="button" class="btn-ghost btn-sm gap-1" @click="beginEdit">
              <Pencil :size="13" aria-hidden="true" /> Edit
            </button>
            <button
              type="button"
              class="btn-ghost btn-sm gap-1 text-danger hover:text-danger"
              @click="confirmDelete = true"
            >
              <Trash2 :size="13" aria-hidden="true" /> Delete
            </button>
          </template>
          <button
            v-else-if="canInteract && !comment.isDeleted"
            type="button"
            class="btn-ghost btn-sm gap-1"
            @click="emit('report', comment.id)"
          >
            <Flag :size="13" aria-hidden="true" /> Report
          </button>
        </div>
      </template>
    </div>

    <div v-if="comment.replies.length" class="space-y-0.5">
      <CommentNode
        v-for="reply in comment.replies"
        :key="reply.id"
        :comment="reply"
        :can-interact="canInteract"
        :current-username="currentUsername"
        :depth="depth + 1"
        @refresh="emit('refresh')"
        @reply="(target) => emit('reply', target)"
        @report="(id) => emit('report', id)"
      />
    </div>

    <ConfirmDialog
      :open="confirmDelete"
      title="Delete this comment?"
      description="The comment will be removed. Replies will remain visible."
      confirm-label="Delete comment"
      :danger="true"
      :pending="deleting"
      @update:open="confirmDelete = $event"
      @confirm="onDelete"
    />
  </div>
</template>
