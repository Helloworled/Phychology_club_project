import { v7 as uuidv7 } from 'uuid';
import { decodeNotificationCursor, encodeNotificationCursor } from '../lib/cursor.js';
import { errors } from '../lib/errors.js';
import { toNotification } from '../lib/serializers.js';

const NOTIFICATION_TYPES = new Set(['error', 'warning', 'message', 'admin_message']);
const INTERNAL_TYPES = new Set(['error', 'warning', 'message']);
const PRIORITIES = new Set(['high', 'medium', 'low']);

/**
 * Internal notification service.
 *
 * Users can only read, mark, and soft-delete their own notifications.
 * Creation is restricted to the internal service-to-service endpoint and to
 * admins (who create `admin_message` notifications for a target user).
 */
export function createNotificationService({
  repos,
  clock = () => new Date(),
  generateId = uuidv7,
}) {
  const { notifications, users, accountDeletions } = repos;

  function validationError(field, issue) {
    return errors.validation('Request validation failed.', [{ field, issue }]);
  }

  function assertType(type, allowed) {
    if (!NOTIFICATION_TYPES.has(type) || !allowed.has(type)) {
      throw validationError('type', 'Invalid notification type.');
    }
  }

  function assertPriority(priority) {
    if (!PRIORITIES.has(priority)) {
      throw validationError('priority', 'Invalid notification priority.');
    }
  }

  /**
   * Shared newest-first listing. Fetches one extra row to determine whether a
   * next page exists, then builds an opaque composite cursor from the last row.
   */
  async function paginate({ userId, unreadOnly, includeDeleted, type, priority, cursor, limit }) {
    const after = decodeNotificationCursor(cursor);
    const rows = await notifications.listByUser({
      userId,
      unreadOnly,
      includeDeleted,
      type: type || null,
      priority: priority || null,
      after,
      limit: limit + 1,
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    const nextCursor = hasMore && last ? encodeNotificationCursor(last.creationDate, last.id) : null;

    return { items: items.map(toNotification), nextCursor };
  }

  async function requireOwnedNotification({ userId, notificationId }) {
    const notification = await notifications.findById(notificationId);
    if (!notification || notification.userId !== userId) {
      throw errors.notificationNotFound();
    }
    return notification;
  }

  async function setRead(notification, isRead) {
    const readAt = isRead ? notification.readAt ?? clock() : null;
    await notifications.setReadAt(notification.id, readAt);
  }

  return {
    // ---------------------------------------------------------------------
    // Regular-user endpoints
    // ---------------------------------------------------------------------

    async listForUser({ userId, unreadOnly = false, cursor, limit = 20 } = {}) {
      return paginate({
        userId,
        unreadOnly,
        includeDeleted: false,
        type: null,
        priority: null,
        cursor,
        limit,
      });
    },

    async unreadCount({ userId } = {}) {
      return { count: await notifications.countUnread(userId) };
    },

    async getForUser({ userId, notificationId } = {}) {
      const notification = await requireOwnedNotification({ userId, notificationId });
      if (notification.deletedAt) throw errors.notificationNotFound();
      return toNotification(notification);
    },

    async setReadForUser({ userId, notificationId, isRead } = {}) {
      const notification = await requireOwnedNotification({ userId, notificationId });
      if (notification.deletedAt) throw errors.notificationNotFound();
      await setRead(notification, isRead);
    },

    async markAllRead({ userId } = {}) {
      await notifications.markAllRead(userId, clock());
    },

    /**
     * Soft-delete a notification owned by the user. The owner check still
     * applies when it is already soft-deleted, so repeated deletes are
     * idempotent (204) while another user's id stays hidden (404).
     */
    async deleteForUser({ userId, notificationId } = {}) {
      const notification = await requireOwnedNotification({ userId, notificationId });
      if (!notification.deletedAt) {
        await notifications.softDelete(notification.id, clock());
      }
    },

    // ---------------------------------------------------------------------
    // Internal service-to-service creation
    // ---------------------------------------------------------------------

    async createInternal({ userId, type, title, body, priority = 'medium' } = {}) {
      assertType(type, INTERNAL_TYPES);
      assertPriority(priority);

      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();
      if (await accountDeletions.findByUserId(user.id)) throw errors.accountPendingDeletion();

      const created = await notifications.create({
        id: generateId(),
        creationDate: clock(),
        userId: user.id,
        type,
        title: title ?? null,
        body,
        priority,
        readAt: null,
        deletedAt: null,
        extraInfo: null,
      });

      return toNotification(created);
    },

    // ---------------------------------------------------------------------
    // Admin endpoints
    // ---------------------------------------------------------------------

    /** Create a forced `admin_message` notification for a stored account. */
    async createAdminMessage({ userId, title, body, priority = 'medium' } = {}) {
      assertPriority(priority);

      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();
      if (await accountDeletions.findByUserId(user.id)) throw errors.accountPendingDeletion();

      const created = await notifications.create({
        id: generateId(),
        creationDate: clock(),
        userId: user.id,
        type: 'admin_message',
        title: title ?? null,
        body,
        priority,
        readAt: null,
        deletedAt: null,
        extraInfo: null,
      });

      return toNotification(created);
    },

    /**
     * List a target user's notifications for administration. Missing users and
     * the config-only dev account (which has no `users` row) return 404.
     * Pending-deletion users may still be inspected.
     */
    async listForAdmin({
      userId,
      unreadOnly = false,
      type,
      priority,
      includeDeleted = false,
      cursor,
      limit = 20,
    } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();

      return paginate({
        userId: user.id,
        unreadOnly,
        includeDeleted,
        type,
        priority,
        cursor,
        limit,
      });
    },

    async getForAdmin({ notificationId, includeDeleted = false } = {}) {
      const notification = await notifications.findById(notificationId);
      if (!notification || (!includeDeleted && notification.deletedAt)) {
        throw errors.notificationNotFound();
      }
      return toNotification(notification);
    },

    async setReadForAdmin({ notificationId, isRead } = {}) {
      const notification = await notifications.findById(notificationId);
      if (!notification || notification.deletedAt) throw errors.notificationNotFound();
      await setRead(notification, isRead);
    },

    /** Soft-delete any notification. Missing ids 404; already-deleted ids 204. */
    async deleteForAdmin({ notificationId } = {}) {
      const notification = await notifications.findById(notificationId);
      if (!notification) throw errors.notificationNotFound();
      if (!notification.deletedAt) {
        await notifications.softDelete(notification.id, clock());
      }
    },
  };
}
