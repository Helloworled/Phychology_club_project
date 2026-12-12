/**
 * In-memory community-blog repositories.
 *
 * Mirrors the PostgreSQL implementation so the community service can run in
 * tests without a database. Values are cloned on the way in and out.
 */

function clone(value) {
  return value === undefined ? null : structuredClone(value);
}

const SEED_REPORT_REASONS = [
  {
    id: '00000000-0000-7000-8000-000000000101',
    code: 'personal_attack',
    displayName: 'Personal attack',
    description: 'Insults, harassment, or targeted abuse.',
    isActive: true,
    sortOrder: 10,
  },
  {
    id: '00000000-0000-7000-8000-000000000102',
    code: 'privacy_leak',
    displayName: 'Privacy leak',
    description: 'Reveals private information without consent.',
    isActive: true,
    sortOrder: 20,
  },
  {
    id: '00000000-0000-7000-8000-000000000103',
    code: 'rumor',
    displayName: 'Rumor',
    description: 'Unverified or misleading claims.',
    isActive: true,
    sortOrder: 30,
  },
  {
    id: '00000000-0000-7000-8000-000000000104',
    code: 'self_harm_incitement',
    displayName: 'Self-harm incitement',
    description: 'Encourages self-harm or suicide.',
    isActive: true,
    sortOrder: 40,
  },
  {
    id: '00000000-0000-7000-8000-000000000105',
    code: 'advertising',
    displayName: 'Advertising',
    description: 'Spam or unsolicited promotion.',
    isActive: true,
    sortOrder: 50,
  },
  {
    id: '00000000-0000-7000-8000-000000000106',
    code: 'harassment',
    displayName: 'Harassment',
    description: 'Repeated unwanted contact or intimidation.',
    isActive: true,
    sortOrder: 60,
  },
  {
    id: '00000000-0000-7000-8000-000000000107',
    code: 'malicious_argument',
    displayName: 'Malicious argument',
    description: 'Bad-faith arguing or provocation.',
    isActive: true,
    sortOrder: 70,
  },
  {
    id: '00000000-0000-7000-8000-000000000108',
    code: 'other',
    displayName: 'Other',
    description: 'Other community-guideline violation.',
    isActive: true,
    sortOrder: 80,
  },
];

function compareDesc(a, b, dateField = 'creationDate', idField = 'id') {
  const diff = new Date(b[dateField]).getTime() - new Date(a[dateField]).getTime();
  if (diff !== 0) return diff;
  if (a[idField] < b[idField]) return 1;
  if (a[idField] > b[idField]) return -1;
  return 0;
}

function compareAsc(a, b, dateField = 'creationDate', idField = 'id') {
  return -compareDesc(a, b, dateField, idField);
}

function afterDescending(row, after, dateField = 'creationDate', idField = 'id') {
  if (!after) return true;
  const rowTime = new Date(row[dateField]).getTime();
  const afterTime = new Date(after.createdAt).getTime();
  if (rowTime > afterTime) return false;
  if (rowTime === afterTime && row[idField] >= after.id) return false;
  return true;
}

function afterAscending(row, after, dateField = 'creationDate', idField = 'id') {
  if (!after) return true;
  const rowTime = new Date(row[dateField]).getTime();
  const afterTime = new Date(after.createdAt).getTime();
  if (rowTime < afterTime) return false;
  if (rowTime === afterTime && row[idField] <= after.id) return false;
  return true;
}

export function createCommunityMemoryRepositories({ usersById }) {
  const tagsById = new Map();
  const postsById = new Map();
  const commentsById = new Map();
  const bottlesById = new Map();
  const bottleCommentsById = new Map();
  const pickupsById = new Map();
  const reportsById = new Map();
  const reportReasonsByCode = new Map(
    SEED_REPORT_REASONS.map((reason) => [reason.code, { creationDate: new Date(0), ...reason }]),
  );
  const blocksByKey = new Map();
  const bansById = new Map();

  function postTags(post) {
    return (post.tagIds ?? [])
      .map((tagId) => tagsById.get(tagId))
      .filter(Boolean)
      .map((tag) => ({ id: tag.id, name: tag.name }))
      .sort((a, b) => {
        const an = a.name.toLowerCase();
        const bn = b.name.toLowerCase();
        if (an < bn) return -1;
        if (an > bn) return 1;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
  }

  function decoratePost(post) {
    if (!post) return null;
    const author = post.userId ? usersById.get(post.userId) : null;
    return {
      ...clone(post),
      authorNickname: author ? author.username : null,
      tags: postTags(post),
    };
  }

  function decorateComment(comment) {
    if (!comment) return null;
    const author = comment.userId ? usersById.get(comment.userId) : null;
    return {
      ...clone(comment),
      authorNickname: author ? author.username : null,
    };
  }

  function bottleTags(bottle) {
    return (bottle.tagIds ?? [])
      .map((tagId) => tagsById.get(tagId))
      .filter(Boolean)
      .map((tag) => ({ id: tag.id, name: tag.name }))
      .sort((a, b) => {
        const an = a.name.toLowerCase();
        const bn = b.name.toLowerCase();
        if (an < bn) return -1;
        if (an > bn) return 1;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
  }

  function decorateBottle(bottle) {
    if (!bottle) return null;
    return { ...clone(bottle), tags: bottleTags(bottle) };
  }

  function decorateReport(report) {
    if (!report) return null;
    const reason = [...reportReasonsByCode.values()].find((entry) => entry.id === report.reasonId);
    return {
      ...clone(report),
      reasonCode: reason ? reason.code : null,
      reasonDisplayName: reason ? reason.displayName : null,
      reasonDescription: reason ? reason.description : null,
    };
  }

  const tags = {
    async create(tag) {
      const record = {
        id: tag.id,
        creationDate: tag.creationDate,
        name: tag.name,
        extraInfo: tag.extraInfo ?? null,
      };
      tagsById.set(record.id, record);
      return clone(record);
    },

    async findById(id) {
      return clone(tagsById.get(id));
    },

    async findByName(name) {
      const key = String(name).toLowerCase();
      for (const tag of tagsById.values()) {
        if (tag.name.toLowerCase() === key) return clone(tag);
      }
      return null;
    },

    async findByNames(names) {
      const wanted = new Set(names.map((name) => String(name).toLowerCase()));
      const found = [];
      for (const tag of tagsById.values()) {
        if (wanted.has(tag.name.toLowerCase())) found.push(clone(tag));
      }
      return found;
    },

    async list({ q = null, after = null, limit = 20 } = {}) {
      const search = q ? String(q).toLowerCase() : null;
      const rows = [];
      for (const tag of tagsById.values()) {
        if (search && !tag.name.toLowerCase().includes(search)) continue;
        if (after) {
          const name = tag.name.toLowerCase();
          const afterName = String(after.name).toLowerCase();
          if (name < afterName) continue;
          if (name === afterName && tag.id <= after.id) continue;
        }
        rows.push(tag);
      }
      rows.sort((a, b) => {
        const an = a.name.toLowerCase();
        const bn = b.name.toLowerCase();
        if (an < bn) return -1;
        if (an > bn) return 1;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
      return rows.slice(0, limit).map(clone);
    },
  };

  const treeHollowPosts = {
    async create(post) {
      const record = {
        id: post.id,
        creationDate: post.creationDate,
        lastModifiedDate: post.lastModifiedDate ?? post.creationDate,
        userId: post.userId ?? null,
        title: post.title ?? null,
        body: post.body,
        visibility: post.visibility,
        deletedAt: null,
        extraInfo: post.extraInfo ?? null,
        tagIds: [],
      };
      postsById.set(record.id, record);
      return decoratePost(record);
    },

    async findById(id) {
      return decoratePost(postsById.get(id));
    },

    async update(id, patch = {}) {
      const post = postsById.get(id);
      if (!post) return null;
      if (patch.title !== undefined) post.title = patch.title;
      if (patch.body !== undefined) post.body = patch.body;
      if (patch.visibility !== undefined) post.visibility = patch.visibility;
      if (patch.lastModifiedDate !== undefined) post.lastModifiedDate = patch.lastModifiedDate;
      return decoratePost(post);
    },

    async softDelete(id, deletedAt) {
      const post = postsById.get(id);
      if (!post) return null;
      if (!post.deletedAt) post.deletedAt = deletedAt;
      return decoratePost(post);
    },

    async setTags(postId, tagIds) {
      const post = postsById.get(postId);
      if (!post) return null;
      post.tagIds = [...new Set(tagIds)];
      return decoratePost(post);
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
      const search = q ? String(q).toLowerCase() : null;
      const excluded = new Set(excludeAuthorIds ?? []);
      const rows = [];

      for (const post of postsById.values()) {
        if (post.deletedAt) continue;
        if (authorId && post.userId !== authorId) continue;
        if (visibility && post.visibility !== visibility) continue;
        if (post.userId && excluded.has(post.userId)) continue;
        if (search) {
          const title = (post.title ?? '').toLowerCase();
          const body = post.body.toLowerCase();
          if (!title.includes(search) && !body.includes(search)) continue;
        }
        if (tagIds && tagIds.length > 0) {
          const hasAll = tagIds.every((tagId) => post.tagIds.includes(tagId));
          if (!hasAll) continue;
        }
        if (!afterDescending(post, after)) continue;
        rows.push(post);
      }

      rows.sort((a, b) => compareDesc(a, b));
      return rows.slice(0, limit).map(decoratePost);
    },
  };

  const treeHollowComments = {
    async create(comment) {
      const record = {
        id: comment.id,
        creationDate: comment.creationDate,
        lastModifiedDate: comment.lastModifiedDate ?? comment.creationDate,
        userId: comment.userId ?? null,
        postId: comment.postId,
        parentCommentId: comment.parentCommentId ?? null,
        reactionLabel: comment.reactionLabel ?? null,
        body: comment.body,
        deletedAt: null,
        extraInfo: comment.extraInfo ?? null,
      };
      commentsById.set(record.id, record);
      return decorateComment(record);
    },

    async findById(id) {
      return decorateComment(commentsById.get(id));
    },

    async update(id, patch = {}) {
      const comment = commentsById.get(id);
      if (!comment) return null;
      if (patch.body !== undefined) comment.body = patch.body;
      if (patch.reactionLabel !== undefined) comment.reactionLabel = patch.reactionLabel;
      if (patch.lastModifiedDate !== undefined) comment.lastModifiedDate = patch.lastModifiedDate;
      return decorateComment(comment);
    },

    async softDelete(id, deletedAt) {
      const comment = commentsById.get(id);
      if (!comment) return null;
      if (!comment.deletedAt) comment.deletedAt = deletedAt;
      return decorateComment(comment);
    },

    async listByPost(postId) {
      const rows = [];
      for (const comment of commentsById.values()) {
        if (comment.postId === postId) rows.push(comment);
      }
      rows.sort((a, b) => compareAsc(a, b));
      return rows.map(decorateComment);
    },
  };

  const bottles = {
    async create(bottle) {
      const record = {
        id: bottle.id,
        creationDate: bottle.creationDate,
        lastModifiedDate: bottle.lastModifiedDate ?? bottle.creationDate,
        userId: bottle.userId ?? null,
        body: bottle.body,
        openUntil: bottle.openUntil,
        editCount: bottle.editCount ?? 0,
        activeCommentCount: bottle.activeCommentCount ?? 0,
        deletedAt: null,
        extraInfo: bottle.extraInfo ?? null,
        tagIds: [],
      };
      bottlesById.set(record.id, record);
      return decorateBottle(record);
    },

    async findById(id) {
      return decorateBottle(bottlesById.get(id));
    },

    async update(id, patch = {}) {
      const bottle = bottlesById.get(id);
      if (!bottle) return null;
      if (patch.body !== undefined) bottle.body = patch.body;
      if (patch.openUntil !== undefined) bottle.openUntil = patch.openUntil;
      if (patch.lastModifiedDate !== undefined) bottle.lastModifiedDate = patch.lastModifiedDate;
      if (patch.incrementEdit) bottle.editCount += 1;
      return decorateBottle(bottle);
    },

    async softDelete(id, deletedAt) {
      const bottle = bottlesById.get(id);
      if (!bottle) return null;
      if (!bottle.deletedAt) bottle.deletedAt = deletedAt;
      return decorateBottle(bottle);
    },

    async setTags(bottleId, tagIds) {
      const bottle = bottlesById.get(bottleId);
      if (!bottle) return null;
      bottle.tagIds = [...new Set(tagIds)];
      return decorateBottle(bottle);
    },

    async incrementActiveCommentCount(id, delta) {
      const bottle = bottlesById.get(id);
      if (!bottle) return null;
      bottle.activeCommentCount = Math.max(0, bottle.activeCommentCount + delta);
      return decorateBottle(bottle);
    },

    async countCreatedSince(userId, start, end) {
      let count = 0;
      for (const bottle of bottlesById.values()) {
        if (bottle.userId !== userId) continue;
        const created = new Date(bottle.creationDate).getTime();
        if (created >= start.getTime() && created < end.getTime()) count += 1;
      }
      return count;
    },

    async listByUser({ userId, after = null, limit = 20 } = {}) {
      const rows = [];
      for (const bottle of bottlesById.values()) {
        if (bottle.deletedAt || bottle.userId !== userId) continue;
        if (!afterDescending(bottle, after)) continue;
        rows.push(bottle);
      }
      rows.sort((a, b) => compareDesc(a, b));
      return rows.slice(0, limit).map(decorateBottle);
    },

    async listCommentedByUser({ userId, after = null, limit = 20 } = {}) {
      const commented = new Set();
      for (const comment of bottleCommentsById.values()) {
        if (comment.userId === userId) commented.add(comment.bottleId);
      }

      const rows = [];
      for (const bottle of bottlesById.values()) {
        if (bottle.deletedAt || !commented.has(bottle.id)) continue;
        if (!afterDescending(bottle, after)) continue;
        rows.push(bottle);
      }
      rows.sort((a, b) => compareDesc(a, b));
      return rows.slice(0, limit).map(decorateBottle);
    },

    async pickRandomCandidate({ viewerId, filter = 'all', blockedAuthorIds = [], now = new Date() } = {}) {
      const blocked = new Set(blockedAuthorIds);
      const candidates = [];

      for (const bottle of bottlesById.values()) {
        if (bottle.deletedAt) continue;
        if (new Date(bottle.openUntil).getTime() <= now.getTime()) continue;
        if (bottle.userId === viewerId) continue;
        if (bottle.userId && blocked.has(bottle.userId)) continue;

        let commented = false;
        for (const comment of bottleCommentsById.values()) {
          if (comment.bottleId === bottle.id && comment.userId === viewerId) {
            commented = true;
            break;
          }
        }
        if (filter === 'not_commented' && commented) continue;
        if (filter === 'commented' && !commented) continue;

        candidates.push(bottle);
      }

      if (candidates.length === 0) return null;

      // Full bottles are still eligible but have a lower pickup weight (1 vs 4).
      let totalWeight = 0;
      for (const bottle of candidates) {
        totalWeight += bottle.activeCommentCount >= 150 ? 1 : 4;
      }
      let ticket = Math.random() * totalWeight;
      for (const bottle of candidates) {
        ticket -= bottle.activeCommentCount >= 150 ? 1 : 4;
        if (ticket <= 0) return decorateBottle(bottle);
      }
      return decorateBottle(candidates[candidates.length - 1]);
    },
  };

  const bottleComments = {
    async createAndIncrement(comment) {
      const record = {
        id: comment.id,
        creationDate: comment.creationDate,
        lastModifiedDate: comment.lastModifiedDate ?? comment.creationDate,
        userId: comment.userId ?? null,
        bottleId: comment.bottleId,
        body: comment.body,
        deletedAt: null,
        extraInfo: comment.extraInfo ?? null,
      };
      bottleCommentsById.set(record.id, record);
      const bottle = bottlesById.get(record.bottleId);
      if (bottle) bottle.activeCommentCount += 1;
      return clone(record);
    },

    async findById(id) {
      return clone(bottleCommentsById.get(id));
    },

    async findByBottleAndUser(bottleId, userId) {
      for (const comment of bottleCommentsById.values()) {
        if (comment.bottleId === bottleId && comment.userId === userId) return clone(comment);
      }
      return null;
    },

    async update(id, patch = {}) {
      const comment = bottleCommentsById.get(id);
      if (!comment) return null;
      if (patch.body !== undefined) comment.body = patch.body;
      if (patch.lastModifiedDate !== undefined) comment.lastModifiedDate = patch.lastModifiedDate;
      return clone(comment);
    },

    async listByBottle({ bottleId, after = null, limit = 20 } = {}) {
      const rows = [];
      for (const comment of bottleCommentsById.values()) {
        if (comment.bottleId !== bottleId || comment.deletedAt) continue;
        if (!afterAscending(comment, after)) continue;
        rows.push(comment);
      }
      rows.sort((a, b) => compareAsc(a, b));
      return rows.slice(0, limit).map(clone);
    },

    async softDeleteAndDecrement(id, deletedAt) {
      const comment = bottleCommentsById.get(id);
      if (!comment) return null;
      if (comment.deletedAt) return clone(comment);
      comment.deletedAt = deletedAt;
      const bottle = bottlesById.get(comment.bottleId);
      if (bottle) bottle.activeCommentCount = Math.max(0, bottle.activeCommentCount - 1);
      return clone(comment);
    },
  };

  const bottlePickups = {
    async create(pickup) {
      const record = {
        id: pickup.id,
        creationDate: pickup.creationDate,
        userId: pickup.userId,
        bottleId: pickup.bottleId,
        countedTowardLimit: pickup.countedTowardLimit,
        extraInfo: pickup.extraInfo ?? null,
      };
      pickupsById.set(record.id, record);
      return clone(record);
    },

    async hasPicked(userId, bottleId) {
      for (const pickup of pickupsById.values()) {
        if (pickup.userId === userId && pickup.bottleId === bottleId) return true;
      }
      return false;
    },

    async countCountedSince(userId, start, end) {
      let count = 0;
      for (const pickup of pickupsById.values()) {
        if (pickup.userId !== userId || !pickup.countedTowardLimit) continue;
        const created = new Date(pickup.creationDate).getTime();
        if (created >= start.getTime() && created < end.getTime()) count += 1;
      }
      return count;
    },
  };

  const reports = {
    async create(report) {
      const record = {
        id: report.id,
        creationDate: report.creationDate,
        reporterId: report.reporterId ?? null,
        targetType: report.targetType,
        targetId: report.targetId,
        reasonId: report.reasonId,
        details: report.details ?? null,
        status: report.status ?? 'open',
        resolution: report.resolution ?? null,
        handledBy: report.handledBy ?? null,
        handledAt: report.handledAt ?? null,
        extraInfo: report.extraInfo ?? null,
      };
      reportsById.set(record.id, record);
      return decorateReport(record);
    },

    async findById(id) {
      return decorateReport(reportsById.get(id));
    },

    async findByReporterAndTarget(reporterId, targetType, targetId) {
      for (const report of reportsById.values()) {
        if (
          report.reporterId === reporterId &&
          report.targetType === targetType &&
          report.targetId === targetId
        ) {
          return decorateReport(report);
        }
      }
      return null;
    },

    async list({ status = null, targetType = null, after = null, limit = 20 } = {}) {
      const rows = [];
      for (const report of reportsById.values()) {
        if (status && report.status !== status) continue;
        if (targetType && report.targetType !== targetType) continue;
        if (!afterDescending(report, after)) continue;
        rows.push(report);
      }
      rows.sort((a, b) => compareDesc(a, b));
      return rows.slice(0, limit).map(decorateReport);
    },

    async markHandled(id, { status, resolution, handledBy = null, handledAt, extraInfo = null } = {}) {
      const report = reportsById.get(id);
      if (!report) return null;
      report.status = status;
      report.resolution = resolution;
      report.handledBy = handledBy;
      report.handledAt = handledAt;
      if (extraInfo !== null) report.extraInfo = extraInfo;
      return decorateReport(report);
    },
  };

  const reportReasons = {
    async listActive() {
      const rows = [...reportReasonsByCode.values()].filter((reason) => reason.isActive);
      rows.sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        if (a.code < b.code) return -1;
        if (a.code > b.code) return 1;
        return 0;
      });
      return rows.map(clone);
    },

    async findActiveByCode(code) {
      const reason = reportReasonsByCode.get(String(code));
      return reason && reason.isActive ? clone(reason) : null;
    },
  };

  const userBlocks = {
    async list({ blockerId, after = null, limit = 20 } = {}) {
      const rows = [];
      for (const block of blocksByKey.values()) {
        if (block.blockerId !== blockerId) continue;
        if (after) {
          const time = new Date(block.creationDate).getTime();
          const afterTime = new Date(after.createdAt).getTime();
          if (time > afterTime) continue;
          if (time === afterTime && block.blockedId >= after.id) continue;
        }
        rows.push(block);
      }
      rows.sort((a, b) => compareDesc(a, b, 'creationDate', 'blockedId'));
      return rows.slice(0, limit).map((block) => {
        const blocked = usersById.get(block.blockedId);
        return {
          ...clone(block),
          username: blocked ? blocked.username : null,
        };
      });
    },

    async find(blockerId, blockedId) {
      const block = blocksByKey.get(`${blockerId}:${blockedId}`);
      if (!block) return null;
      const blocked = usersById.get(blockedId);
      return { ...clone(block), username: blocked ? blocked.username : null };
    },

    async create(block) {
      const key = `${block.blockerId}:${block.blockedId}`;
      if (blocksByKey.has(key)) {
        const existing = await userBlocks.find(block.blockerId, block.blockedId);
        return { block: existing, created: false };
      }
      const record = {
        blockerId: block.blockerId,
        blockedId: block.blockedId,
        creationDate: block.creationDate,
      };
      blocksByKey.set(key, record);
      const blocked = usersById.get(block.blockedId);
      return {
        block: { ...clone(record), username: blocked ? blocked.username : null },
        created: true,
      };
    },

    async delete(blockerId, blockedId) {
      blocksByKey.delete(`${blockerId}:${blockedId}`);
    },

    async listBlockedIds(blockerId) {
      const ids = [];
      for (const block of blocksByKey.values()) {
        if (block.blockerId === blockerId) ids.push(block.blockedId);
      }
      return ids;
    },
  };

  const accountBans = {
    async create(ban) {
      const record = {
        id: ban.id,
        creationDate: ban.creationDate,
        userId: ban.userId,
        reason: ban.reason ?? null,
        createdBy: ban.createdBy ?? null,
        expiresAt: ban.expiresAt ?? null,
        revokedAt: null,
        revokedBy: null,
        extraInfo: ban.extraInfo ?? null,
      };
      bansById.set(record.id, record);
      return clone(record);
    },

    async findById(id) {
      return clone(bansById.get(id));
    },

    async findActiveByUserId(userId, now = new Date()) {
      for (const ban of bansById.values()) {
        if (ban.userId !== userId || ban.revokedAt) continue;
        if (!ban.expiresAt || new Date(ban.expiresAt).getTime() > now.getTime()) {
          return clone(ban);
        }
      }
      return null;
    },

    async listByUser({ userId, activeOnly = false, after = null, limit = 20 } = {}) {
      const now = Date.now();
      const rows = [];
      for (const ban of bansById.values()) {
        if (ban.userId !== userId) continue;
        if (activeOnly) {
          if (ban.revokedAt) continue;
          if (ban.expiresAt && new Date(ban.expiresAt).getTime() <= now) continue;
        }
        if (!afterDescending(ban, after)) continue;
        rows.push(ban);
      }
      rows.sort((a, b) => compareDesc(a, b));
      return rows.slice(0, limit).map(clone);
    },

    async revoke(id, { revokedAt, revokedBy = null } = {}) {
      const ban = bansById.get(id);
      if (!ban) return null;
      if (!ban.revokedAt) {
        ban.revokedAt = revokedAt;
        ban.revokedBy = revokedBy;
      }
      return clone(ban);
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
