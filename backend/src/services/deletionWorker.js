/**
 * Permanently delete accounts whose deletion request is due.
 *
 * Runs inside a single transaction and locks due rows with SKIP LOCKED so
 * concurrent workers do not process the same account. Deleting the user row
 * cascades refresh tokens, verification codes, and the deletion request, and
 * orphans retained posts via the posts foreign key.
 */
export async function runDeletionWorker({ pool, now = () => new Date() }) {
  const client = await pool.connect();
  let processed = 0;

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT id, user_id, keep_posts
         FROM account_deletions
        WHERE scheduled_deletion_date <= $1
        FOR UPDATE SKIP LOCKED`,
      [now()],
    );

    for (const row of rows) {
      // keep_posts = false: remove the user's posts (and cascaded comments).
      if (!row.keep_posts) {
        await client.query('DELETE FROM posts WHERE user_id = $1', [row.user_id]);
      }

      // Always remove the user's comments on other people's posts.
      await client.query('DELETE FROM comments WHERE user_id = $1', [row.user_id]);

      // Removing the user cascades tokens/codes/deletion rows. For retained
      // posts, the ON DELETE SET NULL foreign key orphans them.
      await client.query('DELETE FROM users WHERE id = $1', [row.user_id]);
      processed += 1;
    }

    await client.query('COMMIT');
    return processed;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
