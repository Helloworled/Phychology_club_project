import { request, withQuery } from './client'
import type {
  AccountBan,
  AdminNotificationPayload,
  AdminNotificationQuery,
  AdminReport,
  AdminReportActionPayload,
  AdminReportQuery,
  AdminUserPayload,
  AdminUserQuery,
  AppNotification,
  BanPayload,
  BanQuery,
  CursorPage,
  DeletionRequest,
  User,
} from './types'

export function listUsers(params: AdminUserQuery = {}): Promise<CursorPage<User>> {
  return request<CursorPage<User>>(
    withQuery('/admin/users', {
      q: params.q,
      accountType: params.accountType,
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function createAdminUser(payload: AdminUserPayload): Promise<User> {
  return request<User>('/admin/users', { method: 'POST', body: JSON.stringify(payload) })
}

export function getDeletionRequest(userId: string): Promise<DeletionRequest> {
  return request<DeletionRequest>(`/admin/users/${encodeURIComponent(userId)}/deletion-request`)
}

export function revertDeletionRequest(userId: string): Promise<void> {
  return request<void>(`/admin/users/${encodeURIComponent(userId)}/deletion-request`, {
    method: 'DELETE',
  })
}

export function deleteAdminUser(userId: string): Promise<void> {
  return request<void>(`/admin/users/${encodeURIComponent(userId)}`, { method: 'DELETE' })
}

export function createUserNotification(
  userId: string,
  payload: AdminNotificationPayload,
): Promise<AppNotification> {
  return request<AppNotification>(`/admin/users/${encodeURIComponent(userId)}/notifications`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function listUserNotifications(
  userId: string,
  params: AdminNotificationQuery = {},
): Promise<CursorPage<AppNotification>> {
  return request<CursorPage<AppNotification>>(
    withQuery(`/admin/users/${encodeURIComponent(userId)}/notifications`, {
      unreadOnly: params.unreadOnly,
      type: params.type,
      priority: params.priority,
      includeDeleted: params.includeDeleted,
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function getNotification(
  notificationId: string,
  includeDeleted = false,
): Promise<AppNotification> {
  return request<AppNotification>(
    withQuery(`/admin/notifications/${encodeURIComponent(notificationId)}`, { includeDeleted }),
  )
}

export function setNotificationRead(notificationId: string, isRead: boolean): Promise<void> {
  return request<void>(`/admin/notifications/${encodeURIComponent(notificationId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ isRead }),
  })
}

export function deleteNotification(notificationId: string): Promise<void> {
  return request<void>(`/admin/notifications/${encodeURIComponent(notificationId)}`, {
    method: 'DELETE',
  })
}

export function listReports(params: AdminReportQuery = {}): Promise<CursorPage<AdminReport>> {
  return request<CursorPage<AdminReport>>(
    withQuery('/admin/reports', {
      status: params.status,
      targetType: params.targetType,
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function getReport(reportId: string): Promise<AdminReport> {
  return request<AdminReport>(`/admin/reports/${encodeURIComponent(reportId)}`)
}

export function handleReport(reportId: string, payload: AdminReportActionPayload): Promise<void> {
  return request<void>(`/admin/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function listBans(userId: string, params: BanQuery = {}): Promise<CursorPage<AccountBan>> {
  return request<CursorPage<AccountBan>>(
    withQuery(`/admin/users/${encodeURIComponent(userId)}/bans`, {
      activeOnly: params.activeOnly,
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function createBan(userId: string, payload: BanPayload): Promise<AccountBan> {
  return request<AccountBan>(`/admin/users/${encodeURIComponent(userId)}/bans`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function revokeBan(userId: string, banId: string): Promise<void> {
  return request<void>(
    `/admin/users/${encodeURIComponent(userId)}/bans/${encodeURIComponent(banId)}`,
    { method: 'DELETE' },
  )
}
