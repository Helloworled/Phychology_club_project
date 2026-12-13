import { ref } from 'vue'
import { defineStore } from 'pinia'
import { getUnreadCount } from '@/api/notifications'
import { useAuthStore } from './auth'

export const useNotificationsStore = defineStore('notifications', () => {
  const unreadCount = ref(0)

  function reset(): void {
    unreadCount.value = 0
  }

  async function refresh(): Promise<void> {
    const auth = useAuthStore()
    if (!auth.canUseNotifications) {
      reset()
      return
    }
    try {
      unreadCount.value = await getUnreadCount()
    } catch {
      // The badge is best-effort; never surface errors from a background poll.
      reset()
    }
  }

  function decrement(by = 1): void {
    unreadCount.value = Math.max(0, unreadCount.value - by)
  }

  return { unreadCount, refresh, reset, decrement }
})
