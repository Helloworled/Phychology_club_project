<script setup lang="ts">
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { createComment } from '@/api/treeHollow'
import type { ReactionLabel } from '@/api/types'
import { REACTION_LABELS } from '@/utils/format'
import { useSubmit } from '@/composables/useSubmit'
import MarkdownEditor from './editor/MarkdownEditor.vue'
import ErrorNotice from './ErrorNotice.vue'

const props = withDefaults(
  defineProps<{
    postId: string
    parentCommentId?: string | null
    allowReaction?: boolean
    placeholder?: string
    submitLabel?: string
    cancelable?: boolean
    autofocus?: boolean
  }>(),
  {
    parentCommentId: null,
    allowReaction: false,
    placeholder: 'Write a comment…',
    submitLabel: 'Post comment',
    cancelable: false,
    autofocus: false,
  },
)

const emit = defineEmits<{
  submitted: []
  cancel: []
}>()

const body = ref('')
const reactionLabel = ref<ReactionLabel | ''>('')
const { pending, error, submit } = useSubmit()

async function onSubmit(): Promise<void> {
  const trimmed = body.value.trim()
  if (trimmed.length < 1) return
  if (trimmed.length > 1000) return

  const result = await submit(() =>
    createComment(props.postId, {
      body: trimmed,
      parentCommentId: props.parentCommentId,
      reactionLabel: props.allowReaction && reactionLabel.value ? reactionLabel.value : undefined,
    }),
  )

  if (result.ok) {
    body.value = ''
    reactionLabel.value = ''
    toast.success(props.parentCommentId ? 'Reply posted.' : 'Comment posted.')
    emit('submitted')
  }
}

function onCancel(): void {
  body.value = ''
  emit('cancel')
}
</script>

<template>
  <form class="space-y-2.5" @submit.prevent="onSubmit">
    <MarkdownEditor
      v-model="body"
      :min-length="1"
      :max-length="1000"
      :placeholder="placeholder"
      :autofocus="autofocus"
      :aria-label="parentCommentId ? 'Reply body' : 'Comment body'"
    />

    <div v-if="allowReaction" class="flex flex-col gap-1">
      <label :for="`reaction-${postId}`" class="text-xs font-medium text-muted">
        Reaction <span class="font-normal">(optional, top-level only)</span>
      </label>
      <select :id="`reaction-${postId}`" v-model="reactionLabel" class="input max-w-xs">
        <option value="">No reaction label</option>
        <option v-for="option in REACTION_LABELS" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </div>

    <ErrorNotice v-if="error" :error="error" />

    <div class="flex items-center justify-end gap-2">
      <button
        v-if="cancelable"
        type="button"
        class="btn-ghost"
        :disabled="pending"
        @click="onCancel"
      >
        Cancel
      </button>
      <button
        type="submit"
        class="btn-primary"
        :disabled="pending || body.trim().length < 1 || body.length > 1000"
      >
        {{ pending ? 'Posting…' : submitLabel }}
      </button>
    </div>
  </form>
</template>
