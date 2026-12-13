import { request, withQuery } from './client'
import type { AppNotification, CursorPage, NotificationQuery } from './types'

export function listNotifications(params: NotificationQuery): Promise<CursorPage<AppNotification>> {
  return request<CursorPage<AppNotification>>(
    withQuery('/notifications', {
      unreadOnly: params.unreadOnly,
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export async function getUnreadCount(): Promise<number> {
  const response = await request<{ count: number }>('/notifications/unread-count')
  return response.count
}

export function getNotification(id: string): Promise<AppNotification> {
  return request<AppNotification>(`/notifications/${encodeURIComponent(id)}`)
}

export function setNotificationRead(id: string, isRead: boolean): Promise<void> {
  return request<void>(`/notifications/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ isRead }),
  })
}

export function markAllNotificationsRead(): Promise<void> {
  return request<void>('/notifications/read-all', { method: 'POST' })
}

export function deleteNotification(id: string): Promise<void> {
  return request<void>(`/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
