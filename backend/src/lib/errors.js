/**
 * Application error types.
 *
 * `AppError` instances are converted to the documented API error envelope by
 * the error-handling middleware. Prefer the `errors.*` helpers below so status
 * codes and stable error codes stay consistent across endpoints.
 */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    // Optional field-level or error-specific payload shown to clients.
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export const errors = {
  validation(message = 'Request validation failed.', details) {
    return new AppError(422, 'VALIDATION_ERROR', message, details);
  },
  unauthorized(message = 'Authentication required.') {
    return new AppError(401, 'UNAUTHORIZED', message);
  },
  invalidCredentials() {
    return new AppError(401, 'INVALID_CREDENTIALS', 'The account or password is incorrect.');
  },
  invalidRefreshToken() {
    return new AppError(401, 'INVALID_REFRESH_TOKEN', 'The refresh token is missing, expired, or revoked.');
  },
  invalidSelectionToken() {
    return new AppError(401, 'INVALID_SELECTION_TOKEN', 'The selection token is invalid or expired.');
  },
  accountSelectionRequired(details) {
    return new AppError(
      409,
      'ACCOUNT_SELECTION_REQUIRED',
      'Multiple accounts match these credentials.',
      details,
    );
  },
  cannotDeleteSelf() {
    return new AppError(403, 'CANNOT_DELETE_SELF', 'You cannot delete your own account.');
  },
  deletionNotReversible() {
    return new AppError(409, 'DELETION_NOT_REVERSIBLE', 'The scheduled deletion time has passed.');
  },
  noDeletionRequest() {
    return new AppError(404, 'NO_DELETION_REQUEST', 'No pending deletion request exists.');
  },
  userNotFound() {
    return new AppError(404, 'USER_NOT_FOUND', 'User does not exist.');
  },
  notificationNotFound() {
    return new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification does not exist.');
  },
  invalidCursor() {
    return new AppError(422, 'VALIDATION_ERROR', 'Request validation failed.', [
      { field: 'cursor', issue: 'Invalid cursor.' },
    ]);
  },
  csrfRejected() {
    return new AppError(403, 'CSRF_REJECTED', 'CSRF validation failed.');
  },
  forbidden(message = 'You are not allowed to perform this action.') {
    return new AppError(403, 'FORBIDDEN', message);
  },
  accountPendingDeletion() {
    return new AppError(
      403,
      'ACCOUNT_PENDING_DELETION',
      'The account has a pending deletion request and cannot be used.',
    );
  },
  emailNotVerified() {
    return new AppError(403, 'EMAIL_NOT_VERIFIED', 'The account email has not been verified.');
  },
  usernameTaken() {
    return new AppError(409, 'USERNAME_TAKEN', 'The username is already in use.');
  },
  emailTaken() {
    return new AppError(409, 'EMAIL_TAKEN', 'The email is already in use.');
  },
  deletionAlreadyRequested() {
    return new AppError(409, 'DELETION_ALREADY_REQUESTED', 'A deletion request is already pending.');
  },
  invalidOrExpiredCode() {
    return new AppError(
      400,
      'INVALID_OR_EXPIRED_CODE',
      'The verification code is invalid, expired, or already used.',
    );
  },
  rateLimited(retryAfterSeconds) {
    const error = new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    // The error handler turns this into a Retry-After header.
    if (retryAfterSeconds !== undefined) error.retryAfterSeconds = retryAfterSeconds;
    return error;
  },
  accountBanned() {
    return new AppError(403, 'ACCOUNT_BANNED', 'The account is banned from creating or editing blog content.');
  },
  cannotBlockSelf() {
    return new AppError(403, 'CANNOT_BLOCK_SELF', 'You cannot block your own account.');
  },
  cannotBanSelf() {
    return new AppError(403, 'CANNOT_BAN_SELF', 'You cannot ban your own account.');
  },
  cannotReportSelf() {
    return new AppError(403, 'CANNOT_REPORT_SELF', 'You cannot report your own content.');
  },
  treeHollowPostNotFound() {
    return new AppError(404, 'TREE_HOLLOW_POST_NOT_FOUND', 'Tree-hollow post does not exist.');
  },
  treeHollowCommentNotFound() {
    return new AppError(404, 'TREE_HOLLOW_COMMENT_NOT_FOUND', 'Tree-hollow comment does not exist.');
  },
  bottleNotFound() {
    return new AppError(404, 'BOTTLE_NOT_FOUND', 'Bottle does not exist.');
  },
  bottleCommentNotFound() {
    return new AppError(404, 'BOTTLE_COMMENT_NOT_FOUND', 'Bottle comment does not exist.');
  },
  reportNotFound() {
    return new AppError(404, 'REPORT_NOT_FOUND', 'Report does not exist.');
  },
  accountBanNotFound() {
    return new AppError(404, 'ACCOUNT_BAN_NOT_FOUND', 'Account ban does not exist for the target user.');
  },
  targetNotFound() {
    return new AppError(404, 'TARGET_NOT_FOUND', 'Reported target does not exist.');
  },
  alreadyReported() {
    return new AppError(409, 'ALREADY_REPORTED', 'You already reported this target.');
  },
  reportAlreadyHandled() {
    return new AppError(409, 'REPORT_ALREADY_HANDLED', 'The report has already been handled.');
  },
  alreadyBanned() {
    return new AppError(409, 'ALREADY_BANNED', 'The target account already has an active ban.');
  },
  targetHasNoAuthor() {
    return new AppError(409, 'TARGET_HAS_NO_AUTHOR', 'The reported content has no author to ban.');
  },
  bottleEditLimitReached() {
    return new AppError(409, 'BOTTLE_EDIT_LIMIT_REACHED', 'The bottle has already been edited three times.');
  },
  bottleAlreadyCommented() {
    return new AppError(409, 'BOTTLE_ALREADY_COMMENTED', 'You already commented on this bottle.');
  },
  bottleCommentLimitReached() {
    return new AppError(409, 'BOTTLE_COMMENT_LIMIT_REACHED', 'The bottle already has 150 active comments.');
  },
  bottleClosed() {
    return new AppError(409, 'BOTTLE_CLOSED', 'The bottle is closed and cannot receive new comments.');
  },
  bottleCreationLimitReached(retryAfterSeconds) {
    const error = new AppError(
      429,
      'BOTTLE_CREATION_LIMIT_REACHED',
      'The user reached the daily limit of 3 bottle creations.',
    );
    if (retryAfterSeconds !== undefined) error.retryAfterSeconds = retryAfterSeconds;
    return error;
  },
  bottlePickupLimitReached(retryAfterSeconds) {
    const error = new AppError(
      429,
      'BOTTLE_PICKUP_LIMIT_REACHED',
      'The user reached the daily limit of 20 counted bottle pickups.',
    );
    if (retryAfterSeconds !== undefined) error.retryAfterSeconds = retryAfterSeconds;
    return error;
  },
};
