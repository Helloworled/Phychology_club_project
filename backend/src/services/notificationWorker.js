/**
 * Permanently delete soft-deleted notifications past the retention period.
 *
 * The purge is a single idempotent statement backed by the partial index on
 * `deleted_at`. A failed run is logged by the caller and retried on the next
 * tick; it never affects active notifications.
 */
export async function runNotificationPurgeWorker({
  pool,
  retentionDays = 30,
  now = () => new Date(),
}) {
  const days = Number(retentionDays);
  const safeDays = Number.isFinite(days) && days > 0 ? days : 30;
  const cutoff = new Date(now().getTime() - safeDays * 24 * 60 * 60 * 1000);

  const { rowCount } = await pool.query(
    'DELETE FROM notifications WHERE deleted_at IS NOT NULL AND deleted_at < $1',
    [cutoff],
  );

  return rowCount ?? 0;
}
