# Notification API bootstrap

## Notification object

```json
{
  "id": "0192f...",
  "type": "message",
  "title": "Title",
  "body": "Body",
  "priority": "medium",
  "isRead": false,
  "createdAt": "2026-12-11T00:00:00Z"
}
```

- `type` is one of `error`, `warning`, `message`, `admin_message`.
- `priority` is one of `high`, `medium`, `low`.
- `isRead` is derived from `read_at`; `readAt`, `deletedAt`, and `extra_info` are not exposed.
- IDs are UUIDv7 strings. Timestamps are RFC 3339 UTC strings.

## Defaults

- `unreadOnly` defaults to `false`.
- `includeDeleted` defaults to `false` and is admin-only.
- `cursor` is omitted for the first page; otherwise it is an opaque cursor.
- `limit` defaults to `20` and has a maximum of `100`.
- `priority` defaults to `medium` on creation.
- New notifications start with `read_at = NULL` and `deleted_at = NULL`.
- `title` is optional, maximum 200 characters.
- `body` is required, maximum 5000 characters.

## Regular user (stage 1)

### GET /notifications

Query parameters:

- `unreadOnly` — boolean, default `false`.
- `cursor` — opaque cursor, optional.
- `limit` — integer, default `20`, maximum `100`.

Returns active notifications for the current user, newest first:

```json
{
  "items": [Notification],
  "nextCursor": "..."
}
```

### GET /notifications/unread-count

Returns the count of active, unread notifications for the current user:

```json
{
  "count": 3
}
```

### GET /notifications/{notificationId}

Returns `200 OK` with one active notification owned by the current user.

- A notification owned by another user returns `404 NOTIFICATION_NOT_FOUND`.
- A soft-deleted notification returns `404 NOTIFICATION_NOT_FOUND`.
- A missing notification returns `404 NOTIFICATION_NOT_FOUND`.

### PATCH /notifications/{notificationId}

Body:

```json
{
  "isRead": true
}
```

- Sets `read_at` when `isRead` is `true`.
- Clears `read_at` when `isRead` is `false`.
- Only active notifications owned by the current user can be updated.
- Non-owner, missing, or soft-deleted notifications return `404 NOTIFICATION_NOT_FOUND`.
- Returns `204 No Content`.

### POST /notifications/read-all

Marks all active, unread notifications for the current user as read.

- Idempotent.
- Returns `204 No Content`.

### DELETE /notifications/{notificationId}

- Soft-deletes the notification by setting `deleted_at`.
- A soft-deleted notification cannot be restored by the user.
- Deleting an already soft-deleted notification returns `204 No Content`.
- Non-owner or missing notification returns `404 NOTIFICATION_NOT_FOUND`.
- Returns `204 No Content` on success.

## Internal (stage 1, not public)

### POST /internal/notifications

Internal service-to-service endpoint. It is not exposed through the public API, public CORS, or user cookies.

Body:

```json
{
  "userId": "0192f...",
  "type": "message",
  "title": "Title",
  "body": "Body",
  "priority": "medium"
}
```

- `type` must be `error`, `warning`, or `message`; `admin_message` is not allowed here.
- `priority` defaults to `medium`.
- `title` is optional; `body` is required.
- Rejects missing, deleted, or pending-deletion recipients.
- Returns `201 Created` with the created `Notification`.

## Admin (stage 2)

### POST /admin/users/{userId}/notifications

Creates an admin notification for one user.

Body:

```json
{
  "title": "Title",
  "body": "Body",
  "priority": "medium"
}
```

- The server forces `type = "admin_message"`.
- The server cannot accept `type`, `read_at`, `deleted_at`, or `creation_date` from the client.
- `priority` defaults to `medium`; `title` is optional; `body` is required.
- The target must be an existing regular or admin account; a missing user returns `404 USER_NOT_FOUND`.
- The dev account has no `users` row and cannot receive a notification.
- A pending-deletion account returns `403 ACCOUNT_PENDING_DELETION`.
- The notification content cannot be edited after creation.
- Returns `201 Created` with the created `Notification`.

### GET /admin/users/{userId}/notifications

Query parameters:

- `unreadOnly` — boolean, default `false`.
- `type` — optional notification type filter.
- `priority` — optional priority filter.
- `includeDeleted` — boolean, default `false`.
- `cursor` — opaque cursor, optional.
- `limit` — integer, default `20`, maximum `100`.

Returns `200 OK` with notifications for the target user, newest first:

```json
{
  "items": [Notification],
  "nextCursor": "..."
}
```

- Soft-deleted notifications are excluded unless `includeDeleted=true`.
- A missing user or dev account returns `404 USER_NOT_FOUND`.
- Pending-deletion users may be viewed by admins but cannot receive new notifications.

### GET /admin/notifications/{notificationId}

Query parameters:

- `includeDeleted` — boolean, default `false`.

Returns `200 OK` with the notification if it exists and is active. With `includeDeleted=true`, it also returns a soft-deleted notification. A missing notification returns `404 NOTIFICATION_NOT_FOUND`.

### PATCH /admin/notifications/{notificationId}

Body:

```json
{
  "isRead": true
}
```

- Marks the notification read or unread for its owner.
- Only active notifications can be updated.
- A soft-deleted notification returns `404 NOTIFICATION_NOT_FOUND`.
- Returns `204 No Content`.

### DELETE /admin/notifications/{notificationId}

- Soft-deletes any notification.
- A soft-deleted notification cannot be restored by the user.
- Deleting an already soft-deleted notification returns `204 No Content`.
- A missing notification returns `404 NOTIFICATION_NOT_FOUND`.
- Returns `204 No Content` on success.

## Behavior

- Non-owner access to a notification returns `404 NOTIFICATION_NOT_FOUND`, not `403`, to avoid IDOR/enumeration.
- User lists and unread counts exclude soft-deleted notifications.
- User single-get returns `404` for soft-deleted notifications.
- Admin access to soft-deleted notifications is explicit through `includeDeleted=true`.
- Marking read sets `read_at`; marking unread clears it.
- `POST /notifications/read-all` is idempotent and only affects active, unread notifications.
- Soft-deleted notifications are permanently purged after the configured retention period.
- No API restores a soft-deleted notification.
- CSRF, rate limits, and `Cache-Control: no-store` follow the existing API conventions.
