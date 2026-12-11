import { v7 as uuidv7 } from 'uuid';
import { decodeCursor, encodeCursor } from '../lib/cursor.js';
import { errors } from '../lib/errors.js';
import { toDeletionRequest, toPublicUser } from '../lib/serializers.js';
import { createAccountRecord } from './accountFactory.js';

/**
 * Admin-only user management.
 *
 * Admin accounts are created directly (email pre-verified) by another admin.
 * Regular accounts keep using their own self-service deletion request flow;
 * an admin can inspect and revert that pending request, or delete an admin.
 */
export function createAdminService({ config, repos, clock = () => new Date(), generateId = uuidv7 }) {
  const { users, accountDeletions } = repos;

  return {
    /**
     * List users for administration, filtered by search text and account type.
     * Fetches one extra row to determine whether another page exists.
     */
    async listUsers({ q, accountType, cursor, limit = 20 } = {}) {
      const afterId = decodeCursor(cursor);
      const rows = await users.list({
        q: q || null,
        accountType: accountType || null,
        afterId,
        limit: limit + 1,
      });

      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore && items.length > 0 ? encodeCursor(items[items.length - 1].id) : null;

      return { items: items.map(toPublicUser), nextCursor };
    },

    /**
     * Create an admin account. Admin-created accounts are pre-verified so they
     * can log in immediately; no verification email is sent.
     */
    async createAdmin({ email, password, username } = {}) {
      const user = await createAccountRecord({
        users,
        config,
        email,
        password,
        username,
        accountType: 'admin',
        emailVerified: true,
        generateId,
        now: clock(),
      });

      return toPublicUser(user);
    },

    /** Return a regular user's pending deletion request. */
    async getDeletionRequest({ userId } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();

      const deletion = await accountDeletions.findByUserId(user.id);
      if (!deletion) throw errors.noDeletionRequest();

      return toDeletionRequest(deletion);
    },

    /**
     * Revert a pending deletion before its scheduled time, making the account
     * active again. Refresh tokens and codes were already deleted when the
     * request was made, so the user must log in again.
     */
    async revertDeletionRequest({ userId } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();

      const deletion = await accountDeletions.findByUserId(user.id);
      if (!deletion) throw errors.noDeletionRequest();
      if (clock().getTime() >= new Date(deletion.scheduledDeletionDate).getTime()) {
        throw errors.deletionNotReversible();
      }

      await accountDeletions.deleteById(deletion.id);
    },

    /**
     * Permanently delete another admin account. Regular accounts are rejected
     * here (they use the deletion-request flow), and an admin cannot delete
     * their own account.
     */
    async deleteAdmin({ requesterId, userId } = {}) {
      const target = await users.findById(userId);
      if (!target) throw errors.userNotFound();
      if (target.id === requesterId) throw errors.cannotDeleteSelf();
      if (target.accountType !== 'admin') throw errors.forbidden('Only admin accounts can be deleted here.');

      await users.deleteById(target.id);
    },
  };
}
