<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { createBottle, getBottle, updateBottle } from '@/api/bottles'
import type { Bottle, BottleOpenFor, BottleUpdatePayload } from '@/api/types'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import FormField from '@/components/FormField.vue'
import TagInput from '@/components/TagInput.vue'
import MarkdownEditor from '@/components/editor/MarkdownEditor.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import LoadingState from '@/components/LoadingState.vue'

const route = useRoute()
const router = useRouter()

const editing = computed(() => route.name === 'bottle-edit')
const bottleId = computed(() => String(route.params.bottleId ?? ''))
const pageTitle = computed(() => (editing.value ? 'Edit bottle' : 'Release a bottle'))
useDocumentTitle(pageTitle)

const loading = ref(false)
const loadError = ref<unknown>(null)
const original = ref<Bottle | null>(null)
const notOwn = ref(false)

const body = ref('')
const tags = ref<string[]>([])
const openFor = ref<BottleOpenFor>('7d')
const openForTouched = ref(false)
const clientErrors = ref<Record<string, string>>({})
const bodyLength = computed(() => body.value.trim().length)

const { pending, error, submit, clearError } = useSubmit()

const openForOptions: { value: BottleOpenFor; label: string }[] = [
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
]

const editsRemaining = computed(() =>
  original.value?.editsRemaining !== null && original.value?.editsRemaining !== undefined
    ? original.value.editsRemaining
    : null,
)

const editBlocked = computed(
  () => editing.value && editsRemaining.value !== null && editsRemaining.value <= 0,
)

onMounted(async () => {
  if (!editing.value) return
  loading.value = true
  try {
    const bottle = await getBottle(bottleId.value)
    original.value = bottle
    if (!bottle.isOwn) {
      notOwn.value = true
      return
    }
    body.value = bottle.body
    tags.value = bottle.tags.map((tag) => tag.name)
  } catch (cause) {
    loadError.value = cause
  } finally {
    loading.value = false
  }
})

function validate(): boolean {
  const length = body.value.trim().length
  const next: Record<string, string> = {}
  if (length < 10) next.body = 'The bottle body must be at least 10 characters.'
  if (length > 1000) next.body = 'The bottle body must be 1,000 characters or fewer.'
  clientErrors.value = next
  return Object.keys(next).length === 0
}

function fieldError(name: string): string | undefined {
  return clientErrors.value[name] ?? error.value?.fieldError(name)
}

function onOpenForChange(): void {
  openForTouched.value = true
}

async function onSubmit(): Promise<void> {
  clearError()
  if (!validate() || editBlocked.value) return
  const trimmed = body.value.trim()

  if (editing.value && original.value) {
    const payload: BottleUpdatePayload = {}
    if (trimmed !== original.value.body) payload.body = trimmed
    const originalTags = original.value.tags.map((tag) => tag.name)
    if (tags.value.join('\u0000') !== originalTags.join('\u0000')) payload.tags = tags.value
    if (openForTouched.value) payload.openFor = openFor.value
    if (Object.keys(payload).length === 0) {
      toast.info('No changes to save.')
      return
    }

    const result = await submit(() => updateBottle(bottleId.value, payload))
    if (!result.ok) return
    toast.success('Bottle updated.')
    await router.push({ name: 'bottle-detail', params: { bottleId: bottleId.value } })
    return
  }

  const result = await submit(() =>
    createBottle({
      body: trimmed,
      tags: tags.value.length ? tags.value : undefined,
      openFor: openFor.value,
    }),
  )
  if (!result.ok) return
  toast.success('Bottle released.')
  await router.push({ name: 'bottle-detail', params: { bottleId: result.value.id } })
}
</script>

<template>
  <div class="page-narrow">
    <h1 class="text-2xl font-semibold tracking-tight">{{ pageTitle }}</h1>
    <p class="mt-1 text-sm text-muted">
      Bottles are anonymous. The author is never shown, and each reader can comment once.
    </p>

    <LoadingState v-if="loading" class="mt-6" :rows="2" />
    <ErrorNotice v-else-if="loadError" class="mt-6" :error="loadError">
      <RouterLink :to="{ name: 'bottles' }" class="link text-xs">Back to bottles</RouterLink>
    </ErrorNotice>
    <ErrorNotice v-else-if="notOwn" class="mt-6" message="You can only edit your own bottles.">
      <RouterLink :to="{ name: 'bottles' }" class="link text-xs">Back to bottles</RouterLink>
    </ErrorNotice>

    <template v-else>
      <div v-if="editing && editsRemaining !== null" class="mt-4 flex flex-wrap items-center gap-2">
        <span class="chip" :class="editsRemaining <= 1 ? 'text-warning' : ''">
          {{ editsRemaining }} {{ editsRemaining === 1 ? 'edit' : 'edits' }} remaining
        </span>
        <span class="text-xs text-muted"
          >Every save, including a duration change, uses one edit.</span
        >
      </div>

      <div
        v-if="editBlocked"
        class="mt-4 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm text-warning"
        role="status"
      >
        This bottle has reached its edit limit. You can still read and delete it.
      </div>

      <form class="mt-6 space-y-5" @submit.prevent="onSubmit">
        <FormField
          label="Bottle note"
          required
          hint="Required, 10–1,000 characters of Markdown."
          :error="fieldError('body')"
        >
          <MarkdownEditor
            v-model="body"
            :min-length="10"
            :max-length="1000"
            :disabled="pending || editBlocked"
            aria-label="Bottle body"
            placeholder="What would you like to send out?"
          />
        </FormField>

        <FormField label="Tags" hint="Optional, up to 15 tags.">
          <TagInput v-model="tags" :max="15" :disabled="pending || editBlocked" />
        </FormField>

        <FormField
          label="Stay open for"
          for-id="bottle-open-for"
          :hint="
            editing
              ? 'Changing this resets the open time from now and uses an edit.'
              : 'Close after this many days.'
          "
        >
          <select
            id="bottle-open-for"
            v-model="openFor"
            class="input max-w-xs"
            :disabled="pending || editBlocked"
            @change="onOpenForChange"
          >
            <option v-for="option in openForOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </FormField>

        <ErrorNotice v-if="error" :error="error" />

        <div class="flex items-center justify-end gap-2">
          <RouterLink
            :to="editing ? { name: 'bottle-detail', params: { bottleId } } : { name: 'bottles' }"
            class="btn-secondary"
          >
            Cancel
          </RouterLink>
          <button
            type="submit"
            class="btn-primary"
            :disabled="pending || editBlocked || bodyLength < 10 || bodyLength > 1000"
          >
            {{ pending ? 'Saving…' : editing ? 'Save changes' : 'Release bottle' }}
          </button>
        </div>
      </form>
    </template>
  </div>
</template>
