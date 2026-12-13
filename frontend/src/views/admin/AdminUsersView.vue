<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { Plus, Search, Users } from 'lucide-vue-next'
import { createAdminUser, listUsers } from '@/api/admin'
import type { AccountType, User } from '@/api/types'
import { useCursorList } from '@/composables/useCursorList'
import { accountTypeLabel, formatDate } from '@/utils/format'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PaginationMore from '@/components/PaginationMore.vue'

const q = ref('')
const accountType = ref<'all' | AccountType>('all')

const list = useCursorList<User>((cursor) =>
  listUsers({
    q: q.value.trim() || undefined,
    accountType: accountType.value === 'all' ? undefined : accountType.value,
    cursor,
    limit: 20,
  }),
)

const createOpen = ref(false)
const email = ref('')
const password = ref('')
const username = ref('')
const createPending = ref(false)
const createError = ref<unknown>(null)

const debouncedReset = useDebounceFn(() => {
  void list.reset()
}, 350)

onMounted(() => {
  void list.load(true)
})

watch(q, () => debouncedReset())
watch(accountType, () => {
  void list.reset()
})

function userDetailTarget(user: User) {
  return {
    name: 'admin-user-detail',
    params: { userId: user.id },
    query: { username: user.username },
  }
}

async function onCreate(): Promise<void> {
  createPending.value = true
  createError.value = null
  try {
    await createAdminUser({
      email: email.value.trim(),
      password: password.value,
      username: username.value.trim() || undefined,
    })
    toast.success('Admin account created.')
    email.value = ''
    password.value = ''
    username.value = ''
    createOpen.value = false
    await list.reset()
  } catch (cause) {
    createError.value = cause
  } finally {
    createPending.value = false
  }
}
</script>

<template>
  <div>
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold tracking-tight">Users</h2>
        <p class="mt-1 text-sm text-muted">Search and administer accounts.</p>
      </div>
      <button type="button" class="btn-secondary gap-1.5" @click="createOpen = !createOpen">
        <Plus :size="16" aria-hidden="true" />
        {{ createOpen ? 'Close' : 'Create admin' }}
      </button>
    </div>

    <form v-if="createOpen" class="card mt-4 space-y-3 p-4" @submit.prevent="onCreate">
      <h3 class="text-sm font-semibold">New admin account</h3>
      <div class="grid gap-3 sm:grid-cols-3">
        <FormField label="Email" for-id="admin-email" required>
          <input id="admin-email" v-model="email" type="email" class="input" required />
        </FormField>
        <FormField label="Password" for-id="admin-password" required hint="12–128 characters.">
          <input
            id="admin-password"
            v-model="password"
            type="password"
            class="input"
            autocomplete="new-password"
            required
          />
        </FormField>
        <FormField label="Username" for-id="admin-username" hint="Optional.">
          <input id="admin-username" v-model="username" type="text" class="input" />
        </FormField>
      </div>
      <ErrorNotice v-if="createError" :error="createError" />
      <div class="flex justify-end">
        <button type="submit" class="btn-primary" :disabled="createPending || password.length < 12">
          {{ createPending ? 'Creating…' : 'Create admin' }}
        </button>
      </div>
    </form>

    <div class="card mt-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
      <div class="flex-1">
        <label for="admin-user-q" class="field-label">Search</label>
        <div class="relative">
          <Search
            :size="16"
            class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            id="admin-user-q"
            v-model="q"
            type="search"
            class="input pl-9"
            placeholder="Username or email"
          />
        </div>
      </div>
      <div>
        <label for="admin-user-type" class="field-label">Account type</label>
        <select id="admin-user-type" v-model="accountType" class="input min-w-40">
          <option value="all">All types</option>
          <option value="regular">Regular</option>
          <option value="admin">Admin</option>
        </select>
      </div>
    </div>

    <div class="mt-4">
      <LoadingState v-if="list.loading.value && list.items.value.length === 0" :rows="3" />
      <ErrorNotice v-else-if="list.error.value" :error="list.error.value">
        <button type="button" class="link text-xs" @click="list.reset()">Retry</button>
      </ErrorNotice>
      <EmptyState
        v-else-if="list.items.value.length === 0"
        title="No users found"
        description="Try a different search or account type."
      >
        <template #icon><Users :size="18" aria-hidden="true" /></template>
      </EmptyState>

      <div v-else class="overflow-x-auto">
        <table class="table-base card overflow-hidden">
          <thead>
            <tr>
              <th>Username</th>
              <th>Email</th>
              <th>Type</th>
              <th>Verified</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in list.items.value" :key="user.id">
              <td class="font-medium">{{ user.username }}</td>
              <td class="break-all text-muted">{{ user.email }}</td>
              <td>{{ accountTypeLabel(user.accountType) }}</td>
              <td>{{ user.emailVerified ? 'Yes' : 'No' }}</td>
              <td class="text-muted">{{ formatDate(user.createdAt) }}</td>
              <td class="text-right">
                <RouterLink :to="userDetailTarget(user)" class="btn-secondary btn-sm">
                  Open
                </RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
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
