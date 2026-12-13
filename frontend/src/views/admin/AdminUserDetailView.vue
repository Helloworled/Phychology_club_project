<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { Ban, BellPlus, ShieldAlert, Trash2, UserRound, X } from 'lucide-vue-next'
import * as adminApi from '@/api/admin'
import { ApiError } from '@/api/errors'
import type {
  AccountBan,
  AppNotification,
  DeletionRequest,
  NotificationPriority,
  NotificationType,
  User,
} from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useCursorList } from '@/composables/useCursorList'
import { useSubmit } from '@/composables/useSubmit'
import { accountTypeLabel, formatDateTime } from '@/utils/format'
import { vAutoAnimate } from '@/directives/autoAnimate'
import FormField from '@/components/FormField.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import LoadingState from '@/components/LoadingState.vue'
import EmptyState from '@/components/EmptyState.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import NotificationItem from '@/components/NotificationItem.vue'
import PaginationMore from '@/components/PaginationMore.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const userId = computed(() => String(route.params.userId ?? ''))

const user = ref<User | null>(null)
const userLoading = ref(true)
const userError = ref<unknown>(null)
const userMissing = ref(false)

const deletion = ref<DeletionRequest | null>(null)
const deletionLoading = ref(false)
const deletionError = ref<unknown>(null)

const unreadOnly = ref(false)
const includeDeleted = ref(false)
const notifType = ref<'all' | NotificationType>('all')
const notifPriority = ref<'all' | NotificationPriority>('all')
const notifList = useCursorList<AppNotification>((cursor) =>
  adminApi.listUserNotifications(userId.value, {
    unreadOnly: unreadOnly.value,
    includeDeleted: includeDeleted.value,
    type: notifType.value === 'all' ? undefined : notifType.value,
    priority: notifPriority.value === 'all' ? undefined : notifPriority.value,
    cursor,
    limit: 10,
  }),
)

const notificationForm = useSubmit()
const showNotifyForm = ref(false)
const notifyTitle = ref('')
const notifyBody = ref('')
const notifyPriority = ref<NotificationPriority>('medium')

const banActiveOnly = ref(true)
const banList = useCursorList<AccountBan>((cursor) =>
  adminApi.listBans(userId.value, { activeOnly: banActiveOnly.value, cursor, limit: 10 }),
)
const banForm = useSubmit()
const banReason = ref('')
const banExpiresAt = ref('')

const revertForm = useSubmit()
const deleteForm = useSubmit()
const confirmRevert = ref(false)
const confirmDeleteUser = ref(false)

const canDeleteAdmin = computed(
  () => user.value?.accountType === 'admin' && user.value.id !== auth.user?.id,
)

async function loadUser(): Promise<void> {
  userLoading.value = true
  userError.value = null
  userMissing.value = false
  try {
    const username = typeof route.query.username === 'string' ? route.query.username : ''
    if (username) {
      const page = await adminApi.listUsers({ q: username, limit: 100 })
      user.value = page.items.find((entry) => entry.username === username) ?? null
    } else {
      const page = await adminApi.listUsers({ limit: 100 })
      user.value = page.items.find((entry) => entry.id === userId.value) ?? null
    }
    if (!user.value) {
      userMissing.value = true
      return
    }
    if (user.value.accountType === 'regular') {
      await loadDeletion()
    } else {
      deletion.value = null
    }
    await Promise.all([notifList.reset(), banList.reset()])
  } catch (cause) {
    userError.value = cause
  } finally {
    userLoading.value = false
  }
}

async function loadDeletion(): Promise<void> {
  deletionLoading.value = true
  deletionError.value = null
  try {
    deletion.value = await adminApi.getDeletionRequest(userId.value)
  } catch (cause) {
    if (cause instanceof ApiError && cause.code === 'NO_DELETION_REQUEST') {
      deletion.value = null
    } else {
      deletionError.value = cause
    }
  } finally {
    deletionLoading.value = false
  }
}

onMounted(loadUser)

watch(unreadOnly, () => {
  void notifList.reset()
})
watch(includeDeleted, () => {
  void notifList.reset()
})
watch(notifType, () => {
  void notifList.reset()
})
watch(notifPriority, () => {
  void notifList.reset()
})
watch(banActiveOnly, () => {
  void banList.reset()
})

async function onSendNotification(): Promise<void> {
  const result = await notificationForm.submit(() =>
    adminApi.createUserNotification(userId.value, {
      title: notifyTitle.value.trim() || undefined,
      body: notifyBody.value.trim(),
      priority: notifyPriority.value,
    }),
  )
  if (!result.ok) return
  toast.success('Notification sent.')
  notifyTitle.value = ''
  notifyBody.value = ''
  showNotifyForm.value = false
  await notifList.reset()
}

async function onToggleRead(notification: AppNotification, isRead: boolean): Promise<void> {
  try {
    await adminApi.setNotificationRead(notification.id, isRead)
    notification.isRead = isRead
  } catch {
    toast.error('Could not update the notification.')
  }
}

async function onDeleteNotification(notification: AppNotification): Promise<void> {
  try {
    await adminApi.deleteNotification(notification.id)
    notifList.remove((item) => item.id === notification.id)
    toast.success('Notification deleted.')
  } catch {
    toast.error('Could not delete the notification.')
  }
}

function toIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

async function onCreateBan(): Promise<void> {
  const result = await banForm.submit(() =>
    adminApi.createBan(userId.value, {
      reason: banReason.value.trim() || null,
      expiresAt: toIso(banExpiresAt.value),
    }),
  )
  if (!result.ok) return
  toast.success('Account banned.')
  banReason.value = ''
  banExpiresAt.value = ''
  await banList.reset()
}

async function onRevokeBan(ban: AccountBan): Promise<void> {
  try {
    await adminApi.revokeBan(userId.value, ban.id)
    toast.success('Ban revoked.')
    await banList.reset()
  } catch {
    toast.error('Could not revoke the ban.')
  }
}

async function onRevertDeletion(): Promise<void> {
  const result = await revertForm.submit(() => adminApi.revertDeletionRequest(userId.value))
  if (!result.ok) {
    confirmRevert.value = false
    return
  }
  confirmRevert.value = false
  toast.success('Deletion request reverted.')
  await loadDeletion()
}

async function onDeleteAdmin(): Promise<void> {
  const result = await deleteForm.submit(() => adminApi.deleteAdminUser(userId.value))
  if (!result.ok) {
    confirmDeleteUser.value = false
    return
  }
  toast.success('Admin account deleted.')
  await router.push({ name: 'admin-users' })
}
</script>

<template>
  <div>
    <RouterLink :to="{ name: 'admin-users' }" class="text-xs text-muted hover:text-ink">
      ← Back to users
    </RouterLink>

    <LoadingState v-if="userLoading" class="mt-4" :rows="2" />
    <ErrorNotice v-else-if="userError" class="mt-4" :error="userError">
      <button type="button" class="link text-xs" @click="loadUser">Retry</button>
    </ErrorNotice>
    <ErrorNotice
      v-else-if="userMissing"
      class="mt-4"
      message="This user could not be located in the administration list. Open the user from the users table."
    >
      <RouterLink :to="{ name: 'admin-users' }" class="link text-xs">Back to users</RouterLink>
    </ErrorNotice>

    <template v-else-if="user">
      <div class="card mt-4 p-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <span
              class="grid size-11 place-items-center rounded-full bg-accent-soft text-accent-strong"
            >
              <UserRound :size="20" aria-hidden="true" />
            </span>
            <div>
              <h2 class="text-lg font-semibold tracking-tight">{{ user.username }}</h2>
              <p class="text-xs text-muted">{{ accountTypeLabel(user.accountType) }}</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="chip">{{
              user.emailVerified ? 'Email verified' : 'Email unverified'
            }}</span>
            <button
              v-if="canDeleteAdmin"
              type="button"
              class="btn-ghost btn-sm gap-1 text-danger hover:text-danger"
              @click="confirmDeleteUser = true"
            >
              <Trash2 :size="13" aria-hidden="true" /> Delete admin
            </button>
          </div>
        </div>
        <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs text-muted">User ID</dt>
            <dd class="mt-0.5 font-mono text-xs break-all">{{ user.id }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted">Email</dt>
            <dd class="mt-0.5 break-all">{{ user.email }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted">Created</dt>
            <dd class="mt-0.5">{{ formatDateTime(user.createdAt) }}</dd>
          </div>
        </dl>
        <ErrorNotice v-if="deleteForm.error.value" class="mt-3" :error="deleteForm.error.value" />
      </div>

      <section class="card mt-4 p-4" aria-labelledby="deletion-heading">
        <h3 id="deletion-heading" class="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert :size="16" class="text-warning" aria-hidden="true" /> Deletion request
        </h3>
        <div v-if="deletionLoading" class="mt-2 text-sm text-muted" role="status">Checking…</div>
        <ErrorNotice v-else-if="deletionError" class="mt-2" :error="deletionError" />
        <div v-else-if="deletion" class="mt-2 space-y-2 text-sm">
          <p>Requested {{ formatDateTime(deletion.requestedAt) }}.</p>
          <p>Scheduled for {{ formatDateTime(deletion.scheduledDeletionAt) }}.</p>
          <p class="text-muted">
            Posts: {{ deletion.keepPosts ? 'kept without an author' : 'deleted' }}.
          </p>
          <button type="button" class="btn-secondary btn-sm" @click="confirmRevert = true">
            Revert deletion request
          </button>
          <ErrorNotice v-if="revertForm.error.value" :error="revertForm.error.value" />
        </div>
        <p v-else class="mt-2 text-sm text-muted">No pending deletion request.</p>
      </section>

      <section class="card mt-4 p-4" aria-labelledby="notifications-heading">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 id="notifications-heading" class="text-sm font-semibold">Notifications</h3>
          <button
            type="button"
            class="btn-secondary btn-sm gap-1"
            @click="showNotifyForm = !showNotifyForm"
          >
            <BellPlus :size="14" aria-hidden="true" />
            {{ showNotifyForm ? 'Close' : 'Send message' }}
          </button>
        </div>

        <form
          v-if="showNotifyForm"
          class="mt-3 space-y-2 rounded-lg border border-line p-3"
          @submit.prevent="onSendNotification"
        >
          <FormField label="Title" for-id="admin-notify-title" hint="Optional, 200 characters max.">
            <input
              id="admin-notify-title"
              v-model="notifyTitle"
              type="text"
              maxlength="200"
              class="input"
            />
          </FormField>
          <FormField label="Body" for-id="admin-notify-body" required hint="5,000 characters max.">
            <textarea
              id="admin-notify-body"
              v-model="notifyBody"
              maxlength="5000"
              class="input min-h-[90px]"
              required
            />
          </FormField>
          <FormField label="Priority" for-id="admin-notify-priority">
            <select id="admin-notify-priority" v-model="notifyPriority" class="input max-w-40">
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </FormField>
          <ErrorNotice v-if="notificationForm.error.value" :error="notificationForm.error.value" />
          <div class="flex justify-end">
            <button
              type="submit"
              class="btn-primary btn-sm"
              :disabled="notificationForm.pending.value || !notifyBody.trim()"
            >
              {{ notificationForm.pending.value ? 'Sending…' : 'Send notification' }}
            </button>
          </div>
        </form>

        <div class="mt-3 flex flex-wrap items-end gap-3 text-sm text-muted">
          <label class="flex cursor-pointer items-center gap-2">
            <input v-model="unreadOnly" type="checkbox" class="accent-[var(--accent)]" /> Unread
            only
          </label>
          <label class="flex cursor-pointer items-center gap-2">
            <input v-model="includeDeleted" type="checkbox" class="accent-[var(--accent)]" />
            Include deleted
          </label>
          <div>
            <label for="notif-type" class="sr-only">Notification type</label>
            <select id="notif-type" v-model="notifType" class="input min-w-36">
              <option value="all">All types</option>
              <option value="message">Message</option>
              <option value="warning">Warning</option>
              <option value="error">Error</option>
              <option value="admin_message">Admin message</option>
            </select>
          </div>
          <div>
            <label for="notif-priority" class="sr-only">Notification priority</label>
            <select id="notif-priority" v-model="notifPriority" class="input min-w-32">
              <option value="all">All priorities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        <LoadingState
          v-if="notifList.loading.value && notifList.items.value.length === 0"
          class="mt-3"
          :rows="1"
        />
        <ErrorNotice v-else-if="notifList.error.value" class="mt-3" :error="notifList.error.value">
          <button type="button" class="link text-xs" @click="notifList.reset()">Retry</button>
        </ErrorNotice>
        <EmptyState
          v-else-if="notifList.items.value.length === 0"
          class="mt-3"
          title="No notifications"
          description="This user has no notifications matching these filters."
        />
        <div v-else v-auto-animate class="mt-3 space-y-2">
          <NotificationItem
            v-for="notification in notifList.items.value"
            :key="notification.id"
            :notification="notification"
            @toggle-read="(isRead) => onToggleRead(notification, isRead)"
            @delete="onDeleteNotification(notification)"
          />
        </div>
        <PaginationMore
          v-if="notifList.items.value.length > 0"
          :has-more="notifList.hasMore.value"
          :loading="notifList.loading.value"
          @load="notifList.load()"
        />
      </section>

      <section class="card mt-4 p-4" aria-labelledby="bans-heading">
        <h3 id="bans-heading" class="flex items-center gap-2 text-sm font-semibold">
          <Ban :size="16" class="text-danger" aria-hidden="true" /> Bans
        </h3>

        <form
          class="mt-3 space-y-2 rounded-lg border border-line p-3"
          @submit.prevent="onCreateBan"
        >
          <div class="grid gap-3 sm:grid-cols-2">
            <FormField label="Reason" for-id="ban-reason" hint="Optional.">
              <input
                id="ban-reason"
                v-model="banReason"
                type="text"
                maxlength="500"
                class="input"
              />
            </FormField>
            <FormField
              label="Expires at"
              for-id="ban-expiry"
              hint="Leave empty for a permanent ban."
            >
              <input id="ban-expiry" v-model="banExpiresAt" type="datetime-local" class="input" />
            </FormField>
          </div>
          <ErrorNotice v-if="banForm.error.value" :error="banForm.error.value" />
          <div class="flex justify-end">
            <button type="submit" class="btn-danger btn-sm" :disabled="banForm.pending.value">
              {{ banForm.pending.value ? 'Banning…' : 'Create ban' }}
            </button>
          </div>
        </form>

        <label class="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm text-muted">
          <input v-model="banActiveOnly" type="checkbox" class="accent-[var(--accent)]" /> Active
          only
        </label>

        <LoadingState
          v-if="banList.loading.value && banList.items.value.length === 0"
          class="mt-3"
          :rows="1"
        />
        <ErrorNotice v-else-if="banList.error.value" class="mt-3" :error="banList.error.value">
          <button type="button" class="link text-xs" @click="banList.reset()">Retry</button>
        </ErrorNotice>
        <EmptyState
          v-else-if="banList.items.value.length === 0"
          class="mt-3"
          title="No bans"
          description="No ban records match this filter."
        />
        <ul v-else class="mt-3 divide-y divide-line">
          <li
            v-for="ban in banList.items.value"
            :key="ban.id"
            class="flex flex-wrap items-start justify-between gap-2 py-2.5"
          >
            <div class="text-sm">
              <p class="font-medium">{{ ban.reason || 'No reason recorded' }}</p>
              <p class="mt-0.5 text-xs text-muted">
                Created {{ formatDateTime(ban.createdAt) }}
                ·
                <span v-if="ban.revokedAt">Revoked {{ formatDateTime(ban.revokedAt) }}</span>
                <span v-else-if="ban.expiresAt">Expires {{ formatDateTime(ban.expiresAt) }}</span>
                <span v-else>Permanent</span>
              </p>
            </div>
            <button
              v-if="!ban.revokedAt"
              type="button"
              class="btn-secondary btn-sm gap-1"
              @click="onRevokeBan(ban)"
            >
              <X :size="13" aria-hidden="true" /> Revoke
            </button>
          </li>
        </ul>
        <PaginationMore
          v-if="banList.items.value.length > 0"
          :has-more="banList.hasMore.value"
          :loading="banList.loading.value"
          @load="banList.load()"
        />
      </section>

      <ConfirmDialog
        :open="confirmRevert"
        title="Revert this deletion request?"
        description="The account becomes active again. The user must sign in again because refresh tokens were deleted."
        confirm-label="Revert request"
        :pending="revertForm.pending.value"
        @update:open="confirmRevert = $event"
        @confirm="onRevertDeletion"
      />

      <ConfirmDialog
        :open="confirmDeleteUser"
        title="Delete this admin account?"
        description="The admin account is deleted. You cannot delete your own account."
        confirm-label="Delete admin"
        :danger="true"
        :pending="deleteForm.pending.value"
        @update:open="confirmDeleteUser = $event"
        @confirm="onDeleteAdmin"
      >
        <ErrorNotice v-if="deleteForm.error.value" :error="deleteForm.error.value" />
      </ConfirmDialog>
    </template>
  </div>
</template>
