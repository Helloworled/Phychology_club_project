import { describe, expect, it } from 'vitest';
import { runNotificationPurgeWorker } from '../src/services/notificationWorker.js';

function createStubPool(rowCount) {
  const queries = [];
  return {
    queries,
    async query(sql, params) {
      queries.push({ sql, params });
      return { rows: [], rowCount };
    },
  };
}

describe('notification purge worker', () => {
  it('deletes notifications soft-deleted before the retention cutoff', async () => {
    const pool = createStubPool(2);
    const now = new Date('2026-12-31T00:00:00.000Z');

    const processed = await runNotificationPurgeWorker({ pool, retentionDays: 30, now: () => now });

    expect(processed).toBe(2);
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].sql).toContain('DELETE FROM notifications');
    expect(pool.queries[0].sql).toContain('deleted_at IS NOT NULL');
    expect(pool.queries[0].params).toHaveLength(1);
    expect(pool.queries[0].params[0]).toEqual(new Date('2026-12-01T00:00:00.000Z'));
  });

  it('falls back to a 30-day retention when the configured value is invalid', async () => {
    const pool = createStubPool(0);
    const now = new Date('2026-12-31T00:00:00.000Z');

    await runNotificationPurgeWorker({ pool, retentionDays: 0, now: () => now });

    expect(pool.queries[0].params[0]).toEqual(new Date('2026-12-01T00:00:00.000Z'));
  });
});
