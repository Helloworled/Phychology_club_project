/**
 * In-memory repository implementations.
 *
 * These mirror the PostgreSQL repositories' interface and are used by unit
 * tests so the auth logic can run without a database. Values are cloned on the
 * way in and out to mimic separate database rows.
 */

// Clone a stored record; a missing lookup becomes `null` like the SQL version.
function clone(value) {
  return value === undefined ? null : structuredClone(value);
}

/** Create a fresh set of in-memory repositories backed by Maps. */
export function createMemoryRepositories() {
  const usersById = new Map();
  const refreshTokensById = new Map();
  const verificationCodesByKey = new Map();
  const accountDeletionsByUserId = new Map();

  const users = {
    async create(user) {
      const usernameKey = user.username.toLowerCase();
      for (const existing of usersById.values()) {
        if (existing.username.toLowerCase() === usernameKey) {
          const error = new Error('duplicate username');
          error.code = '23505';
          throw error;
        }
        if (
          existing.accountType === user.accountType &&
          existing.email.toLowerCase() === user.email.toLowerCase()
        ) {
          const error = new Error('duplicate email');
          error.code = '23505';
          throw error;
        }
      }

      const record = {
        id: user.id,
        creationDate: user.creationDate,
        username: user.username,
        email: user.email,
        emailVerified: user.emailVerified,
        passwordHash: user.passwordHash,
        accountType: user.accountType,
        extraInfo: user.extraInfo ?? null,
      };
      usersById.set(record.id, record);
      return clone(record);
    },

    async findById(id) {
      return clone(usersById.get(id));
    },

    async findByEmail(email, accountType) {
      const key = email.toLowerCase();
      for (const user of usersById.values()) {
        if (user.accountType === accountType && user.email.toLowerCase() === key) {
          return clone(user);
        }
      }
      return null;
    },

    // Email is unique per account type, so this can return a regular and an
    // admin account for the same address. Used by login account selection.
    async findAllByEmail(email) {
      const key = email.toLowerCase();
      const matches = [];
      for (const user of usersById.values()) {
        if (user.email.toLowerCase() === key) matches.push(clone(user));
      }
      matches.sort((a, b) => a.accountType.localeCompare(b.accountType));
      return matches;
    },

    async findByUsername(username) {
      const key = username.toLowerCase();
      for (const user of usersById.values()) {
        if (user.username.toLowerCase() === key) {
          return clone(user);
        }
      }
      return null;
    },

    async usernameExists(username) {
      const key = username.toLowerCase();
      for (const user of usersById.values()) {
        if (user.username.toLowerCase() === key) return true;
      }
      return false;
    },

    async emailExists(email, accountType) {
      const key = email.toLowerCase();
      for (const user of usersById.values()) {
        if (user.accountType === accountType && user.email.toLowerCase() === key) return true;
      }
      return false;
    },

    // Paginated admin listing, mirroring the PostgreSQL implementation.
    async list({ q = null, accountType = null, afterId = null, limit = 20 } = {}) {
      const search = q ? String(q).toLowerCase() : null;
      const rows = [];

      for (const user of usersById.values()) {
        if (
          search &&
          !user.username.toLowerCase().includes(search) &&
          !user.email.toLowerCase().includes(search)
        ) {
          continue;
        }
        if (accountType && user.accountType !== accountType) continue;
        if (afterId && user.id <= afterId) continue;
        rows.push(user);
      }

      rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return rows.slice(0, limit).map(clone);
    },

    async setEmailVerified(id) {
      const user = usersById.get(id);
      if (!user) return null;
      user.emailVerified = true;
      return clone(user);
    },

    async updatePasswordHash(id, passwordHash) {
      const user = usersById.get(id);
      if (!user) return null;
      user.passwordHash = passwordHash;
      return clone(user);
    },

    async deleteById(id) {
      usersById.delete(id);
    },
  };

  const refreshTokens = {
    async create(token) {
      const record = {
        id: token.id,
        creationDate: token.creationDate,
        userId: token.userId,
        expirationDate: token.expirationDate,
        absoluteExpirationDate: token.absoluteExpirationDate,
        tokenHash: token.tokenHash,
        extraInfo: token.extraInfo ?? null,
      };
      refreshTokensById.set(record.id, record);
      return clone(record);
    },

    async findByTokenHash(tokenHash) {
      for (const token of refreshTokensById.values()) {
        if (token.tokenHash === tokenHash) return clone(token);
      }
      return null;
    },

    async findById(id) {
      return clone(refreshTokensById.get(id));
    },

    async updateExpiration(id, expirationDate) {
      const token = refreshTokensById.get(id);
      if (!token) return null;
      token.expirationDate = expirationDate;
      return clone(token);
    },

    async deleteById(id) {
      refreshTokensById.delete(id);
    },

    async deleteByTokenHash(tokenHash) {
      for (const [id, token] of refreshTokensById) {
        if (token.tokenHash === tokenHash) refreshTokensById.delete(id);
      }
    },

    async deleteByUserId(userId) {
      for (const [id, token] of refreshTokensById) {
        if (token.userId === userId) refreshTokensById.delete(id);
      }
    },

    async count() {
      return refreshTokensById.size;
    },
  };

  const verificationCodes = {
    async upsert(code) {
      const key = `${code.userId}:${code.purpose}`;
      const record = {
        id: code.id,
        creationDate: code.creationDate,
        userId: code.userId,
        purpose: code.purpose,
        expirationDate: code.expirationDate,
        codeHash: code.codeHash,
        attemptCount: code.attemptCount,
        extraInfo: code.extraInfo ?? null,
      };
      verificationCodesByKey.set(key, record);
      return clone(record);
    },

    async findByUserAndPurpose(userId, purpose) {
      return clone(verificationCodesByKey.get(`${userId}:${purpose}`));
    },

    async updateAttempts(id, attemptCount) {
      for (const code of verificationCodesByKey.values()) {
        if (code.id === id) {
          code.attemptCount = attemptCount;
          return clone(code);
        }
      }
      return null;
    },

    async deleteById(id) {
      for (const [key, code] of verificationCodesByKey) {
        if (code.id === id) verificationCodesByKey.delete(key);
      }
    },

    async deleteByUserAndPurpose(userId, purpose) {
      verificationCodesByKey.delete(`${userId}:${purpose}`);
    },

    async deleteByUserId(userId) {
      for (const [key, code] of verificationCodesByKey) {
        if (code.userId === userId) verificationCodesByKey.delete(key);
      }
    },

    async count() {
      return verificationCodesByKey.size;
    },
  };

  const accountDeletions = {
    async create(deletion) {
      const record = {
        id: deletion.id,
        creationDate: deletion.creationDate,
        userId: deletion.userId,
        scheduledDeletionDate: deletion.scheduledDeletionDate,
        keepPosts: deletion.keepPosts,
        extraInfo: deletion.extraInfo ?? null,
      };
      accountDeletionsByUserId.set(deletion.userId, record);
      return clone(record);
    },

    async findByUserId(userId) {
      return clone(accountDeletionsByUserId.get(userId));
    },

    async findDue(now) {
      const due = [];
      for (const deletion of accountDeletionsByUserId.values()) {
        if (new Date(deletion.scheduledDeletionDate).getTime() <= now.getTime()) {
          due.push(clone(deletion));
        }
      }
      return due;
    },

    async deleteById(id) {
      for (const [userId, deletion] of accountDeletionsByUserId) {
        if (deletion.id === id) accountDeletionsByUserId.delete(userId);
      }
    },

    async deleteByUserId(userId) {
      accountDeletionsByUserId.delete(userId);
    },
  };

  return { users, refreshTokens, verificationCodes, accountDeletions };
}
