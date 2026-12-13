<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { getMyPost, createPost, updatePost } from '@/api/treeHollow'
import type { PostUpdatePayload, PostVisibility, TreeHollowPost } from '@/api/types'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import FormField from '@/components/FormField.vue'
import TagInput from '@/components/TagInput.vue'
import MarkdownEditor from '@/components/editor/MarkdownEditor.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import LoadingState from '@/components/LoadingState.vue'

const route = useRoute()
const router = useRouter()

const editing = computed(() => route.name === 'tree-hollow-edit')
const postId = computed(() => String(route.params.postId ?? ''))
const pageTitle = computed(() => (editing.value ? 'Edit post' : 'New post'))
useDocumentTitle(pageTitle)

const loading = ref(false)
const loadError = ref<unknown>(null)
const original = ref<TreeHollowPost | null>(null)

const title = ref('')
const body = ref('')
const visibility = ref<PostVisibility>('public')
const tags = ref<string[]>([])
const clientErrors = ref<Record<string, string>>({})
const bodyLength = computed(() => body.value.trim().length)

const { pending, error, submit, clearError } = useSubmit()

onMounted(async () => {
  if (!editing.value) return
  loading.value = true
  try {
    const post = await getMyPost(postId.value)
    original.value = post
    title.value = post.title ?? ''
    body.value = post.body
    visibility.value = post.visibility
    tags.value = post.tags.map((tag) => tag.name)
  } catch (cause) {
    loadError.value = cause
  } finally {
    loading.value = false
  }
})

function validate(): boolean {
  const next: Record<string, string> = {}
  const trimmedTitle = title.value.trim()
  if (trimmedTitle.length > 250) next.title = 'Title must be 250 characters or fewer.'
  const bodyLength = body.value.trim().length
  if (bodyLength < 10) next.body = 'The body must be at least 10 characters.'
  if (bodyLength > 1000) next.body = 'The body must be 1,000 characters or fewer.'
  clientErrors.value = next
  return Object.keys(next).length === 0
}

function detailTarget(post: { id: string; visibility: PostVisibility }) {
  return post.visibility === 'private'
    ? { name: 'my-post-detail', params: { postId: post.id } }
    : { name: 'tree-hollow-detail', params: { postId: post.id } }
}

function fieldError(name: string): string | undefined {
  return clientErrors.value[name] ?? error.value?.fieldError(name)
}

async function onSubmit(): Promise<void> {
  clearError()
  if (!validate()) return

  const trimmedTitle = title.value.trim()
  const trimmedBody = body.value.trim()

  if (editing.value && original.value) {
    const payload: PostUpdatePayload = {}
    if ((trimmedTitle || null) !== original.value.title) payload.title = trimmedTitle || null
    if (trimmedBody !== original.value.body) payload.body = trimmedBody
    if (visibility.value !== original.value.visibility) payload.visibility = visibility.value
    const originalTags = original.value.tags.map((tag) => tag.name)
    if (tags.value.join('\u0000') !== originalTags.join('\u0000')) payload.tags = tags.value
    if (Object.keys(payload).length === 0) {
      toast.info('No changes to save.')
      return
    }

    const result = await submit(() => updatePost(postId.value, payload))
    if (!result.ok) return
    toast.success('Post updated.')
    await router.push(
      detailTarget({
        ...original.value,
        visibility: visibility.value,
      }),
    )
    return
  }

  const result = await submit(() =>
    createPost({
      title: trimmedTitle || null,
      body: trimmedBody,
      visibility: visibility.value,
      tags: tags.value.length ? tags.value : undefined,
    }),
  )
  if (!result.ok) return
  toast.success('Post created.')
  await router.push(detailTarget(result.value))
}
</script>

<template>
  <div class="page-narrow">
    <h1 class="text-2xl font-semibold tracking-tight">{{ pageTitle }}</h1>
    <p class="mt-1 text-sm text-muted">
      Posts are written in Markdown. Keep it kind and specific; there is no rush.
    </p>

    <LoadingState v-if="loading" class="mt-6" :rows="2" />
    <ErrorNotice v-else-if="loadError" class="mt-6" :error="loadError">
      <RouterLink :to="{ name: 'my-posts' }" class="link text-xs">Back to my posts</RouterLink>
    </ErrorNotice>

    <form v-else class="mt-6 space-y-5" @submit.prevent="onSubmit">
      <FormField
        label="Title"
        for-id="post-title"
        hint="Optional, up to 250 characters."
        :error="fieldError('title')"
      >
        <input
          id="post-title"
          v-model="title"
          type="text"
          class="input"
          maxlength="250"
          :disabled="pending"
          placeholder="Give your post a short title"
        />
      </FormField>

      <FormField
        label="Body"
        required
        hint="Required, 10–1,000 characters of Markdown."
        :error="fieldError('body')"
      >
        <MarkdownEditor
          v-model="body"
          :min-length="10"
          :max-length="1000"
          :disabled="pending"
          aria-label="Post body"
          placeholder="What would you like to share?"
        />
      </FormField>

      <fieldset>
        <legend class="field-label">Visibility</legend>
        <div class="flex flex-col gap-2 sm:flex-row">
          <label
            class="flex flex-1 cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3 py-2.5 text-sm hover:bg-surface-2"
            :class="visibility === 'public' ? 'border-accent bg-accent-soft/30' : ''"
          >
            <input
              v-model="visibility"
              type="radio"
              value="public"
              class="mt-0.5"
              :disabled="pending"
            />
            <span>
              <span class="block font-medium">Public</span>
              <span class="block text-xs text-muted">Anyone can read and reply.</span>
            </span>
          </label>
          <label
            class="flex flex-1 cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3 py-2.5 text-sm hover:bg-surface-2"
            :class="visibility === 'private' ? 'border-accent bg-accent-soft/30' : ''"
          >
            <input
              v-model="visibility"
              type="radio"
              value="private"
              class="mt-0.5"
              :disabled="pending"
            />
            <span>
              <span class="block font-medium">Private</span>
              <span class="block text-xs text-muted">Only you can read it and its comments.</span>
            </span>
          </label>
        </div>
      </fieldset>

      <FormField label="Tags" hint="Optional, up to 15 tags.">
        <TagInput v-model="tags" :max="15" :disabled="pending" />
      </FormField>

      <ErrorNotice v-if="error" :error="error" />

      <div class="flex items-center justify-end gap-2">
        <RouterLink
          :to="editing && original ? detailTarget(original) : { name: 'tree-hollow' }"
          class="btn-secondary"
        >
          Cancel
        </RouterLink>
        <button
          type="submit"
          class="btn-primary"
          :disabled="pending || bodyLength < 10 || bodyLength > 1000"
        >
          {{ pending ? 'Saving…' : editing ? 'Save changes' : 'Create post' }}
        </button>
      </div>
    </form>
  </div>
</template>
