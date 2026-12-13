export type AccountType = 'regular' | 'admin' | 'dev'

export interface User {
  id: string
  username: string
  email: string
  emailVerified: boolean
  accountType: AccountType
  createdAt: string
}

export interface CursorPage<T> {
  items: T[]
  nextCursor: string | null
}

export interface CursorParams {
  cursor?: string | null
  limit?: number
}

export interface DeletionRequest {
  requestedAt: string
  scheduledDeletionAt: string
  keepPosts: boolean
}

export type NotificationType = 'error' | 'warning' | 'message' | 'admin_message'
export type NotificationPriority = 'high' | 'medium' | 'low'

export interface AppNotification {
  id: string
  type: NotificationType
  title?: string | null
  body: string
  priority: NotificationPriority
  isRead: boolean
  createdAt: string
}

export interface Tag {
  id: string
  name: string
}

export type PostVisibility = 'public' | 'private'

export interface TreeHollowPost {
  id: string
  title: string | null
  body: string
  visibility: PostVisibility
  tags: Tag[]
  authorNickname: string | null
  createdAt: string
  updatedAt: string
}

export type ReactionLabel =
  'shared_experience' | 'understand_you' | 'different_perspective' | 'have_a_question'

export interface TreeHollowComment {
  id: string
  postId: string
  parentCommentId: string | null
  reactionLabel: ReactionLabel | null
  body: string | null
  authorNickname: string | null
  isDeleted: boolean
  createdAt: string
  updatedAt: string
  replies: TreeHollowComment[]
}

export type BottleOpenFor = '1d' | '7d' | '30d' | '90d'

export interface Bottle {
  id: string
  body: string
  tags: Tag[]
  openUntil: string
  isClosed: boolean
  isFull: boolean
  commentCount: number
  isOwn: boolean
  hasCommented: boolean
  editsRemaining: number | null
  createdAt: string
  updatedAt: string
}

export interface BottleComment {
  id: string
  bottleId: string
  body: string
  isOwn: boolean
  createdAt: string
  updatedAt: string
}

export type BottlePickFilter = 'all' | 'not_commented' | 'commented'

export interface BottlePickResult {
  bottle: Bottle
  countedTowardLimit: boolean
  remainingPickups: number
}

export type ReportTargetType =
  'tree_hollow_post' | 'tree_hollow_comment' | 'bottle' | 'bottle_comment'

export interface ReportReason {
  code: string
  displayName: string
  description?: string | null
}

export type ReportStatus = 'open' | 'dismissed' | 'resolved'

export interface Report {
  id: string
  targetType: ReportTargetType
  targetId: string
  reason: Pick<ReportReason, 'code' | 'displayName'>
  details: string | null
  status: ReportStatus
  createdAt: string
}

export type ReportResolution = 'dismissed' | 'content_deleted' | 'author_banned' | null

export interface AdminReport {
  id: string
  targetType: ReportTargetType
  targetId: string
  target: Record<string, unknown> | null
  targetAuthorId: string | null
  reason: Pick<ReportReason, 'code' | 'displayName'>
  details: string | null
  status: ReportStatus
  resolution: ReportResolution
  handledAt: string | null
  createdAt: string
}

export interface UserBlock {
  username: string
  blockedAt: string
}

export interface AccountBan {
  id: string
  userId: string
  reason: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

/* Request payloads */

export interface RegisterPayload {
  email: string
  password: string
  username?: string
}

export interface LoginSelectionAccount {
  accountType: AccountType
}

export interface LoginSelection {
  selectionToken: string
  accounts: LoginSelectionAccount[]
}

export interface PostPayload {
  title?: string | null
  body: string
  visibility?: PostVisibility
  tags?: string[]
}

export interface PostUpdatePayload {
  title?: string | null
  body?: string
  visibility?: PostVisibility
  tags?: string[]
}

export interface CommentPayload {
  body: string
  parentCommentId?: string | null
  reactionLabel?: ReactionLabel | null
}

export interface CommentUpdatePayload {
  body?: string
  reactionLabel?: ReactionLabel | null
}

export interface BottlePayload {
  body: string
  tags?: string[]
  openFor?: BottleOpenFor
}

export interface BottleUpdatePayload {
  body?: string
  tags?: string[]
  openFor?: BottleOpenFor
}

export interface ReportPayload {
  targetType: ReportTargetType
  targetId: string
  reasonCode: string
  details?: string
}

export interface AdminUserPayload {
  email: string
  password: string
  username?: string
}

export interface AdminNotificationPayload {
  title?: string
  body: string
  priority?: NotificationPriority
}

export interface AdminReportActionPayload {
  action: 'dismiss' | 'delete_content' | 'ban_author'
  banExpiresAt?: string | null
  banReason?: string | null
}

export interface BanPayload {
  reason?: string | null
  expiresAt?: string | null
}

export interface ListQuery extends CursorParams {
  q?: string
  tag?: string[]
}

export interface MyPostQuery extends CursorParams {
  visibility?: PostVisibility
}

export interface NotificationQuery extends CursorParams {
  unreadOnly?: boolean
}

export interface AdminNotificationQuery extends CursorParams {
  unreadOnly?: boolean
  type?: NotificationType
  priority?: NotificationPriority
  includeDeleted?: boolean
}

export interface AdminUserQuery extends CursorParams {
  q?: string
  accountType?: AccountType
}

export interface AdminReportQuery extends CursorParams {
  status?: ReportStatus
  targetType?: ReportTargetType
}

export interface BanQuery extends CursorParams {
  activeOnly?: boolean
}
