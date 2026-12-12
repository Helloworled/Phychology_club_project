/**
 * Permanently delete accounts whose deletion request is due.
 *
 * Runs inside a single transaction and locks due rows with SKIP LOCKED so
 * concurrent workers do not process the same account. Deleting the user row
 * cascades refresh tokens, verification codes, and the deletion request.
 *
 * Community-blog handling:
 * - keepPosts = false: the user's tree-hollow posts and bottles are deleted
 *   (their comments cascade).
 * - keepPosts = true: posts and bottles are retained and orphaned by the
 *   users foreign key's ON DELETE SET NULL.
 * - In both cases the user's comments are soft-deleted first so reply trees
 *   survive and bottle active-comment counters stay accurate.
 */
export async function runDeletionWorker({ pool, now = () => new Date() }) {
  const client = await pool.connect();
  const deletedAt = now();
  let processed = 0;

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT id, user_id, keep_posts
         FROM account_deletions
        WHERE scheduled_deletion_date <= $1
        FOR UPDATE SKIP LOCKED`,
      [deletedAt],
    );

    for (const row of rows) {
      // keep_posts = false: remove the user's posts and bottles; comments on
      // them (including other users' comments) cascade. Reports targeting
      // hard-deleted content are removed with it.
      if (!row.keep_posts) {
        await client.query(
          `DELETE FROM reports
            WHERE (target_type = 'tree_hollow_post' AND target_id IN (
                     SELECT id FROM tree_hollow_posts WHERE user_id = $1))
               OR (target_type = 'bottle' AND target_id IN (
                     SELECT id FROM bottles WHERE user_id = $1))
               OR (target_type = 'tree_hollow_comment' AND target_id IN (
                     SELECT id FROM tree_hollow_comments
                      WHERE post_id IN (SELECT id FROM tree_hollow_posts WHERE user_id = $1)))
               OR (target_type = 'bottle_comment' AND target_id IN (
                     SELECT id FROM bottle_comments
                      WHERE bottle_id IN (SELECT id FROM bottles WHERE user_id = $1)))`,
          [row.user_id],
        );
        await client.query('DELETE FROM tree_hollow_posts WHERE user_id = $1', [row.user_id]);
        await client.query('DELETE FROM bottles WHERE user_id = $1', [row.user_id]);
      }

      // Decrement bottle counters for the user's still-active bottle comments
      // before soft-deleting them.
      await client.query(
        `UPDATE bottles b
            SET active_comment_count = GREATEST(b.active_comment_count - s.cnt, 0)
           FROM (
             SELECT bottle_id, count(*)::int AS cnt
               FROM bottle_comments
              WHERE user_id = $1 AND deleted_at IS NULL
              GROUP BY bottle_id
           ) s
          WHERE b.id = s.bottle_id`,
        [row.user_id],
      );

      // The user's own comments on other users' content are always soft-deleted.
      await client.query(
        'UPDATE bottle_comments SET deleted_at = $2 WHERE user_id = $1 AND deleted_at IS NULL',
        [row.user_id, deletedAt],
      );
      await client.query(
        'UPDATE tree_hollow_comments SET deleted_at = $2 WHERE user_id = $1 AND deleted_at IS NULL',
        [row.user_id, deletedAt],
      );

      // Removing the user cascades tokens/codes/deletion rows. The foreign
      // keys orphan retained posts/bottles and null out comment authors.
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
