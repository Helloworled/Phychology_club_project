/**
 * PostgreSQL row mappers.
 *
 * Database columns use snake_case; the service works with camelCase domain
 * objects. Timestamps come back from `pg` as JavaScript Date instances.
 */
import { createCommunityPgRepositories } from './communityPg.js';

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    username: row.username,
    email: row.email,
    emailVerified: row.email_verified,
    passwordHash: row.password_hash,
    accountType: row.account_type,
    extraInfo: row.extra_info,
  };
}

function mapRefreshToken(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    userId: row.user_id,
    expirationDate: row.expiration_date,
    absoluteExpirationDate: row.absolute_expiration_date,
    tokenHash: row.token_hash,
    extraInfo: row.extra_info,
  };
}

function mapVerificationCode(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    userId: row.user_id,
    purpose: row.purpose,
    expirationDate: row.expiration_date,
    codeHash: row.code_hash,
    attemptCount: row.attempt_count,
    extraInfo: row.extra_info,
  };
}

function mapAccountDeletion(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    userId: row.user_id,
    scheduledDeletionDate: row.scheduled_deletion_date,
    keepPosts: row.keep_posts,
    extraInfo: row.extra_info,
  };
}

function mapNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    userId: row.user_id,
    type: row.type,
    title: row.title,
    body: row.body,
    priority: row.priority,
    readAt: row.read_at,
    deletedAt: row.deleted_at,
    extraInfo: row.extra_info,
  };
}

/**
 * Create repository objects bound to a shared `pg` Pool.
 *
 * Repositories are the only layer that knows about SQL. The service layer
 * receives plain domain objects and never builds queries directly.
 */
export function createPgRepositories(pool) {
  const users = {
    async create(user) {
      const { rows } = await pool.query(
        `INSERT INTO users
           (id, creation_date, username, email, email_verified, password_hash, account_type, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          user.id,
          user.creationDate,
          user.username,
          user.email,
          user.emailVerified,
          user.passwordHash,
          user.accountType,
          user.extraInfo ?? null,
        ],
      );
      return mapUser(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
      return mapUser(rows[0]);
    },

    async findByEmail(email, accountType) {
      const { rows } = await pool.query(
        'SELECT * FROM users WHERE lower(email) = lower($1) AND account_type = $2',
        [email, accountType],
      );
      return mapUser(rows[0]);
    },

    // Email is unique per account type, so this can return a regular and an
    // admin account for the same address. Used by login account selection.
    async findAllByEmail(email) {
      const { rows } = await pool.query(
        'SELECT * FROM users WHERE lower(email) = lower($1) ORDER BY account_type',
        [email],
      );
      return rows.map(mapUser);
    },

    async findByUsername(username) {
      const { rows } = await pool.query('SELECT * FROM users WHERE lower(username) = lower($1)', [username]);
      return mapUser(rows[0]);
    },

    async usernameExists(username) {
      const { rowCount } = await pool.query('SELECT 1 FROM users WHERE lower(username) = lower($1)', [username]);
      return rowCount > 0;
    },

    async emailExists(email, accountType) {
      const { rowCount } = await pool.query(
        'SELECT 1 FROM users WHERE lower(email) = lower($1) AND account_type = $2',
        [email, accountType],
      );
      return rowCount > 0;
    },

    // Paginated admin listing. Ids are UUIDv7, so id ordering is stable and
    // roughly chronological; `afterId` is the decoded opaque cursor.
    async list({ q = null, accountType = null, afterId = null, limit = 20 } = {}) {
      const conditions = [];
      const params = [];

      if (q) {
        params.push(`%${String(q).toLowerCase()}%`);
        conditions.push(`(lower(username) LIKE $${params.length} OR lower(email) LIKE $${params.length})`);
      }
      if (accountType) {
        params.push(accountType);
        conditions.push(`account_type = $${params.length}`);
      }
      if (afterId) {
        params.push(afterId);
        conditions.push(`id > $${params.length}::uuid`);
      }

      params.push(limit);
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await pool.query(
        `SELECT * FROM users ${where} ORDER BY id ASC LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapUser);
    },

    async setEmailVerified(id) {
      const { rows } = await pool.query(
        'UPDATE users SET email_verified = true WHERE id = $1 RETURNING *',
        [id],
      );
      return mapUser(rows[0]);
    },

    async updatePasswordHash(id, passwordHash) {
      const { rows } = await pool.query(
        'UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING *',
        [id, passwordHash],
      );
      return mapUser(rows[0]);
    },

    async deleteById(id) {
      await pool.query('DELETE FROM users WHERE id = $1', [id]);
    },
  };

  const refreshTokens = {
    async create(token) {
      const { rows } = await pool.query(
        `INSERT INTO refresh_tokens
           (id, creation_date, user_id, expiration_date, absolute_expiration_date, token_hash, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          token.id,
          token.creationDate,
          token.userId,
          token.expirationDate,
          token.absoluteExpirationDate,
          token.tokenHash,
          token.extraInfo ?? null,
        ],
      );
      return mapRefreshToken(rows[0]);
    },

    async findByTokenHash(tokenHash) {
      const { rows } = await pool.query('SELECT * FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);
      return mapRefreshToken(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM refresh_tokens WHERE id = $1', [id]);
      return mapRefreshToken(rows[0]);
    },

    async updateExpiration(id, expirationDate) {
      const { rows } = await pool.query(
        'UPDATE refresh_tokens SET expiration_date = $2 WHERE id = $1 RETURNING *',
        [id, expirationDate],
      );
      return mapRefreshToken(rows[0]);
    },

    async deleteById(id) {
      await pool.query('DELETE FROM refresh_tokens WHERE id = $1', [id]);
    },

    async deleteByTokenHash(tokenHash) {
      await pool.query('DELETE FROM refresh_tokens WHERE token_hash = $1', [tokenHash]);
    },

    async deleteByUserId(userId) {
      await pool.query('DELETE FROM refresh_tokens WHERE user_id = $1', [userId]);
    },

    async count() {
      const { rows } = await pool.query('SELECT count(*)::int AS count FROM refresh_tokens');
      return rows[0] ? rows[0].count : 0;
    },
  };

  const verificationCodes = {
    async upsert(code) {
      const { rows } = await pool.query(
        `INSERT INTO verification_codes
           (id, creation_date, user_id, purpose, expiration_date, code_hash, attempt_count, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id, purpose) DO UPDATE SET
           creation_date = EXCLUDED.creation_date,
           expiration_date = EXCLUDED.expiration_date,
           code_hash = EXCLUDED.code_hash,
           attempt_count = EXCLUDED.attempt_count,
           extra_info = EXCLUDED.extra_info
         RETURNING *`,
        [
          code.id,
          code.creationDate,
          code.userId,
          code.purpose,
          code.expirationDate,
          code.codeHash,
          code.attemptCount,
          code.extraInfo ?? null,
        ],
      );
      return mapVerificationCode(rows[0]);
    },

    async findByUserAndPurpose(userId, purpose) {
      const { rows } = await pool.query(
        'SELECT * FROM verification_codes WHERE user_id = $1 AND purpose = $2',
        [userId, purpose],
      );
      return mapVerificationCode(rows[0]);
    },

    async updateAttempts(id, attemptCount) {
      const { rows } = await pool.query(
        'UPDATE verification_codes SET attempt_count = $2 WHERE id = $1 RETURNING *',
        [id, attemptCount],
      );
      return mapVerificationCode(rows[0]);
    },

    async deleteById(id) {
      await pool.query('DELETE FROM verification_codes WHERE id = $1', [id]);
    },

    async deleteByUserAndPurpose(userId, purpose) {
      await pool.query('DELETE FROM verification_codes WHERE user_id = $1 AND purpose = $2', [userId, purpose]);
    },

    async deleteByUserId(userId) {
      await pool.query('DELETE FROM verification_codes WHERE user_id = $1', [userId]);
    },
  };

  const accountDeletions = {
    async create(deletion) {
      const { rows } = await pool.query(
        `INSERT INTO account_deletions
           (id, creation_date, user_id, scheduled_deletion_date, keep_posts, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          deletion.id,
          deletion.creationDate,
          deletion.userId,
          deletion.scheduledDeletionDate,
          deletion.keepPosts,
          deletion.extraInfo ?? null,
        ],
      );
      return mapAccountDeletion(rows[0]);
    },

    async findByUserId(userId) {
      const { rows } = await pool.query('SELECT * FROM account_deletions WHERE user_id = $1', [userId]);
      return mapAccountDeletion(rows[0]);
    },

    async findDue(now) {
      const { rows } = await pool.query(
        'SELECT * FROM account_deletions WHERE scheduled_deletion_date <= $1 ORDER BY scheduled_deletion_date',
        [now],
      );
      return rows.map(mapAccountDeletion);
    },

    async deleteById(id) {
      await pool.query('DELETE FROM account_deletions WHERE id = $1', [id]);
    },

    async deleteByUserId(userId) {
      await pool.query('DELETE FROM account_deletions WHERE user_id = $1', [userId]);
    },
  };

  const notifications = {
    async create(notification) {
      const { rows } = await pool.query(
        `INSERT INTO notifications
           (id, creation_date, user_id, type, title, body, priority, read_at, deleted_at, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          notification.id,
          notification.creationDate,
          notification.userId,
          notification.type,
          notification.title ?? null,
          notification.body,
          notification.priority,
          notification.readAt ?? null,
          notification.deletedAt ?? null,
          notification.extraInfo ?? null,
        ],
      );
      return mapNotification(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM notifications WHERE id = $1', [id]);
      return mapNotification(rows[0]);
    },

    // Newest-first listing. `after` is the decoded composite
    // (creation_date, id) cursor used for stable keyset pagination.
    async listByUser({
      userId,
      unreadOnly = false,
      includeDeleted = false,
      type = null,
      priority = null,
      after = null,
      limit = 20,
    } = {}) {
      const conditions = ['user_id = $1'];
      const params = [userId];

      if (!includeDeleted) conditions.push('deleted_at IS NULL');
      if (unreadOnly) conditions.push('read_at IS NULL');
      if (type) {
        params.push(type);
        conditions.push(`type = $${params.length}`);
      }
      if (priority) {
        params.push(priority);
        conditions.push(`priority = $${params.length}`);
      }
      if (after) {
        params.push(after.createdAt);
        const createdAtIndex = params.length;
        params.push(after.id);
        conditions.push(`(creation_date, id) < ($${createdAtIndex}::timestamptz, $${params.length}::uuid)`);
      }

      params.push(limit);
      const { rows } = await pool.query(
        `SELECT * FROM notifications
          WHERE ${conditions.join(' AND ')}
          ORDER BY creation_date DESC, id DESC
          LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapNotification);
    },

    async countUnread(userId) {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS count
           FROM notifications
          WHERE user_id = $1 AND read_at IS NULL AND deleted_at IS NULL`,
        [userId],
      );
      return rows[0] ? rows[0].count : 0;
    },

    async setReadAt(id, readAt) {
      const { rows } = await pool.query(
        'UPDATE notifications SET read_at = $2 WHERE id = $1 RETURNING *',
        [id, readAt],
      );
      return mapNotification(rows[0]);
    },

    async markAllRead(userId, readAt) {
      const { rowCount } = await pool.query(
        `UPDATE notifications
            SET read_at = $2
          WHERE user_id = $1 AND read_at IS NULL AND deleted_at IS NULL`,
        [userId, readAt],
      );
      return rowCount;
    },

    async softDelete(id, deletedAt) {
      const { rows } = await pool.query(
        `UPDATE notifications
            SET deleted_at = $2
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING *`,
        [id, deletedAt],
      );
      return mapNotification(rows[0]);
    },

    async purgeDeletedBefore(cutoff) {
      const { rowCount } = await pool.query(
        'DELETE FROM notifications WHERE deleted_at IS NOT NULL AND deleted_at < $1',
        [cutoff],
      );
      return rowCount;
    },
  };

  const community = createCommunityPgRepositories(pool);

  return {
    users,
    refreshTokens,
    verificationCodes,
    accountDeletions,
    notifications,
    ...community,
  };
}
