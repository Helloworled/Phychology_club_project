/**
 * PostgreSQL community-blog repositories.
 *
 * Repositories are the only layer that knows SQL. The community service works
 * with the camelCase domain objects returned by these mappers.
 */

function mapTag(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    name: row.name,
    extraInfo: row.extra_info,
  };
}

function mapPost(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    lastModifiedDate: row.last_modified_date,
    userId: row.user_id,
    title: row.title,
    body: row.body,
    visibility: row.visibility,
    deletedAt: row.deleted_at,
    extraInfo: row.extra_info,
    authorNickname: row.author_nickname ?? null,
    tags: [],
  };
}

function mapComment(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    lastModifiedDate: row.last_modified_date,
    userId: row.user_id,
    postId: row.post_id,
    parentCommentId: row.parent_comment_id,
    reactionLabel: row.reaction_label,
    body: row.body,
    deletedAt: row.deleted_at,
    extraInfo: row.extra_info,
    authorNickname: row.author_nickname ?? null,
  };
}

function mapBottle(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    lastModifiedDate: row.last_modified_date,
    userId: row.user_id,
    body: row.body,
    openUntil: row.open_until,
    editCount: row.edit_count,
    activeCommentCount: row.active_comment_count,
    deletedAt: row.deleted_at,
    extraInfo: row.extra_info,
    tags: [],
  };
}

function mapBottleComment(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    lastModifiedDate: row.last_modified_date,
    userId: row.user_id,
    bottleId: row.bottle_id,
    body: row.body,
    deletedAt: row.deleted_at,
    extraInfo: row.extra_info,
  };
}

function mapReport(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    reporterId: row.reporter_id,
    targetType: row.target_type,
    targetId: row.target_id,
    reasonId: row.reason_id,
    details: row.details,
    status: row.status,
    resolution: row.resolution,
    handledBy: row.handled_by,
    handledAt: row.handled_at,
    extraInfo: row.extra_info,
    reasonCode: row.reason_code ?? null,
    reasonDisplayName: row.reason_display_name ?? null,
    reasonDescription: row.reason_description ?? null,
  };
}

function mapReportReason(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    code: row.code,
    displayName: row.display_name,
    description: row.description,
    isActive: row.is_active,
    sortOrder: row.sort_order,
    extraInfo: row.extra_info,
  };
}

function mapUserBlock(row) {
  if (!row) return null;
  return {
    blockerId: row.blocker_id,
    blockedId: row.blocked_id,
    creationDate: row.creation_date,
    username: row.username ?? null,
  };
}

function mapAccountBan(row) {
  if (!row) return null;
  return {
    id: row.id,
    creationDate: row.creation_date,
    userId: row.user_id,
    reason: row.reason,
    createdBy: row.created_by,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    revokedBy: row.revoked_by,
    extraInfo: row.extra_info,
  };
}

function pickColumns(patch, mapping) {
  const columns = [];
  const values = [];
  for (const [key, column] of Object.entries(mapping)) {
    if (patch[key] !== undefined) {
      columns.push(`${column} = $${values.length + 2}`);
      values.push(patch[key]);
    }
  }
  return { columns, values };
}

async function attachPostTags(pool, posts) {
  if (posts.length === 0) return posts;
  const ids = posts.map((post) => post.id);
  const { rows } = await pool.query(
    `SELECT pt.post_id, t.id, t.name
       FROM tree_hollow_post_tags pt
       JOIN tags t ON t.id = pt.tag_id
      WHERE pt.post_id = ANY($1::uuid[])
      ORDER BY lower(t.name), t.id`,
    [ids],
  );
  const tagsByPost = new Map();
  for (const row of rows) {
    if (!tagsByPost.has(row.post_id)) tagsByPost.set(row.post_id, []);
    tagsByPost.get(row.post_id).push({ id: row.id, name: row.name });
  }
  for (const post of posts) {
    post.tags = tagsByPost.get(post.id) ?? [];
  }
  return posts;
}

async function attachBottleTags(pool, bottles) {
  if (bottles.length === 0) return bottles;
  const ids = bottles.map((bottle) => bottle.id);
  const { rows } = await pool.query(
    `SELECT bt.bottle_id, t.id, t.name
       FROM bottle_tags bt
       JOIN tags t ON t.id = bt.tag_id
      WHERE bt.bottle_id = ANY($1::uuid[])
      ORDER BY lower(t.name), t.id`,
    [ids],
  );
  const tagsByBottle = new Map();
  for (const row of rows) {
    if (!tagsByBottle.has(row.bottle_id)) tagsByBottle.set(row.bottle_id, []);
    tagsByBottle.get(row.bottle_id).push({ id: row.id, name: row.name });
  }
  for (const bottle of bottles) {
    bottle.tags = tagsByBottle.get(bottle.id) ?? [];
  }
  return bottles;
}

export function createCommunityPgRepositories(pool) {
  const tags = {
    async create(tag) {
      const { rows } = await pool.query(
        `INSERT INTO tags (id, creation_date, name, extra_info)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [tag.id, tag.creationDate, tag.name, tag.extraInfo ?? null],
      );
      return mapTag(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM tags WHERE id = $1', [id]);
      return mapTag(rows[0]);
    },

    async findByName(name) {
      const { rows } = await pool.query('SELECT * FROM tags WHERE lower(name) = lower($1)', [name]);
      return mapTag(rows[0]);
    },

    async findByNames(names) {
      if (names.length === 0) return [];
      const { rows } = await pool.query(
        'SELECT * FROM tags WHERE lower(name) = ANY($1::text[])',
        [names.map((name) => name.toLowerCase())],
      );
      return rows.map(mapTag);
    },

    async list({ q = null, after = null, limit = 20 } = {}) {
      const params = [];
      const conditions = [];

      if (q) {
        params.push(`%${String(q).toLowerCase()}%`);
        conditions.push(`lower(name) LIKE $${params.length}`);
      }
      if (after) {
        params.push(String(after.name).toLowerCase());
        const nameIndex = params.length;
        params.push(after.id);
        conditions.push(`(lower(name), id) > ($${nameIndex}, $${params.length}::uuid)`);
      }
      params.push(limit);
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await pool.query(
        `SELECT * FROM tags ${where} ORDER BY lower(name), id LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapTag);
    },
  };

  const treeHollowPosts = {
    async create(post) {
      const { rows } = await pool.query(
        `INSERT INTO tree_hollow_posts
           (id, creation_date, last_modified_date, user_id, title, body, visibility, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          post.id,
          post.creationDate,
          post.lastModifiedDate ?? post.creationDate,
          post.userId ?? null,
          post.title ?? null,
          post.body,
          post.visibility,
          post.extraInfo ?? null,
        ],
      );
      const created = mapPost(rows[0]);
      const author = post.userId
        ? await pool.query('SELECT username FROM users WHERE id = $1', [post.userId])
        : { rows: [] };
      created.authorNickname = author.rows[0]?.username ?? null;
      return created;
    },

    async findById(id) {
      const { rows } = await pool.query(
        `SELECT p.*, u.username AS author_nickname
           FROM tree_hollow_posts p
           LEFT JOIN users u ON u.id = p.user_id
          WHERE p.id = $1`,
        [id],
      );
      const post = mapPost(rows[0]);
      if (!post) return null;
      await attachPostTags(pool, [post]);
      return post;
    },

    async update(id, patch = {}) {
      const { columns, values } = pickColumns(patch, {
        title: 'title',
        body: 'body',
        visibility: 'visibility',
        lastModifiedDate: 'last_modified_date',
      });
      if (columns.length === 0) return treeHollowPosts.findById(id);
      const { rows } = await pool.query(
        `UPDATE tree_hollow_posts SET ${columns.join(', ')} WHERE id = $1 RETURNING *`,
        [id, ...values],
      );
      return mapPost(rows[0]);
    },

    async softDelete(id, deletedAt) {
      const { rows } = await pool.query(
        `UPDATE tree_hollow_posts
            SET deleted_at = COALESCE(deleted_at, $2)
          WHERE id = $1
          RETURNING *`,
        [id, deletedAt],
      );
      return mapPost(rows[0]);
    },

    async setTags(postId, tagIds) {
      await pool.query('DELETE FROM tree_hollow_post_tags WHERE post_id = $1', [postId]);
      if (tagIds.length > 0) {
        await pool.query(
          `INSERT INTO tree_hollow_post_tags (post_id, tag_id)
           SELECT $1, unnest($2::uuid[])
           ON CONFLICT DO NOTHING`,
          [postId, tagIds],
        );
      }
    },

    async list({
      q = null,
      tagIds = null,
      after = null,
      limit = 20,
      authorId = null,
      visibility = null,
      excludeAuthorIds = null,
    } = {}) {
      const params = [];
      const conditions = ['p.deleted_at IS NULL'];

      if (authorId) {
        params.push(authorId);
        conditions.push(`p.user_id = $${params.length}`);
      }
      if (visibility) {
        params.push(visibility);
        conditions.push(`p.visibility = $${params.length}`);
      }
      if (q) {
        params.push(`%${String(q)}%`);
        conditions.push(`(p.title ILIKE $${params.length} OR p.body ILIKE $${params.length})`);
      }
      if (tagIds && tagIds.length > 0) {
        params.push(tagIds);
        const idsIndex = params.length;
        params.push(tagIds.length);
        conditions.push(
          `(SELECT count(DISTINCT pt.tag_id)
              FROM tree_hollow_post_tags pt
             WHERE pt.post_id = p.id AND pt.tag_id = ANY($${idsIndex}::uuid[])) = $${params.length}`,
        );
      }
      if (excludeAuthorIds && excludeAuthorIds.length > 0) {
        params.push(excludeAuthorIds);
        conditions.push(`(p.user_id IS NULL OR NOT (p.user_id = ANY($${params.length}::uuid[])))`);
      }
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(p.creation_date, p.id) < ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }

      params.push(limit);
      const { rows } = await pool.query(
        `SELECT p.*, u.username AS author_nickname
           FROM tree_hollow_posts p
           LEFT JOIN users u ON u.id = p.user_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY p.creation_date DESC, p.id DESC
          LIMIT $${params.length}`,
        params,
      );
      const posts = rows.map(mapPost);
      await attachPostTags(pool, posts);
      return posts;
    },
  };

  const treeHollowComments = {
    async create(comment) {
      const { rows } = await pool.query(
        `INSERT INTO tree_hollow_comments
           (id, creation_date, last_modified_date, user_id, post_id, parent_comment_id,
            reaction_label, body, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          comment.id,
          comment.creationDate,
          comment.lastModifiedDate ?? comment.creationDate,
          comment.userId ?? null,
          comment.postId,
          comment.parentCommentId ?? null,
          comment.reactionLabel ?? null,
          comment.body,
          comment.extraInfo ?? null,
        ],
      );
      const created = mapComment(rows[0]);
      const author = comment.userId
        ? await pool.query('SELECT username FROM users WHERE id = $1', [comment.userId])
        : { rows: [] };
      created.authorNickname = author.rows[0]?.username ?? null;
      return created;
    },

    async findById(id) {
      const { rows } = await pool.query(
        `SELECT c.*, u.username AS author_nickname
           FROM tree_hollow_comments c
           LEFT JOIN users u ON u.id = c.user_id
          WHERE c.id = $1`,
        [id],
      );
      return mapComment(rows[0]);
    },

    async update(id, patch = {}) {
      const { columns, values } = pickColumns(patch, {
        body: 'body',
        reactionLabel: 'reaction_label',
        lastModifiedDate: 'last_modified_date',
      });
      if (columns.length === 0) return treeHollowComments.findById(id);
      const { rows } = await pool.query(
        `UPDATE tree_hollow_comments SET ${columns.join(', ')} WHERE id = $1 RETURNING *`,
        [id, ...values],
      );
      return mapComment(rows[0]);
    },

    async softDelete(id, deletedAt) {
      const { rows } = await pool.query(
        `UPDATE tree_hollow_comments
            SET deleted_at = COALESCE(deleted_at, $2)
          WHERE id = $1
          RETURNING *`,
        [id, deletedAt],
      );
      return mapComment(rows[0]);
    },

    async listByPost(postId) {
      const { rows } = await pool.query(
        `SELECT c.*, u.username AS author_nickname
           FROM tree_hollow_comments c
           LEFT JOIN users u ON u.id = c.user_id
          WHERE c.post_id = $1
          ORDER BY c.creation_date, c.id`,
        [postId],
      );
      return rows.map(mapComment);
    },
  };

  const bottles = {
    async create(bottle) {
      const { rows } = await pool.query(
        `INSERT INTO bottles
           (id, creation_date, last_modified_date, user_id, body, open_until,
            edit_count, active_comment_count, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          bottle.id,
          bottle.creationDate,
          bottle.lastModifiedDate ?? bottle.creationDate,
          bottle.userId ?? null,
          bottle.body,
          bottle.openUntil,
          bottle.editCount ?? 0,
          bottle.activeCommentCount ?? 0,
          bottle.extraInfo ?? null,
        ],
      );
      return mapBottle(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM bottles WHERE id = $1', [id]);
      const bottle = mapBottle(rows[0]);
      if (!bottle) return null;
      await attachBottleTags(pool, [bottle]);
      return bottle;
    },

    async update(id, patch = {}) {
      const columns = [];
      const values = [];

      if (patch.body !== undefined) {
        values.push(patch.body);
        columns.push(`body = $${values.length + 1}`);
      }
      if (patch.openUntil !== undefined) {
        values.push(patch.openUntil);
        columns.push(`open_until = $${values.length + 1}`);
      }
      if (patch.lastModifiedDate !== undefined) {
        values.push(patch.lastModifiedDate);
        columns.push(`last_modified_date = $${values.length + 1}`);
      }
      if (patch.incrementEdit) {
        columns.push('edit_count = edit_count + 1');
      }
      if (columns.length === 0) return bottles.findById(id);

      const { rows } = await pool.query(
        `UPDATE bottles SET ${columns.join(', ')} WHERE id = $1 RETURNING *`,
        [id, ...values],
      );
      return mapBottle(rows[0]);
    },

    async softDelete(id, deletedAt) {
      const { rows } = await pool.query(
        `UPDATE bottles SET deleted_at = COALESCE(deleted_at, $2) WHERE id = $1 RETURNING *`,
        [id, deletedAt],
      );
      return mapBottle(rows[0]);
    },

    async setTags(bottleId, tagIds) {
      await pool.query('DELETE FROM bottle_tags WHERE bottle_id = $1', [bottleId]);
      if (tagIds.length > 0) {
        await pool.query(
          `INSERT INTO bottle_tags (bottle_id, tag_id)
           SELECT $1, unnest($2::uuid[])
           ON CONFLICT DO NOTHING`,
          [bottleId, tagIds],
        );
      }
    },

    async incrementActiveCommentCount(id, delta) {
      const { rows } = await pool.query(
        `UPDATE bottles
            SET active_comment_count = GREATEST(active_comment_count + $2, 0)
          WHERE id = $1
          RETURNING *`,
        [id, delta],
      );
      return mapBottle(rows[0]);
    },

    async countCreatedSince(userId, start, end) {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS count
           FROM bottles
          WHERE user_id = $1 AND creation_date >= $2 AND creation_date < $3`,
        [userId, start, end],
      );
      return rows[0] ? rows[0].count : 0;
    },

    async listByUser({ userId, after = null, limit = 20 } = {}) {
      const params = [userId];
      const conditions = ['b.deleted_at IS NULL', 'b.user_id = $1'];
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(b.creation_date, b.id) < ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(limit);
      const { rows } = await pool.query(
        `SELECT b.* FROM bottles b
          WHERE ${conditions.join(' AND ')}
          ORDER BY b.creation_date DESC, b.id DESC
          LIMIT $${params.length}`,
        params,
      );
      const items = rows.map(mapBottle);
      await attachBottleTags(pool, items);
      return items;
    },

    async listCommentedByUser({ userId, after = null, limit = 20 } = {}) {
      const params = [userId];
      const conditions = [
        'b.deleted_at IS NULL',
        'EXISTS (SELECT 1 FROM bottle_comments c WHERE c.bottle_id = b.id AND c.user_id = $1)',
      ];
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(b.creation_date, b.id) < ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(limit);
      const { rows } = await pool.query(
        `SELECT b.* FROM bottles b
          WHERE ${conditions.join(' AND ')}
          ORDER BY b.creation_date DESC, b.id DESC
          LIMIT $${params.length}`,
        params,
      );
      const items = rows.map(mapBottle);
      await attachBottleTags(pool, items);
      return items;
    },

    async pickRandomCandidate({ viewerId, filter = 'all', blockedAuthorIds = [], now = new Date() } = {}) {
      const { rows } = await pool.query(
        `SELECT b.*
           FROM bottles b
          WHERE b.deleted_at IS NULL
            AND b.open_until > $2
            AND (b.user_id IS NULL OR b.user_id <> $1)
            AND (b.user_id IS NULL OR NOT (b.user_id = ANY($3::uuid[])))
            AND (
              $4 = 'all'
              OR ($4 = 'not_commented' AND NOT EXISTS (
                    SELECT 1 FROM bottle_comments c
                     WHERE c.bottle_id = b.id AND c.user_id = $1))
              OR ($4 = 'commented' AND EXISTS (
                    SELECT 1 FROM bottle_comments c
                     WHERE c.bottle_id = b.id AND c.user_id = $1))
            )
          ORDER BY (CASE WHEN b.active_comment_count >= 150 THEN 3 ELSE 0 END) + random()
          LIMIT 1`,
        [viewerId, now, blockedAuthorIds, filter],
      );
      const bottle = mapBottle(rows[0]);
      if (!bottle) return null;
      await attachBottleTags(pool, [bottle]);
      return bottle;
    },
  };

  const bottleComments = {
    async createAndIncrement(comment) {
      const { rows } = await pool.query(
        `WITH inserted AS (
           INSERT INTO bottle_comments
             (id, creation_date, last_modified_date, user_id, bottle_id, body, extra_info)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *
         ), updated AS (
           UPDATE bottles
              SET active_comment_count = active_comment_count + 1
            WHERE id = $5
            RETURNING id
         )
         SELECT * FROM inserted`,
        [
          comment.id,
          comment.creationDate,
          comment.lastModifiedDate ?? comment.creationDate,
          comment.userId ?? null,
          comment.bottleId,
          comment.body,
          comment.extraInfo ?? null,
        ],
      );
      return mapBottleComment(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM bottle_comments WHERE id = $1', [id]);
      return mapBottleComment(rows[0]);
    },

    async findByBottleAndUser(bottleId, userId) {
      const { rows } = await pool.query(
        'SELECT * FROM bottle_comments WHERE bottle_id = $1 AND user_id = $2',
        [bottleId, userId],
      );
      return mapBottleComment(rows[0]);
    },

    async update(id, patch = {}) {
      const { columns, values } = pickColumns(patch, {
        body: 'body',
        lastModifiedDate: 'last_modified_date',
      });
      if (columns.length === 0) return bottleComments.findById(id);
      const { rows } = await pool.query(
        `UPDATE bottle_comments SET ${columns.join(', ')} WHERE id = $1 RETURNING *`,
        [id, ...values],
      );
      return mapBottleComment(rows[0]);
    },

    async listByBottle({ bottleId, after = null, limit = 20 } = {}) {
      const params = [bottleId];
      const conditions = ['bottle_id = $1', 'deleted_at IS NULL'];
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(creation_date, id) > ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(limit);
      const { rows } = await pool.query(
        `SELECT * FROM bottle_comments
          WHERE ${conditions.join(' AND ')}
          ORDER BY creation_date, id
          LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapBottleComment);
    },

    async softDeleteAndDecrement(id, deletedAt) {
      const { rows } = await pool.query(
        `WITH deleted AS (
           UPDATE bottle_comments
              SET deleted_at = $2
            WHERE id = $1 AND deleted_at IS NULL
            RETURNING *
         ), updated AS (
           UPDATE bottles b
              SET active_comment_count = GREATEST(b.active_comment_count - 1, 0)
             FROM deleted d
            WHERE b.id = d.bottle_id
            RETURNING b.id
         )
         SELECT * FROM deleted`,
        [id, deletedAt],
      );
      return mapBottleComment(rows[0]);
    },
  };

  const bottlePickups = {
    async create(pickup) {
      const { rows } = await pool.query(
        `INSERT INTO bottle_pickups
           (id, creation_date, user_id, bottle_id, counted_toward_limit, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          pickup.id,
          pickup.creationDate,
          pickup.userId,
          pickup.bottleId,
          pickup.countedTowardLimit,
          pickup.extraInfo ?? null,
        ],
      );
      const row = rows[0];
      return {
        id: row.id,
        creationDate: row.creation_date,
        userId: row.user_id,
        bottleId: row.bottle_id,
        countedTowardLimit: row.counted_toward_limit,
        extraInfo: row.extra_info,
      };
    },

    async hasPicked(userId, bottleId) {
      const { rowCount } = await pool.query(
        'SELECT 1 FROM bottle_pickups WHERE user_id = $1 AND bottle_id = $2',
        [userId, bottleId],
      );
      return rowCount > 0;
    },

    async countCountedSince(userId, start, end) {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS count
           FROM bottle_pickups
          WHERE user_id = $1 AND counted_toward_limit = true
            AND creation_date >= $2 AND creation_date < $3`,
        [userId, start, end],
      );
      return rows[0] ? rows[0].count : 0;
    },
  };

  const reportSelect = `
    SELECT r.*, rr.code AS reason_code, rr.display_name AS reason_display_name,
           rr.description AS reason_description
      FROM reports r
      JOIN report_reasons rr ON rr.id = r.reason_id`;

  const reports = {
    async create(report) {
      const { rows } = await pool.query(
        `INSERT INTO reports
           (id, creation_date, reporter_id, target_type, target_id, reason_id,
            details, status, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          report.id,
          report.creationDate,
          report.reporterId ?? null,
          report.targetType,
          report.targetId,
          report.reasonId,
          report.details ?? null,
          report.status ?? 'open',
          report.extraInfo ?? null,
        ],
      );
      return reports.findById(rows[0].id);
    },

    async findById(id) {
      const { rows } = await pool.query(`${reportSelect} WHERE r.id = $1`, [id]);
      return mapReport(rows[0]);
    },

    async findByReporterAndTarget(reporterId, targetType, targetId) {
      const { rows } = await pool.query(
        `${reportSelect}
          WHERE r.reporter_id = $1 AND r.target_type = $2 AND r.target_id = $3`,
        [reporterId, targetType, targetId],
      );
      return mapReport(rows[0]);
    },

    async list({ status = null, targetType = null, after = null, limit = 20 } = {}) {
      const params = [];
      const conditions = [];
      if (status) {
        params.push(status);
        conditions.push(`r.status = $${params.length}`);
      }
      if (targetType) {
        params.push(targetType);
        conditions.push(`r.target_type = $${params.length}`);
      }
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(r.creation_date, r.id) < ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(limit);
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await pool.query(
        `${reportSelect} ${where} ORDER BY r.creation_date DESC, r.id DESC LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapReport);
    },

    async markHandled(id, { status, resolution, handledBy = null, handledAt, extraInfo = null } = {}) {
      const { rows } = await pool.query(
        `UPDATE reports
            SET status = $2, resolution = $3, handled_by = $4, handled_at = $5,
                extra_info = COALESCE($6, extra_info)
          WHERE id = $1
          RETURNING *`,
        [id, status, resolution, handledBy, handledAt, extraInfo],
      );
      if (!rows[0]) return null;
      return reports.findById(id);
    },
  };

  const reportReasons = {
    async listActive() {
      const { rows } = await pool.query(
        `SELECT * FROM report_reasons
          WHERE is_active = true
          ORDER BY sort_order, code`,
      );
      return rows.map(mapReportReason);
    },

    async findActiveByCode(code) {
      const { rows } = await pool.query(
        'SELECT * FROM report_reasons WHERE code = $1 AND is_active = true',
        [code],
      );
      return mapReportReason(rows[0]);
    },
  };

  const userBlocks = {
    async list({ blockerId, after = null, limit = 20 } = {}) {
      const params = [blockerId];
      const conditions = ['b.blocker_id = $1'];
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(b.creation_date, b.blocked_id) < ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(limit);
      const { rows } = await pool.query(
        `SELECT b.*, u.username
           FROM user_blocks b
           JOIN users u ON u.id = b.blocked_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY b.creation_date DESC, b.blocked_id DESC
          LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapUserBlock);
    },

    async find(blockerId, blockedId) {
      const { rows } = await pool.query(
        `SELECT b.*, u.username
           FROM user_blocks b
           JOIN users u ON u.id = b.blocked_id
          WHERE b.blocker_id = $1 AND b.blocked_id = $2`,
        [blockerId, blockedId],
      );
      return mapUserBlock(rows[0]);
    },

    async create(block) {
      const { rowCount } = await pool.query(
        `INSERT INTO user_blocks (blocker_id, blocked_id, creation_date)
         VALUES ($1, $2, $3)
         ON CONFLICT (blocker_id, blocked_id) DO NOTHING`,
        [block.blockerId, block.blockedId, block.creationDate],
      );
      const item = await userBlocks.find(block.blockerId, block.blockedId);
      return { block: item, created: rowCount > 0 };
    },

    async delete(blockerId, blockedId) {
      await pool.query('DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [
        blockerId,
        blockedId,
      ]);
    },

    async listBlockedIds(blockerId) {
      const { rows } = await pool.query('SELECT blocked_id FROM user_blocks WHERE blocker_id = $1', [
        blockerId,
      ]);
      return rows.map((row) => row.blocked_id);
    },
  };

  const accountBans = {
    async create(ban) {
      const { rows } = await pool.query(
        `INSERT INTO account_bans
           (id, creation_date, user_id, reason, created_by, expires_at, extra_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          ban.id,
          ban.creationDate,
          ban.userId,
          ban.reason ?? null,
          ban.createdBy ?? null,
          ban.expiresAt ?? null,
          ban.extraInfo ?? null,
        ],
      );
      return mapAccountBan(rows[0]);
    },

    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM account_bans WHERE id = $1', [id]);
      return mapAccountBan(rows[0]);
    },

    async findActiveByUserId(userId, now = new Date()) {
      const { rows } = await pool.query(
        `SELECT * FROM account_bans
          WHERE user_id = $1
            AND revoked_at IS NULL
            AND (expires_at IS NULL OR expires_at > $2)
          ORDER BY creation_date DESC
          LIMIT 1`,
        [userId, now],
      );
      return mapAccountBan(rows[0]);
    },

    async listByUser({ userId, activeOnly = false, after = null, limit = 20 } = {}) {
      const params = [userId];
      const conditions = ['user_id = $1'];
      if (activeOnly) {
        conditions.push('revoked_at IS NULL');
        conditions.push('(expires_at IS NULL OR expires_at > now())');
      }
      if (after) {
        params.push(after.createdAt);
        const createdIndex = params.length;
        params.push(after.id);
        conditions.push(
          `(creation_date, id) < ($${createdIndex}::timestamptz, $${params.length}::uuid)`,
        );
      }
      params.push(limit);
      const { rows } = await pool.query(
        `SELECT * FROM account_bans
          WHERE ${conditions.join(' AND ')}
          ORDER BY creation_date DESC, id DESC
          LIMIT $${params.length}`,
        params,
      );
      return rows.map(mapAccountBan);
    },

    async revoke(id, { revokedAt, revokedBy = null } = {}) {
      const { rows } = await pool.query(
        `UPDATE account_bans
            SET revoked_at = COALESCE(revoked_at, $2),
                revoked_by = CASE WHEN revoked_at IS NULL THEN $3 ELSE revoked_by END
          WHERE id = $1
          RETURNING *`,
        [id, revokedAt, revokedBy],
      );
      return mapAccountBan(rows[0]);
    },
  };

  return {
    tags,
    treeHollowPosts,
    treeHollowComments,
    bottles,
    bottleComments,
    bottlePickups,
    reports,
    reportReasons,
    userBlocks,
    accountBans,
  };
}
