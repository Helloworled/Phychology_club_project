/**
 * Serializers for community-blog API objects.
 *
 * Rows are domain objects produced by the repositories; these helpers only
 * shape public responses and strip internal fields such as `extraInfo`.
 */

function toIso(value) {
  return value === null || value === undefined ? null : new Date(value).toISOString();
}

export function toTag(row) {
  return { id: row.id, name: row.name };
}

export function toTreeHollowPost(row) {
  return {
    id: row.id,
    title: row.title ?? null,
    body: row.body,
    visibility: row.visibility,
    tags: (row.tags ?? []).map(toTag),
    authorNickname: row.authorNickname ?? null,
    createdAt: toIso(row.creationDate),
    updatedAt: toIso(row.lastModifiedDate),
  };
}

export function toTreeHollowComment(row, { replies = [] } = {}) {
  return {
    id: row.id,
    postId: row.postId,
    parentCommentId: row.parentCommentId ?? null,
    reactionLabel: row.reactionLabel ?? null,
    body: row.body ?? null,
    authorNickname: row.authorNickname ?? null,
    isDeleted: Boolean(row.isDeleted),
    createdAt: toIso(row.creationDate),
    updatedAt: toIso(row.lastModifiedDate),
    replies,
  };
}

export function toBottle(row, {
  viewerId = null,
  isClosed = false,
  isFull = false,
  hasCommented = false,
  editsRemaining = null,
} = {}) {
  const isOwn = viewerId !== null && row.userId === viewerId;
  return {
    id: row.id,
    body: row.body,
    tags: (row.tags ?? []).map(toTag),
    openUntil: toIso(row.openUntil),
    isClosed,
    isFull,
    commentCount: row.activeCommentCount ?? 0,
    isOwn,
    hasCommented,
    editsRemaining: isOwn ? editsRemaining : null,
    createdAt: toIso(row.creationDate),
    updatedAt: toIso(row.lastModifiedDate),
  };
}

export function toBottleComment(row, { viewerId = null } = {}) {
  return {
    id: row.id,
    bottleId: row.bottleId,
    body: row.body,
    isOwn: viewerId !== null && row.userId === viewerId,
    createdAt: toIso(row.creationDate),
    updatedAt: toIso(row.lastModifiedDate),
  };
}

export function toReportReason(row) {
  return {
    code: row.code,
    displayName: row.displayName,
    description: row.description ?? null,
  };
}

export function toReport(row) {
  return {
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    reason: {
      code: row.reasonCode,
      displayName: row.reasonDisplayName,
    },
    details: row.details ?? null,
    status: row.status,
    createdAt: toIso(row.creationDate),
  };
}

export function toAdminReport(row, { target = null, targetAuthorId = null } = {}) {
  return {
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    target,
    targetAuthorId,
    reason: {
      code: row.reasonCode,
      displayName: row.reasonDisplayName,
    },
    details: row.details ?? null,
    status: row.status,
    resolution: row.resolution ?? null,
    handledAt: toIso(row.handledAt),
    createdAt: toIso(row.creationDate),
  };
}

export function toUserBlock(row) {
  return {
    username: row.username,
    blockedAt: toIso(row.creationDate),
  };
}

export function toAccountBan(row) {
  return {
    id: row.id,
    userId: row.userId,
    reason: row.reason ?? null,
    expiresAt: toIso(row.expiresAt),
    revokedAt: toIso(row.revokedAt),
    createdAt: toIso(row.creationDate),
  };
}
