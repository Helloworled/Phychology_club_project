<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { Bell, CheckCheck } from 'lucide-vue-next'
import {
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  setNotificationRead,
} from '@/api/notifications'
import type { AppNotification } from '@/api/types'
import { useNotificationsStore } from '@/stores/notifications'
import { useCursorList } from '@/composables/useCursorList'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import NotificationItem from '@/components/NotificationItem.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import PaginationMore from '@/components/PaginationMore.vue'
import { vAutoAnimate } from '@/directives/autoAnimate'

useDocumentTitle('Notifications')

const store = useNotificationsStore()
const unreadOnly = ref(false)
const markingAll = ref(false)

const list = useCursorList<AppNotification>((cursor) =>
  listNotifications({ unreadOnly: unreadOnly.value, cursor, limit: 20 }),
)

async function load(): Promise<void> {
  await list.load(true)
  await store.refresh()
}

onMounted(load)

watch(unreadOnly, () => {
  void load()
})

async function onToggleRead(notification: AppNotification, isRead: boolean): Promise<void> {
  try {
    await setNotificationRead(notification.id, isRead)
    notification.isRead = isRead
    if (unreadOnly.value && isRead) {
      list.remove((item) => item.id === notification.id)
    }
    await store.refresh()
  } catch {
    toast.error('Could not update the notification.')
  }
}

async function onDelete(notification: AppNotification): Promise<void> {
  try {
    await deleteNotification(notification.id)
    list.remove((item) => item.id === notification.id)
    await store.refresh()
    toast.success('Notification deleted.')
  } catch {
    toast.error('Could not delete the notification.')
  }
}

async function onMarkAll(): Promise<void> {
  markingAll.value = true
  try {
    await markAllNotificationsRead()
    for (const item of list.items.value) item.isRead = true
    await store.refresh()
    toast.success('All notifications marked as read.')
  } catch {
    toast.error('Could not mark notifications as read.')
  } finally {
    markingAll.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p class="mt-1 text-sm text-muted">Messages, warnings, and admin notes for your account.</p>
      </div>
      <button
        type="button"
        class="btn-secondary gap-1.5"
        :disabled="markingAll || store.unreadCount === 0"
        @click="onMarkAll"
      >
        <CheckCheck :size="16" aria-hidden="true" />
        {{ markingAll ? 'Marking…' : 'Mark all read' }}
      </button>
    </div>

    <label class="mt-4 flex w-fit cursor-pointer items-center gap-2 text-sm text-muted">
      <input v-model="unreadOnly" type="checkbox" class="accent-[var(--accent)]" />
      Unread only
    </label>

    <div class="mt-5">
      <LoadingState v-if="list.loading.value && list.items.value.length === 0" :rows="3" />
      <ErrorNotice v-else-if="list.error.value" :error="list.error.value">
        <button type="button" class="link text-xs" @click="load">Retry</button>
      </ErrorNotice>
      <EmptyState
        v-else-if="list.items.value.length === 0"
        :title="unreadOnly ? 'No unread notifications' : 'No notifications yet'"
        description="You’ll see account updates and moderator messages here."
      >
        <template #icon><Bell :size="18" aria-hidden="true" /></template>
      </EmptyState>

      <div v-else v-auto-animate class="space-y-2">
        <NotificationItem
          v-for="notification in list.items.value"
          :key="notification.id"
          :notification="notification"
          @toggle-read="(isRead) => onToggleRead(notification, isRead)"
          @delete="onDelete(notification)"
        />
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
