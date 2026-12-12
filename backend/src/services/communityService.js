import { validate as isUuid, v7 as uuidv7 } from 'uuid';
import {
  decodeObjectCursor,
  encodeObjectCursor,
} from '../lib/cursor.js';
import { errors } from '../lib/errors.js';
import {
  toAccountBan,
  toAdminReport,
  toBottle,
  toBottleComment,
  toReport,
  toReportReason,
  toTag,
  toTreeHollowComment,
  toTreeHollowPost,
  toUserBlock,
} from '../lib/communitySerializers.js';

const REACTION_LABELS = new Set([
  'shared_experience',
  'understand_you',
  'different_perspective',
  'have_a_question',
]);

const TARGET_TYPES = new Set([
  'tree_hollow_post',
  'tree_hollow_comment',
  'bottle',
  'bottle_comment',
]);

const OPEN_FOR_DAYS = {
  '1d': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

const LIMITS = {
  title: 250,
  postBodyMin: 10,
  bodyMax: 1000,
  commentBodyMin: 1,
  tagName: 50,
  tagsPerItem: 15,
  reportDetails: 2000,
};

function validation(field, issue) {
  return errors.validation('Request validation failed.', [{ field, issue }]);
}

function requireText(value, field, { min = 1, max, nullable = false } = {}) {
  if (value === undefined || value === null) {
    if (nullable) return null;
    throw validation(field, `${field} is required.`);
  }
  if (typeof value !== 'string') throw validation(field, `${field} must be a string.`);
  if (value.trim().length === 0) throw validation(field, `${field} must not be blank.`);
  if (value.length < min) throw validation(field, `${field} must be at least ${min} characters.`);
  if (max !== undefined && value.length > max) {
    throw validation(field, `${field} must be at most ${max} characters.`);
  }
  return value;
}

function normalizeLimit(limit, fallback = 20) {
  if (limit === undefined || limit === null) return fallback;
  const value = Number(limit);
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw validation('limit', 'limit must be an integer between 1 and 100.');
  }
  return value;
}

function decodeCursor(cursor) {
  const after = decodeObjectCursor(cursor);
  if (!after) return null;
  if (!isUuid(after.id) || Number.isNaN(new Date(after.createdAt).getTime())) {
    throw errors.invalidCursor();
  }
  return after;
}

function decodeTagCursor(cursor) {
  const after = decodeObjectCursor(cursor);
  if (!after) return null;
  if (!isUuid(after.id) || typeof after.name !== 'string' || after.name.length === 0) {
    throw errors.invalidCursor();
  }
  return after;
}

function page(rows, limit, cursorFor = (row) => ({ createdAt: row.creationDate, id: row.id })) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeObjectCursor(cursorFor(last)) : null,
  };
}

function normalizeTagNames(tags) {
  if (tags === undefined || tags === null) return null;
  if (!Array.isArray(tags)) throw validation('tags', 'tags must be an array of tag names.');
  if (tags.length > LIMITS.tagsPerItem) {
    throw validation('tags', `At most ${LIMITS.tagsPerItem} tags are allowed.`);
  }

  const seen = new Set();
  return tags.map((raw) => {
    if (typeof raw !== 'string') throw validation('tags', 'Tag names must be strings.');
    const name = raw.trim();
    if (name.length < 1 || name.length > LIMITS.tagName) {
      throw validation('tags', `Tag names must be 1-${LIMITS.tagName} characters.`);
    }
    const key = name.toLowerCase();
    if (seen.has(key)) throw validation('tags', 'Duplicate tag names are not allowed.');
    seen.add(key);
    return name;
  });
}

/** Compute the UTC instant of local midnight for a zoned timezone. */
function startOfZonedDay(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  function partsOf(value) {
    const parts = formatter.formatToParts(value);
    const map = {};
    for (const part of parts) {
      if (part.type !== 'literal') map[part.type] = part.value;
    }
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: Number(map.hour),
      minute: Number(map.minute),
      second: Number(map.second),
    };
  }

  function offsetAt(value) {
    const parts = partsOf(value);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    return asUtc - value.getTime();
  }

  const local = partsOf(date);
  const localMidnightAsUtc = Date.UTC(local.year, local.month - 1, local.day, 0, 0, 0);
  let offset = offsetAt(new Date(localMidnightAsUtc));
  let start = localMidnightAsUtc - offset;
  offset = offsetAt(new Date(start));
  start = localMidnightAsUtc - offset;

  const nextMidnightAsUtc = Date.UTC(local.year, local.month - 1, local.day + 1, 0, 0, 0);
  offset = offsetAt(new Date(nextMidnightAsUtc));
  let end = nextMidnightAsUtc - offset;
  offset = offsetAt(new Date(end));
  end = nextMidnightAsUtc - offset;

  return { start: new Date(start), end: new Date(end) };
}

/**
 * Community-blog business logic.
 *
 * The tree-hollow and floating-bottle subsystems are independent content
 * models. They share tags, reports, user blocks, and account bans.
 */
export function createCommunityService({
  config,
  repos,
  clock = () => new Date(),
  generateId = uuidv7,
}) {
  const {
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
    users,
  } = repos;

  const communityConfig = config.community ?? {};

  function currentTime() {
    return clock();
  }

  function addDays(date, days) {
    return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
  }

  function actorIdOf(actor) {
    return actor?.id ?? null;
  }

  function assertStoredActor(actor) {
    if (!actor || !actor.id || actor.accountType === 'dev') {
      throw errors.forbidden('The dev account cannot use persisted user-owned resources.');
    }
  }

  async function assertNotBanned(actor) {
    if (!actor || !actor.id) return;
    const active = await accountBans.findActiveByUserId(actor.id, currentTime());
    if (active) throw errors.accountBanned();
  }

  async function resolveTagNames(names) {
    const resolved = [];
    for (const name of names) {
      let tag = await tags.findByName(name);
      if (!tag) {
        try {
          tag = await tags.create({
            id: generateId(),
            creationDate: currentTime(),
            name,
            extraInfo: null,
          });
        } catch (error) {
          // A concurrent request may have created the same case-insensitive tag.
          if (error?.code !== '23505') throw error;
          tag = await tags.findByName(name);
        }
      }
      if (tag) resolved.push(tag);
    }
    return resolved;
  }

  async function replaceTags({ kind, id, names }) {
    if (names === null) return;
    const tagRows = await resolveTagNames(names);
    if (kind === 'post') {
      await treeHollowPosts.setTags(id, tagRows.map((tag) => tag.id));
    } else {
      await bottles.setTags(id, tagRows.map((tag) => tag.id));
    }
  }

  async function resolveTagFilter(names) {
    if (!names || names.length === 0) return null;
    const cleaned = [];
    const seen = new Set();
    for (const raw of names) {
      const name = String(raw).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cleaned.push(name);
      }
    }
    if (cleaned.length === 0) return null;
    const found = await tags.findByNames(cleaned);
    // AND semantics: if any requested tag does not exist, no post can match.
    if (found.length !== cleaned.length) return [];
    return found.map((tag) => tag.id);
  }

  function readablePost(row, actor) {
    if (!row || row.deletedAt) return false;
    if (row.visibility === 'public') return true;
    return Boolean(actor?.id) && row.userId === actor.id;
  }

  async function requireReadablePost(postId, actor = null) {
    const row = await treeHollowPosts.findById(postId);
    if (!readablePost(row, actor)) throw errors.treeHollowPostNotFound();
    return row;
  }

  async function requireOwnedPost(postId, actor) {
    const row = await treeHollowPosts.findById(postId);
    if (!row || row.deletedAt || row.userId !== actor.id) {
      throw errors.treeHollowPostNotFound();
    }
    return row;
  }

  function buildCommentTree(rows) {
    const childrenByParent = new Map();
    for (const row of rows) {
      const key = row.parentCommentId ?? null;
      if (!childrenByParent.has(key)) childrenByParent.set(key, []);
      childrenByParent.get(key).push(row);
    }

    function build(row) {
      const children = (childrenByParent.get(row.id) ?? [])
        .map(build)
        .filter(Boolean);
      if (row.deletedAt) {
        if (children.length === 0) return null;
        return {
          ...row,
          isDeleted: true,
          body: null,
          authorNickname: null,
          reactionLabel: null,
          children,
        };
      }
      return { ...row, isDeleted: false, children };
    }

    return (childrenByParent.get(null) ?? []).map(build).filter(Boolean);
  }

  function serializeCommentNode(node) {
    return toTreeHollowComment(node, {
      replies: node.children.map(serializeCommentNode),
    });
  }

  async function listCommentTree({ postId, cursor, limit }) {
    const after = decodeCursor(cursor);
    const pageLimit = normalizeLimit(limit);
    const rows = await treeHollowComments.listByPost(postId);
    let topLevel = buildCommentTree(rows);

    if (after) {
      topLevel = topLevel.filter((row) => {
        const time = new Date(row.creationDate).getTime();
        const afterTime = new Date(after.createdAt).getTime();
        if (time < afterTime) return false;
        if (time === afterTime && row.id <= after.id) return false;
        return true;
      });
    }

    const paged = page(topLevel, pageLimit);
    return {
      items: paged.items.map(serializeCommentNode),
      nextCursor: paged.nextCursor,
    };
  }

  function isBottleClosed(row) {
    return new Date(row.openUntil).getTime() <= currentTime().getTime();
  }

  function isBottleFull(row) {
    return (row.activeCommentCount ?? 0) >= (communityConfig.maxBottleComments ?? 150);
  }

  async function callerBottleComment(row, actor) {
    if (!actor?.id) return null;
    return bottleComments.findByBottleAndUser(row.id, actor.id);
  }

  async function canViewBottle(row, actor) {
    if (!row || row.deletedAt) return false;
    if (!actor?.id) return false;
    if (row.userId === actor.id) return true;

    const ownComment = await callerBottleComment(row, actor);
    if (ownComment) return true;

    // A picked bottle is visible while it remains open. After closing, only
    // the author and users who have commented may still view it.
    if (isBottleClosed(row)) return false;
    return bottlePickups.hasPicked(actor.id, row.id);
  }

  async function requireViewableBottle(bottleId, actor) {
    const row = await bottles.findById(bottleId);
    if (!(await canViewBottle(row, actor))) throw errors.bottleNotFound();
    return row;
  }

  async function requireOwnedBottle(bottleId, actor) {
    const row = await bottles.findById(bottleId);
    if (!row || row.deletedAt || row.userId !== actor.id) throw errors.bottleNotFound();
    return row;
  }

  async function presentBottle(row, actor) {
    const comment = await callerBottleComment(row, actor);
    return toBottle(row, {
      viewerId: actorIdOf(actor),
      isClosed: isBottleClosed(row),
      isFull: isBottleFull(row),
      hasCommented: Boolean(comment),
      editsRemaining: Math.max(
        0,
        (communityConfig.maxBottleEdits ?? 3) - (row.editCount ?? 0),
      ),
    });
  }

  function quotaWindow() {
    const timeZone = communityConfig.dailyQuotaTimezone || 'Asia/Shanghai';
    const { start, end } = startOfZonedDay(currentTime(), timeZone);
    const retryAfterSeconds = Math.max(1, Math.ceil((end.getTime() - currentTime().getTime()) / 1000));
    return { start, end, retryAfterSeconds };
  }

  async function blockedAuthorIds(actor) {
    if (!actor?.id) return [];
    return userBlocks.listBlockedIds(actor.id);
  }

  async function resolveReportTarget(targetType, targetId, actor) {
    if (targetType === 'tree_hollow_post') {
      const row = await treeHollowPosts.findById(targetId);
      if (!row || row.deletedAt) throw errors.targetNotFound();
      if (row.visibility === 'private' && row.userId !== actor.id) throw errors.targetNotFound();
      return { authorId: row.userId, row };
    }

    if (targetType === 'tree_hollow_comment') {
      const comment = await treeHollowComments.findById(targetId);
      if (!comment || comment.deletedAt) throw errors.targetNotFound();
      const post = await treeHollowPosts.findById(comment.postId);
      if (!post || post.deletedAt) throw errors.targetNotFound();
      if (post.visibility === 'private' && post.userId !== actor.id) throw errors.targetNotFound();
      return { authorId: comment.userId, row: comment };
    }

    if (targetType === 'bottle') {
      const row = await bottles.findById(targetId);
      if (!(await canViewBottle(row, actor))) throw errors.targetNotFound();
      return { authorId: row.userId, row };
    }

    const comment = await bottleComments.findById(targetId);
    if (!comment || comment.deletedAt) throw errors.targetNotFound();
    const bottle = await bottles.findById(comment.bottleId);
    if (!(await canViewBottle(bottle, actor))) throw errors.targetNotFound();
    return { authorId: comment.userId, row: comment };
  }

  async function adminTarget(targetType, targetId) {
    if (targetType === 'tree_hollow_post') {
      const row = await treeHollowPosts.findById(targetId);
      return row
        ? { target: toTreeHollowPost(row), targetAuthorId: row.userId, row }
        : { target: null, targetAuthorId: null, row: null };
    }

    if (targetType === 'tree_hollow_comment') {
      const row = await treeHollowComments.findById(targetId);
      return row
        ? {
            target: toTreeHollowComment({ ...row, isDeleted: Boolean(row.deletedAt) }, { replies: [] }),
            targetAuthorId: row.userId,
            row,
          }
        : { target: null, targetAuthorId: null, row: null };
    }

    if (targetType === 'bottle') {
      const row = await bottles.findById(targetId);
      if (!row) return { target: null, targetAuthorId: null, row: null };
      return {
        target: toBottle(row, {
          viewerId: null,
          isClosed: isBottleClosed(row),
          isFull: isBottleFull(row),
        }),
        targetAuthorId: row.userId,
        row,
      };
    }

    const row = await bottleComments.findById(targetId);
    return row
      ? {
          target: toBottleComment(row, { viewerId: null }),
          targetAuthorId: row.userId,
          row,
        }
      : { target: null, targetAuthorId: null, row: null };
  }

  return {
    // ---------------------------------------------------------------------
    // Tags
    // ---------------------------------------------------------------------

    async listTags({ q, cursor, limit } = {}) {
      const after = decodeTagCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const rows = await tags.list({ q: q || null, after, limit: pageLimit + 1 });
      const paged = page(rows, pageLimit, (row) => ({ name: row.name, id: row.id }));
      return { items: paged.items.map(toTag), nextCursor: paged.nextCursor };
    },

    // ---------------------------------------------------------------------
    // Tree hollow posts
    // ---------------------------------------------------------------------

    async listTreeHollowPosts({ q, tags: tagNames, cursor, limit } = {}) {
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const tagIds = await resolveTagFilter(tagNames);
      if (tagIds && tagIds.length === 0) return { items: [], nextCursor: null };

      const rows = await treeHollowPosts.list({
        q: q || null,
        tagIds,
        after,
        limit: pageLimit + 1,
        visibility: 'public',
      });
      const paged = page(rows, pageLimit);
      return { items: paged.items.map(toTreeHollowPost), nextCursor: paged.nextCursor };
    },

    async listTreeHollowFeed({ actor, q, tags: tagNames, cursor, limit } = {}) {
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const tagIds = await resolveTagFilter(tagNames);
      if (tagIds && tagIds.length === 0) return { items: [], nextCursor: null };

      const rows = await treeHollowPosts.list({
        q: q || null,
        tagIds,
        after,
        limit: pageLimit + 1,
        visibility: 'public',
        excludeAuthorIds: await blockedAuthorIds(actor),
      });
      const paged = page(rows, pageLimit);
      return { items: paged.items.map(toTreeHollowPost), nextCursor: paged.nextCursor };
    },

    async listOwnTreeHollowPosts({ actor, visibility, cursor, limit } = {}) {
      assertStoredActor(actor);
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      if (visibility && visibility !== 'public' && visibility !== 'private') {
        throw validation('visibility', 'visibility must be public or private.');
      }
      const rows = await treeHollowPosts.list({
        after,
        limit: pageLimit + 1,
        authorId: actor.id,
        visibility: visibility || null,
      });
      const paged = page(rows, pageLimit);
      return { items: paged.items.map(toTreeHollowPost), nextCursor: paged.nextCursor };
    },

    async getTreeHollowPost({ postId, actor = null } = {}) {
      const row = await requireReadablePost(postId, actor);
      return toTreeHollowPost(row);
    },

    async getOwnTreeHollowPost({ postId, actor } = {}) {
      assertStoredActor(actor);
      const row = await requireOwnedPost(postId, actor);
      return toTreeHollowPost(row);
    },

    async listTreeHollowComments({ postId, actor = null, cursor, limit } = {}) {
      await requireReadablePost(postId, actor);
      return listCommentTree({ postId, cursor, limit });
    },

    async listOwnTreeHollowComments({ postId, actor, cursor, limit } = {}) {
      assertStoredActor(actor);
      await requireOwnedPost(postId, actor);
      return listCommentTree({ postId, cursor, limit });
    },

    async createTreeHollowPost({ actor, title, body, visibility = 'public', tags: tagNames } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);

      const normalizedTitle =
        title === undefined || title === null
          ? null
          : requireText(title, 'title', { min: 1, max: LIMITS.title });
      const normalizedBody = requireText(body, 'body', {
        min: LIMITS.postBodyMin,
        max: LIMITS.bodyMax,
      });
      if (visibility !== 'public' && visibility !== 'private') {
        throw validation('visibility', 'visibility must be public or private.');
      }
      const normalizedTags = normalizeTagNames(tagNames);

      const createdAt = currentTime();
      const created = await treeHollowPosts.create({
        id: generateId(),
        creationDate: createdAt,
        lastModifiedDate: createdAt,
        userId: actor.id,
        title: normalizedTitle,
        body: normalizedBody,
        visibility,
        extraInfo: null,
      });
      await replaceTags({ kind: 'post', id: created.id, names: normalizedTags });
      const row = await treeHollowPosts.findById(created.id);
      return toTreeHollowPost(row);
    },

    async updateTreeHollowPost({ postId, actor, patch = {} } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);
      await requireOwnedPost(postId, actor);

      const hasTitle = Object.hasOwn(patch, 'title');
      const hasBody = Object.hasOwn(patch, 'body');
      const hasVisibility = Object.hasOwn(patch, 'visibility');
      const hasTags = Object.hasOwn(patch, 'tags');
      if (!hasTitle && !hasBody && !hasVisibility && !hasTags) {
        throw validation('body', 'At least one editable field must be provided.');
      }

      const update = { lastModifiedDate: currentTime() };
      if (hasTitle) {
        update.title =
          patch.title === null
            ? null
            : requireText(patch.title, 'title', { min: 1, max: LIMITS.title });
      }
      if (hasBody) {
        update.body = requireText(patch.body, 'body', {
          min: LIMITS.postBodyMin,
          max: LIMITS.bodyMax,
        });
      }
      if (hasVisibility) {
        if (patch.visibility !== 'public' && patch.visibility !== 'private') {
          throw validation('visibility', 'visibility must be public or private.');
        }
        update.visibility = patch.visibility;
      }
      const normalizedTags = hasTags ? normalizeTagNames(patch.tags) : null;

      await treeHollowPosts.update(postId, update);
      if (hasTags) await replaceTags({ kind: 'post', id: postId, names: normalizedTags });
    },

    async deleteTreeHollowPost({ postId, actor } = {}) {
      assertStoredActor(actor);
      const row = await treeHollowPosts.findById(postId);
      if (!row || row.userId !== actor.id) throw errors.treeHollowPostNotFound();
      if (!row.deletedAt) await treeHollowPosts.softDelete(postId, currentTime());
    },

    // ---------------------------------------------------------------------
    // Tree hollow comments
    // ---------------------------------------------------------------------

    async createTreeHollowComment({
      postId,
      actor,
      body,
      parentCommentId = null,
      reactionLabel = null,
    } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);
      await requireReadablePost(postId, actor);

      const normalizedBody = requireText(body, 'body', {
        min: LIMITS.commentBodyMin,
        max: LIMITS.bodyMax,
      });

      let parent = null;
      if (parentCommentId !== null && parentCommentId !== undefined) {
        parent = await treeHollowComments.findById(parentCommentId);
        if (!parent || parent.deletedAt || parent.postId !== postId) {
          throw errors.treeHollowCommentNotFound();
        }
      }

      if (reactionLabel !== null && reactionLabel !== undefined) {
        if (!REACTION_LABELS.has(reactionLabel)) {
          throw validation('reactionLabel', 'Invalid reaction label.');
        }
        if (parent) throw validation('reactionLabel', 'Replies cannot carry a reaction label.');
      }

      const createdAt = currentTime();
      const created = await treeHollowComments.create({
        id: generateId(),
        creationDate: createdAt,
        lastModifiedDate: createdAt,
        userId: actor.id,
        postId,
        parentCommentId: parent ? parent.id : null,
        reactionLabel: parent ? null : reactionLabel ?? null,
        body: normalizedBody,
        extraInfo: null,
      });
      const row = await treeHollowComments.findById(created.id);
      return toTreeHollowComment(row, { replies: [] });
    },

    async updateTreeHollowComment({ commentId, actor, patch = {} } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);
      const row = await treeHollowComments.findById(commentId);
      if (!row || row.deletedAt || row.userId !== actor.id) {
        throw errors.treeHollowCommentNotFound();
      }

      const hasBody = Object.hasOwn(patch, 'body');
      const hasLabel = Object.hasOwn(patch, 'reactionLabel');
      if (!hasBody && !hasLabel) {
        throw validation('body', 'At least one editable field must be provided.');
      }

      const update = { lastModifiedDate: currentTime() };
      if (hasBody) {
        update.body = requireText(patch.body, 'body', {
          min: LIMITS.commentBodyMin,
          max: LIMITS.bodyMax,
        });
      }
      if (hasLabel) {
        if (patch.reactionLabel !== null) {
          if (!REACTION_LABELS.has(patch.reactionLabel)) {
            throw validation('reactionLabel', 'Invalid reaction label.');
          }
          if (row.parentCommentId !== null) {
            throw validation('reactionLabel', 'Replies cannot carry a reaction label.');
          }
        }
        update.reactionLabel = patch.reactionLabel;
      }

      await treeHollowComments.update(commentId, update);
    },

    async deleteTreeHollowComment({ commentId, actor } = {}) {
      assertStoredActor(actor);
      const row = await treeHollowComments.findById(commentId);
      if (!row || row.userId !== actor.id) throw errors.treeHollowCommentNotFound();
      if (!row.deletedAt) await treeHollowComments.softDelete(commentId, currentTime());
    },

    // ---------------------------------------------------------------------
    // Floating bottle
    // ---------------------------------------------------------------------

    async createBottle({ actor, body, tags: tagNames, openFor = '7d' } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);

      const normalizedBody = requireText(body, 'body', {
        min: LIMITS.postBodyMin,
        max: LIMITS.bodyMax,
      });
      if (!Object.hasOwn(OPEN_FOR_DAYS, openFor)) {
        throw validation('openFor', 'openFor must be 1d, 7d, 30d, or 90d.');
      }
      const normalizedTags = normalizeTagNames(tagNames);

      const { start, end, retryAfterSeconds } = quotaWindow();
      const createdToday = await bottles.countCreatedSince(actor.id, start, end);
      if (createdToday >= (communityConfig.maxBottleCreationsPerDay ?? 3)) {
        throw errors.bottleCreationLimitReached(retryAfterSeconds);
      }

      const createdAt = currentTime();
      const created = await bottles.create({
        id: generateId(),
        creationDate: createdAt,
        lastModifiedDate: createdAt,
        userId: actor.id,
        body: normalizedBody,
        openUntil: addDays(createdAt, OPEN_FOR_DAYS[openFor]),
        editCount: 0,
        activeCommentCount: 0,
        extraInfo: null,
      });
      await replaceTags({ kind: 'bottle', id: created.id, names: normalizedTags });
      const row = await bottles.findById(created.id);
      return presentBottle(row, actor);
    },

    async pickBottle({ actor, filter = 'all' } = {}) {
      assertStoredActor(actor);
      if (!['all', 'not_commented', 'commented'].includes(filter)) {
        throw validation('filter', 'filter must be all, not_commented, or commented.');
      }

      const { start, end, retryAfterSeconds } = quotaWindow();
      const counted = await bottlePickups.countCountedSince(actor.id, start, end);
      if (counted >= (communityConfig.maxBottlePickupsPerDay ?? 20)) {
        throw errors.bottlePickupLimitReached(retryAfterSeconds);
      }

      const row = await bottles.pickRandomCandidate({
        viewerId: actor.id,
        filter,
        blockedAuthorIds: await blockedAuthorIds(actor),
        now: currentTime(),
      });
      if (!row) return null;

      const countedTowardLimit = !isBottleFull(row);
      await bottlePickups.create({
        id: generateId(),
        creationDate: currentTime(),
        userId: actor.id,
        bottleId: row.id,
        countedTowardLimit,
        extraInfo: null,
      });

      return {
        bottle: await presentBottle(row, actor),
        countedTowardLimit,
        remainingPickups:
          (communityConfig.maxBottlePickupsPerDay ?? 20) -
          (counted + (countedTowardLimit ? 1 : 0)),
      };
    },

    async getBottle({ bottleId, actor } = {}) {
      assertStoredActor(actor);
      const row = await requireViewableBottle(bottleId, actor);
      return presentBottle(row, actor);
    },

    async updateBottle({ bottleId, actor, patch = {} } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);
      const row = await requireOwnedBottle(bottleId, actor);

      const hasBody = Object.hasOwn(patch, 'body');
      const hasTags = Object.hasOwn(patch, 'tags');
      const hasOpenFor = Object.hasOwn(patch, 'openFor');
      if (!hasBody && !hasTags && !hasOpenFor) {
        throw validation('body', 'At least one editable field must be provided.');
      }
      if ((row.editCount ?? 0) >= (communityConfig.maxBottleEdits ?? 3)) {
        throw errors.bottleEditLimitReached();
      }

      const update = { lastModifiedDate: currentTime(), incrementEdit: true };
      if (hasBody) {
        update.body = requireText(patch.body, 'body', {
          min: LIMITS.postBodyMin,
          max: LIMITS.bodyMax,
        });
      }
      if (hasOpenFor) {
        if (!Object.hasOwn(OPEN_FOR_DAYS, patch.openFor)) {
          throw validation('openFor', 'openFor must be 1d, 7d, 30d, or 90d.');
        }
        update.openUntil = addDays(currentTime(), OPEN_FOR_DAYS[patch.openFor]);
      }
      const normalizedTags = hasTags ? normalizeTagNames(patch.tags) : null;

      await bottles.update(bottleId, update);
      if (hasTags) await replaceTags({ kind: 'bottle', id: bottleId, names: normalizedTags });
    },

    async deleteBottle({ bottleId, actor } = {}) {
      assertStoredActor(actor);
      const row = await bottles.findById(bottleId);
      if (!row || row.userId !== actor.id) throw errors.bottleNotFound();
      if (!row.deletedAt) await bottles.softDelete(bottleId, currentTime());
    },

    async listBottleComments({ bottleId, actor, cursor, limit } = {}) {
      assertStoredActor(actor);
      await requireViewableBottle(bottleId, actor);

      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const rows = await bottleComments.listByBottle({
        bottleId,
        after,
        limit: pageLimit + 1,
      });
      const paged = page(rows, pageLimit);
      return {
        items: paged.items.map((row) => toBottleComment(row, { viewerId: actor.id })),
        nextCursor: paged.nextCursor,
      };
    },

    async createBottleComment({ bottleId, actor, body } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);
      await requireViewableBottle(bottleId, actor);

      const normalizedBody = requireText(body, 'body', {
        min: LIMITS.commentBodyMin,
        max: LIMITS.bodyMax,
      });

      const existing = await bottleComments.findByBottleAndUser(bottleId, actor.id);
      if (existing) throw errors.bottleAlreadyCommented();

      const bottle = await bottles.findById(bottleId);
      if (isBottleClosed(bottle)) throw errors.bottleClosed();
      if (isBottleFull(bottle)) throw errors.bottleCommentLimitReached();

      const createdAt = currentTime();
      const created = await bottleComments.createAndIncrement({
        id: generateId(),
        creationDate: createdAt,
        lastModifiedDate: createdAt,
        userId: actor.id,
        bottleId,
        body: normalizedBody,
        extraInfo: null,
      });
      return toBottleComment(created, { viewerId: actor.id });
    },

    async updateBottleComment({ commentId, actor, body } = {}) {
      assertStoredActor(actor);
      await assertNotBanned(actor);
      const row = await bottleComments.findById(commentId);
      if (!row || row.deletedAt || row.userId !== actor.id) {
        throw errors.bottleCommentNotFound();
      }
      const normalizedBody = requireText(body, 'body', {
        min: LIMITS.commentBodyMin,
        max: LIMITS.bodyMax,
      });
      await bottleComments.update(commentId, {
        body: normalizedBody,
        lastModifiedDate: currentTime(),
      });
    },

    async deleteBottleComment({ commentId, actor } = {}) {
      assertStoredActor(actor);
      const row = await bottleComments.findById(commentId);
      if (!row || row.userId !== actor.id) throw errors.bottleCommentNotFound();
      if (!row.deletedAt) await bottleComments.softDeleteAndDecrement(commentId, currentTime());
    },

    async listOwnBottles({ actor, cursor, limit } = {}) {
      assertStoredActor(actor);
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const rows = await bottles.listByUser({ userId: actor.id, after, limit: pageLimit + 1 });
      const paged = page(rows, pageLimit);
      const items = [];
      for (const row of paged.items) items.push(await presentBottle(row, actor));
      return { items, nextCursor: paged.nextCursor };
    },

    async listCommentedBottles({ actor, cursor, limit } = {}) {
      assertStoredActor(actor);
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const rows = await bottles.listCommentedByUser({
        userId: actor.id,
        after,
        limit: pageLimit + 1,
      });
      const paged = page(rows, pageLimit);
      const items = [];
      for (const row of paged.items) items.push(await presentBottle(row, actor));
      return { items, nextCursor: paged.nextCursor };
    },

    // ---------------------------------------------------------------------
    // Reports
    // ---------------------------------------------------------------------

    async listReportReasons() {
      const rows = await reportReasons.listActive();
      return { items: rows.map(toReportReason) };
    },

    async createReport({ actor, targetType, targetId, reasonCode, details = null } = {}) {
      assertStoredActor(actor);
      if (!TARGET_TYPES.has(targetType)) {
        throw validation('targetType', 'Invalid report target type.');
      }
      if (!isUuid(String(targetId))) throw validation('targetId', 'Invalid target id.');
      if (details !== null && details !== undefined) {
        if (typeof details !== 'string') throw validation('details', 'details must be a string.');
        if (details.length > LIMITS.reportDetails) {
          throw validation('details', `details must be at most ${LIMITS.reportDetails} characters.`);
        }
      }

      const reason = await reportReasons.findActiveByCode(reasonCode);
      if (!reason) throw validation('reasonCode', 'Invalid report reason.');

      const { authorId } = await resolveReportTarget(targetType, targetId, actor);
      if (authorId !== null && authorId === actor.id) throw errors.cannotReportSelf();

      const duplicate = await reports.findByReporterAndTarget(actor.id, targetType, targetId);
      if (duplicate) throw errors.alreadyReported();

      const createdAt = currentTime();
      const created = await reports.create({
        id: generateId(),
        creationDate: createdAt,
        reporterId: actor.id,
        targetType,
        targetId,
        reasonId: reason.id,
        details: details ?? null,
        status: 'open',
        extraInfo: null,
      });
      return toReport(created);
    },

    // ---------------------------------------------------------------------
    // User blocks
    // ---------------------------------------------------------------------

    async listUserBlocks({ actor, cursor, limit } = {}) {
      assertStoredActor(actor);
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const rows = await userBlocks.list({
        blockerId: actor.id,
        after,
        limit: pageLimit + 1,
      });
      const paged = page(rows, pageLimit, (row) => ({
        createdAt: row.creationDate,
        id: row.blockedId,
      }));
      return { items: paged.items.map(toUserBlock), nextCursor: paged.nextCursor };
    },

    async createUserBlock({ actor, username } = {}) {
      assertStoredActor(actor);
      if (typeof username !== 'string' || username.trim().length === 0) {
        throw validation('username', 'username is required.');
      }
      const target = await users.findByUsername(username.trim());
      if (!target) throw errors.userNotFound();
      if (target.id === actor.id) throw errors.cannotBlockSelf();

      const result = await userBlocks.create({
        blockerId: actor.id,
        blockedId: target.id,
        creationDate: currentTime(),
      });
      return { block: toUserBlock(result.block), created: result.created };
    },

    async deleteUserBlock({ actor, username } = {}) {
      assertStoredActor(actor);
      if (typeof username !== 'string' || username.trim().length === 0) {
        throw validation('username', 'username is required.');
      }
      const target = await users.findByUsername(username.trim());
      // Removing a block that does not exist is idempotent; an unknown user is
      // equally harmless for a delete.
      if (target) await userBlocks.delete(actor.id, target.id);
    },

    // ---------------------------------------------------------------------
    // Admin reports
    // ---------------------------------------------------------------------

    async listReportsForAdmin({ status, targetType, cursor, limit } = {}) {
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      if (status && !['open', 'dismissed', 'resolved'].includes(status)) {
        throw validation('status', 'Invalid report status.');
      }
      if (targetType && !TARGET_TYPES.has(targetType)) {
        throw validation('targetType', 'Invalid report target type.');
      }
      const rows = await reports.list({
        status: status || null,
        targetType: targetType || null,
        after,
        limit: pageLimit + 1,
      });
      const paged = page(rows, pageLimit);
      const items = [];
      for (const row of paged.items) {
        const { target, targetAuthorId } = await adminTarget(row.targetType, row.targetId);
        items.push(toAdminReport(row, { target, targetAuthorId }));
      }
      return { items, nextCursor: paged.nextCursor };
    },

    async getReportForAdmin({ reportId } = {}) {
      const row = await reports.findById(reportId);
      if (!row) throw errors.reportNotFound();
      const { target, targetAuthorId } = await adminTarget(row.targetType, row.targetId);
      return toAdminReport(row, { target, targetAuthorId });
    },

    async handleReportForAdmin({
      reportId,
      actorId,
      action,
      banExpiresAt = null,
      banReason = null,
    } = {}) {
      const report = await reports.findById(reportId);
      if (!report) throw errors.reportNotFound();
      if (report.status !== 'open') throw errors.reportAlreadyHandled();

      if (!['dismiss', 'delete_content', 'ban_author'].includes(action)) {
        throw validation('action', 'action must be dismiss, delete_content, or ban_author.');
      }

      if (action === 'dismiss') {
        await reports.markHandled(report.id, {
          status: 'dismissed',
          resolution: 'dismissed',
          handledBy: actorId,
          handledAt: currentTime(),
        });
        return;
      }

      if (action === 'delete_content') {
        const { row } = await adminTarget(report.targetType, report.targetId);
        if (row) {
          if (report.targetType === 'tree_hollow_post') {
            await treeHollowPosts.softDelete(row.id, currentTime());
          } else if (report.targetType === 'tree_hollow_comment') {
            await treeHollowComments.softDelete(row.id, currentTime());
          } else if (report.targetType === 'bottle') {
            await bottles.softDelete(row.id, currentTime());
          } else {
            await bottleComments.softDeleteAndDecrement(row.id, currentTime());
          }
        }
        await reports.markHandled(report.id, {
          status: 'resolved',
          resolution: 'content_deleted',
          handledBy: actorId,
          handledAt: currentTime(),
        });
        return;
      }

      const { targetAuthorId } = await adminTarget(report.targetType, report.targetId);
      if (!targetAuthorId) throw errors.targetHasNoAuthor();
      if (actorId && actorId === targetAuthorId) throw errors.cannotBanSelf();

      const active = await accountBans.findActiveByUserId(targetAuthorId, currentTime());
      if (active) throw errors.alreadyBanned();

      let expiresAt = null;
      if (banExpiresAt !== null && banExpiresAt !== undefined) {
        expiresAt = new Date(banExpiresAt);
        if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= currentTime().getTime()) {
          throw validation('banExpiresAt', 'banExpiresAt must be a future timestamp.');
        }
      }
      if (banReason !== null && banReason !== undefined) {
        if (typeof banReason !== 'string' || banReason.length > 500) {
          throw validation('banReason', 'banReason must be at most 500 characters.');
        }
      }

      await accountBans.create({
        id: generateId(),
        creationDate: currentTime(),
        userId: targetAuthorId,
        reason: banReason ?? null,
        createdBy: actorId,
        expiresAt,
        extraInfo: null,
      });
      await reports.markHandled(report.id, {
        status: 'resolved',
        resolution: 'author_banned',
        handledBy: actorId,
        handledAt: currentTime(),
      });
    },

    // ---------------------------------------------------------------------
    // Admin account bans
    // ---------------------------------------------------------------------

    async listBansForAdmin({ userId, activeOnly = false, cursor, limit } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();
      const after = decodeCursor(cursor);
      const pageLimit = normalizeLimit(limit);
      const rows = await accountBans.listByUser({
        userId,
        activeOnly,
        after,
        limit: pageLimit + 1,
      });
      const paged = page(rows, pageLimit);
      return { items: paged.items.map(toAccountBan), nextCursor: paged.nextCursor };
    },

    async createBanForAdmin({ userId, actorId, reason = null, expiresAt = null } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();
      if (actorId && actorId === userId) throw errors.cannotBanSelf();

      const active = await accountBans.findActiveByUserId(user.id, currentTime());
      if (active) throw errors.alreadyBanned();

      if (reason !== null && reason !== undefined) {
        if (typeof reason !== 'string' || reason.length > 500) {
          throw validation('reason', 'reason must be at most 500 characters.');
        }
      }

      let expires = null;
      if (expiresAt !== null && expiresAt !== undefined) {
        expires = new Date(expiresAt);
        if (Number.isNaN(expires.getTime()) || expires.getTime() <= currentTime().getTime()) {
          throw validation('expiresAt', 'expiresAt must be a future timestamp.');
        }
      }

      const created = await accountBans.create({
        id: generateId(),
        creationDate: currentTime(),
        userId: user.id,
        reason: reason ?? null,
        createdBy: actorId,
        expiresAt: expires,
        extraInfo: null,
      });
      return toAccountBan(created);
    },

    async revokeBanForAdmin({ userId, banId, actorId } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.userNotFound();
      const ban = await accountBans.findById(banId);
      if (!ban || ban.userId !== userId) throw errors.accountBanNotFound();
      await accountBans.revoke(ban.id, {
        revokedAt: currentTime(),
        revokedBy: actorId,
      });
    },
  };
}
