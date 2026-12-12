import { describe, expect, it } from 'vitest';
import { runDeletionWorker } from '../src/services/deletionWorker.js';

function createStubPool(dueRows) {
  const queries = [];

  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('FROM account_deletions')) {
        return { rows: dueRows, rowCount: dueRows.length };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {
      queries.push({ sql: 'RELEASE' });
    },
  };

  return {
    queries,
    async connect() {
      return client;
    },
  };
}

describe('deletion worker', () => {
  it('deletes blog content when keepPosts is false, soft-deletes comments, then removes the account', async () => {
    const pool = createStubPool([{ id: 'deletion-1', user_id: 'user-1', keep_posts: false }]);

    const processed = await runDeletionWorker({ pool, now: () => new Date('2026-12-20T00:00:00.000Z') });

    expect(processed).toBe(1);
    const statements = pool.queries.map((entry) => entry.sql);
    expect(statements).toContain('BEGIN');
    expect(statements).toContain('COMMIT');
    expect(statements.some((sql) => sql.startsWith('DELETE FROM tree_hollow_posts'))).toBe(true);
    expect(statements.some((sql) => sql.startsWith('DELETE FROM bottles'))).toBe(true);
    expect(
      statements.some((sql) => sql.includes('UPDATE bottle_comments SET deleted_at')),
    ).toBe(true);
    expect(
      statements.some((sql) => sql.includes('UPDATE tree_hollow_comments SET deleted_at')),
    ).toBe(true);
    expect(statements.some((sql) => sql.startsWith('DELETE FROM users'))).toBe(true);
  });

  it('keeps posts when keepPosts is true but still deletes the account', async () => {
    const pool = createStubPool([{ id: 'deletion-2', user_id: 'user-2', keep_posts: true }]);

    const processed = await runDeletionWorker({ pool });

    expect(processed).toBe(1);
    const statements = pool.queries.map((entry) => entry.sql);
    expect(statements.some((sql) => sql.startsWith('DELETE FROM tree_hollow_posts'))).toBe(false);
    expect(statements.some((sql) => sql.startsWith('DELETE FROM bottles'))).toBe(false);
    expect(statements.some((sql) => sql.startsWith('DELETE FROM users'))).toBe(true);
  });

  it('does nothing when no deletion is due', async () => {
    const pool = createStubPool([]);
    const processed = await runDeletionWorker({ pool });

    expect(processed).toBe(0);
    const statements = pool.queries.map((entry) => entry.sql);
    expect(statements).toContain('BEGIN');
    expect(statements).toContain('COMMIT');
    expect(statements.some((sql) => sql.startsWith('DELETE FROM users'))).toBe(false);
  });
});
