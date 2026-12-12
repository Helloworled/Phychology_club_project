/**
 * Shared serializers for user-facing API objects.
 */

/** Normalize an email for storage and case-insensitive comparison. */
export function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

/** Convert a stored user into the public API shape (never exposes the hash). */
export function toPublicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    emailVerified: user.emailVerified,
    accountType: user.accountType,
    createdAt: new Date(user.creationDate).toISOString(),
  };
}

/** Convert a stored deletion row into the public DeletionRequest shape. */
export function toDeletionRequest(row) {
  return {
    requestedAt: new Date(row.creationDate).toISOString(),
    scheduledDeletionAt: new Date(row.scheduledDeletionDate).toISOString(),
    keepPosts: row.keepPosts,
  };
}

/**
 * Convert a stored notification into the public API shape.
 * `readAt`, `deletedAt`, and `extra_info` are internal and never exposed.
 */
export function toNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title ?? null,
    body: row.body,
    priority: row.priority,
    isRead: row.readAt !== null && row.readAt !== undefined,
    createdAt: new Date(row.creationDate).toISOString(),
  };
}
