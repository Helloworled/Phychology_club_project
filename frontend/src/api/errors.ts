export interface ApiFieldError {
  field: string
  issue: string
}

export interface ApiErrorDetails {
  [key: string]: unknown
}

/** Stable, user-facing messages for the API error code contract. */
const CODE_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Incorrect account or password.',
  INVALID_REFRESH_TOKEN: 'Your session has expired. Please sign in again.',
  INVALID_SELECTION_TOKEN: 'The account selection expired. Please sign in again.',
  EMAIL_NOT_VERIFIED: 'Please verify your email before signing in.',
  ACCOUNT_PENDING_DELETION: 'This account is scheduled for deletion and cannot be used.',
  ACCOUNT_BANNED: 'Your account is banned from creating or editing content.',
  INVALID_OR_EXPIRED_CODE: 'That code is invalid or has expired.',
  CSRF_REJECTED: 'The request could not be verified. Refresh the page and try again.',
  FORBIDDEN: 'You are not allowed to do this.',
  CANNOT_DELETE_SELF: 'You cannot delete your own account.',
  CANNOT_BLOCK_SELF: 'You cannot block yourself.',
  CANNOT_BAN_SELF: 'You cannot ban yourself.',
  CANNOT_REPORT_SELF: 'You cannot report your own content.',
  USERNAME_TAKEN: 'That username is already taken.',
  EMAIL_TAKEN: 'That email is already in use.',
  DELETION_ALREADY_REQUESTED: 'A deletion request is already pending.',
  DELETION_NOT_REVERSIBLE: 'The scheduled deletion time has passed.',
  ALREADY_REPORTED: 'You have already reported this.',
  REPORT_ALREADY_HANDLED: 'This report has already been handled.',
  ALREADY_BANNED: 'This account already has an active ban.',
  BOTTLE_EDIT_LIMIT_REACHED: 'This bottle has already been edited three times.',
  BOTTLE_ALREADY_COMMENTED: 'You already commented on this bottle.',
  BOTTLE_COMMENT_LIMIT_REACHED: 'This bottle has reached its comment limit.',
  BOTTLE_CLOSED: 'This bottle is closed.',
  TARGET_HAS_NO_AUTHOR: 'The reported content has no author to ban.',
  NOTIFICATION_NOT_FOUND: 'That notification could not be found.',
  NO_DELETION_REQUEST: 'There is no pending deletion request.',
  USER_NOT_FOUND: 'That user could not be found.',
  TREE_HOLLOW_POST_NOT_FOUND: 'That post could not be found.',
  TREE_HOLLOW_COMMENT_NOT_FOUND: 'That comment could not be found.',
  BOTTLE_NOT_FOUND: 'That bottle could not be found.',
  BOTTLE_COMMENT_NOT_FOUND: 'That comment could not be found.',
  REPORT_NOT_FOUND: 'That report could not be found.',
  ACCOUNT_BAN_NOT_FOUND: 'That ban could not be found.',
  TARGET_NOT_FOUND: 'The reported content could not be found.',
  VALIDATION_ERROR: 'Please check the highlighted fields.',
  PAYLOAD_TOO_LARGE: 'That is too large to submit.',
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
  NOT_FOUND: 'The requested resource could not be found.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  BOTTLE_CREATION_LIMIT_REACHED: 'You have reached the daily bottle creation limit.',
  BOTTLE_PICKUP_LIMIT_REACHED: 'You have reached the daily bottle pickup limit.',
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown
  readonly retryAfter: number | null
  readonly fieldErrors: ApiFieldError[]

  constructor(args: {
    status: number
    code: string
    message: string
    details?: unknown
    retryAfter?: number | null
  }) {
    super(args.message)
    this.name = 'ApiError'
    this.status = args.status
    this.code = args.code
    this.details = args.details ?? null
    this.retryAfter = args.retryAfter ?? null
    this.fieldErrors = normalizeFieldErrors(this.details)
  }

  get isRateLimited(): boolean {
    return this.status === 429
  }

  get isNotFound(): boolean {
    return this.status === 404
  }

  /** Field errors when `details` is an array; otherwise an empty map. */
  fieldError(field: string): string | undefined {
    return this.fieldErrors.find((entry) => entry.field === field)?.issue
  }
}

export function normalizeFieldErrors(details: unknown): ApiFieldError[] {
  if (!Array.isArray(details)) return []
  const result: ApiFieldError[] = []
  for (const entry of details) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const field = record.field
    const issue = record.issue
    if (typeof field === 'string' && typeof issue === 'string') {
      result.push({ field, issue })
    }
  }
  return result
}

/** Extract the login account-selection payload from an ACCOUNT_SELECTION_REQUIRED error. */
export function getLoginSelection(error: unknown): {
  selectionToken: string
  accounts: { accountType: string }[]
} | null {
  if (!(error instanceof ApiError) || error.code !== 'ACCOUNT_SELECTION_REQUIRED') return null
  const details = error.details
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null
  const record = details as Record<string, unknown>
  const token = record.selectionToken
  const accounts = record.accounts
  if (typeof token !== 'string' || !Array.isArray(accounts)) return null
  const parsed = accounts
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({ accountType: String(item.accountType ?? '') }))
    .filter((item) => item.accountType.length > 0)
  if (parsed.length === 0) return null
  return { selectionToken: token, accounts: parsed }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof Error && error.name === 'AbortError') {
    return new ApiError({ status: 0, code: 'ABORTED', message: 'Request cancelled.' })
  }
  return new ApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'Unable to reach the server. Check your connection and try again.',
  })
}

/** Map an error to a message safe to show in the UI. */
export function userMessageFor(error: unknown, fallback = 'Something went wrong.'): string {
  const apiError = toApiError(error)
  if (apiError.retryAfter !== null) {
    const suffix = ` Try again in ${apiError.retryAfter}s.`
    if (apiError.code === 'BOTTLE_CREATION_LIMIT_REACHED') {
      return `You have reached the daily bottle creation limit.${suffix}`
    }
    if (apiError.code === 'BOTTLE_PICKUP_LIMIT_REACHED') {
      return `You have reached the daily bottle pickup limit.${suffix}`
    }
    if (apiError.code === 'RATE_LIMITED' || apiError.status === 429) {
      return `Too many requests.${suffix}`
    }
  }
  const mapped = CODE_MESSAGES[apiError.code]
  if (mapped && (apiError.code !== 'INTERNAL_ERROR' || !apiError.message)) return mapped
  if (apiError.code === 'ABORTED') return 'Request cancelled.'
  if (apiError.message && apiError.status > 0) return apiError.message
  if (apiError.message) return apiError.message
  return fallback
}
