<script setup lang="ts">
import { computed } from 'vue'
import { Bell, Megaphone, TriangleAlert } from 'lucide-vue-next'
import type { AppNotification } from '@/api/types'
import { formatRelative, notificationTypeLabel, priorityLabel } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    notification: AppNotification
    showActions?: boolean
  }>(),
  { showActions: true },
)

const emit = defineEmits<{
  'toggle-read': [isRead: boolean]
  delete: []
}>()

const icon = computed(() => {
  if (props.notification.type === 'admin_message') return Megaphone
  if (props.notification.type === 'error' || props.notification.type === 'warning') {
    return TriangleAlert
  }
  return Bell
})

const accentClass = computed(() => {
  switch (props.notification.type) {
    case 'error':
      return 'text-danger'
    case 'warning':
      return 'text-warning'
    case 'admin_message':
      return 'text-accent-strong'
    default:
      return 'text-accent'
  }
})
</script>

<template>
  <article
    class="rounded-xl border p-3.5 transition-colors"
    :class="notification.isRead ? 'border-line bg-surface' : 'border-accent/35 bg-accent-soft/25'"
  >
    <div class="flex items-start gap-3">
      <component
        :is="icon"
        :size="17"
        class="mt-0.5 shrink-0"
        :class="accentClass"
        aria-hidden="true"
      />
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="chip">{{ notificationTypeLabel(notification.type) }}</span>
          <span class="chip" :class="notification.priority === 'high' ? 'text-danger' : ''">
            {{ priorityLabel(notification.priority) }} priority
          </span>
          <span
            v-if="!notification.isRead"
            class="inline-block size-2 rounded-full bg-accent"
            aria-label="Unread"
          />
        </div>
        <h3 v-if="notification.title" class="mt-1.5 text-sm font-semibold text-ink">
          {{ notification.title }}
        </h3>
        <p class="mt-1 whitespace-pre-wrap break-words text-sm text-ink/90">
          {{ notification.body }}
        </p>
        <time class="mt-1.5 block text-xs text-muted" :datetime="notification.createdAt">
          {{ formatRelative(notification.createdAt) }}
        </time>
      </div>
    </div>

    <div v-if="showActions" class="mt-2.5 flex justify-end gap-1">
      <button
        type="button"
        class="btn-ghost btn-sm"
        @click="emit('toggle-read', !notification.isRead)"
      >
        {{ notification.isRead ? 'Mark unread' : 'Mark read' }}
      </button>
      <button
        type="button"
        class="btn-ghost btn-sm text-danger hover:text-danger"
        @click="emit('delete')"
      >
        Delete
      </button>
    </div>
  </article>
</template>
