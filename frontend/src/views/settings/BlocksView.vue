<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import { Ban, UserPlus } from 'lucide-vue-next'
import { createBlock, deleteBlock, listBlocks } from '@/api/blocks'
import type { UserBlock } from '@/api/types'
import { useCursorList } from '@/composables/useCursorList'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { formatDate } from '@/utils/format'
import { vAutoAnimate } from '@/directives/autoAnimate'
import FormField from '@/components/FormField.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import PaginationMore from '@/components/PaginationMore.vue'

useDocumentTitle('Blocked users')

const username = ref('')
const form = useSubmit()

const list = useCursorList<UserBlock>((cursor) => listBlocks({ cursor, limit: 20 }))

onMounted(() => {
  void list.load(true)
})

async function onAdd(): Promise<void> {
  const value = username.value.trim()
  if (!value) return
  const result = await form.submit(() => createBlock(value))
  if (!result.ok) return
  username.value = ''
  toast.success('User blocked. Their posts will be hidden from your feed.')
  await list.reset()
}

async function onRemove(block: UserBlock): Promise<void> {
  try {
    await deleteBlock(block.username)
    list.remove((item) => item.username === block.username)
    toast.success('Block removed.')
  } catch {
    toast.error('Could not remove the block.')
  }
}
</script>

<template>
  <div class="page-narrow">
    <h1 class="text-2xl font-semibold tracking-tight">Blocked users</h1>
    <p class="mt-1 text-sm text-muted">
      Blocks are private filters. They hide a user’s posts from your personalized Tree Hollow feed
      and bottle pickups. The blocked user is not notified or restricted.
    </p>

    <form class="card mt-5 p-4" @submit.prevent="onAdd">
      <FormField
        label="Block a user by username"
        for-id="block-username"
        hint="Usernames are globally unique."
      >
        <div class="flex gap-2">
          <input
            id="block-username"
            v-model="username"
            type="text"
            class="input"
            placeholder="username"
            autocomplete="off"
            :disabled="form.pending.value"
          />
          <button
            type="submit"
            class="btn-primary shrink-0 gap-1.5"
            :disabled="form.pending.value || !username.trim()"
          >
            <UserPlus :size="15" aria-hidden="true" />
            {{ form.pending.value ? 'Blocking…' : 'Block' }}
          </button>
        </div>
      </FormField>
      <ErrorNotice v-if="form.error.value" class="mt-2" :error="form.error.value" />
    </form>

    <div class="mt-5">
      <LoadingState v-if="list.loading.value && list.items.value.length === 0" :rows="2" />
      <ErrorNotice v-else-if="list.error.value" :error="list.error.value">
        <button type="button" class="link text-xs" @click="list.reset()">Retry</button>
      </ErrorNotice>
      <EmptyState
        v-else-if="list.items.value.length === 0"
        title="No blocked users"
        description="Users you block will appear here."
      >
        <template #icon><Ban :size="18" aria-hidden="true" /></template>
      </EmptyState>

      <ul v-else v-auto-animate class="card divide-y divide-line">
        <li
          v-for="block in list.items.value"
          :key="block.username"
          class="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div>
            <p class="text-sm font-medium">{{ block.username }}</p>
            <p class="text-xs text-muted">Blocked {{ formatDate(block.blockedAt) }}</p>
          </div>
          <button type="button" class="btn-secondary btn-sm" @click="onRemove(block)">
            Remove
          </button>
        </li>
      </ul>

      <PaginationMore
        v-if="list.items.value.length > 0"
        :has-more="list.hasMore.value"
        :loading="list.loading.value"
        @load="list.load()"
      />
    </div>
  </div>
</template>
