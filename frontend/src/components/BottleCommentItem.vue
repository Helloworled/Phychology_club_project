<script setup lang="ts">
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { Flag, Pencil, Trash2 } from 'lucide-vue-next'
import { deleteBottleComment, updateBottleComment } from '@/api/bottles'
import type { BottleComment } from '@/api/types'
import { formatRelative } from '@/utils/format'
import { useSubmit } from '@/composables/useSubmit'
import MarkdownBody from './MarkdownBody.vue'
import MarkdownEditor from './editor/MarkdownEditor.vue'
import ErrorNotice from './ErrorNotice.vue'
import ConfirmDialog from './ConfirmDialog.vue'

const props = withDefaults(
  defineProps<{
    comment: BottleComment
    canInteract?: boolean
  }>(),
  { canInteract: false },
)

const emit = defineEmits<{
  changed: []
  report: [commentId: string]
}>()

const editing = ref(false)
const draft = ref('')
const confirmDelete = ref(false)
const deleting = ref(false)
const editorRef = ref<{ flush?: () => void } | null>(null)
const { pending, error, submit } = useSubmit()

function beginEdit(): void {
  draft.value = props.comment.body
  editing.value = true
}

function cancelEdit(): void {
  editing.value = false
}

async function saveEdit(): Promise<void> {
  editorRef.value?.flush?.()
  const body = draft.value.trim()
  if (body.length < 1) return
  const result = await submit(() => updateBottleComment(props.comment.id, body))
  if (result.ok) {
    editing.value = false
    toast.success('Comment updated.')
    emit('changed')
  }
}

async function onDelete(): Promise<void> {
  deleting.value = true
  try {
    await deleteBottleComment(props.comment.id)
    confirmDelete.value = false
    toast.success('Comment deleted.')
    emit('changed')
  } catch {
    toast.error('Could not delete the comment. Please try again.')
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <article class="py-3">
    <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span v-if="comment.isOwn" class="chip-accent">You</span>
      <span v-else class="chip">Anonymous</span>
      <time :datetime="comment.createdAt">{{ formatRelative(comment.createdAt) }}</time>
    </div>

    <div v-if="editing" class="mt-2 space-y-2">
      <MarkdownEditor
        ref="editorRef"
        v-model="draft"
        :min-length="1"
        :max-length="1000"
        aria-label="Edit bottle comment"
        autofocus
      />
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

    <template v-else>
      <div class="mt-1.5">
        <MarkdownBody :source="comment.body" />
      </div>
      <div class="mt-1.5 flex flex-wrap items-center gap-1">
        <template v-if="comment.isOwn">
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
          v-else-if="canInteract"
          type="button"
          class="btn-ghost btn-sm gap-1"
          @click="emit('report', comment.id)"
        >
          <Flag :size="13" aria-hidden="true" /> Report
        </button>
      </div>
    </template>

    <ConfirmDialog
      :open="confirmDelete"
      title="Delete this comment?"
      description="The comment will be removed. You cannot comment on this bottle again."
      confirm-label="Delete comment"
      :danger="true"
      :pending="deleting"
      @update:open="confirmDelete = $event"
      @confirm="onDelete"
    />
  </article>
</template>
