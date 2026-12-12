import { DEV_ACCOUNT_ID, getDevUser } from '../lib/devAccount.js';
import { errors } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { asyncHandler } from './asyncHandler.js';

/**
 * Authenticate a request from the `access_token` cookie.
 *
 * On success, attaches the loaded user to `req.user` and whether the account
 * has a pending deletion to `req.pendingDeletion`. Pending-deletion accounts
 * are deliberately not rejected here: most routes should use
 * `requireActiveAccount`, but the deletion-request endpoint must still be able
 * to reach its handler and return DELETION_ALREADY_REQUESTED.
 *
 * The synthetic dev account has no users row. A valid token with
 * `accountType = "dev"` is only accepted while the dev account is enabled.
 */
export function authenticate({ config, repos }) {
  return asyncHandler(async (req, res, next) => {
    const token = req.cookies ? req.cookies.access_token : undefined;
    if (!token) {
      throw errors.unauthorized();
    }

    let payload;
    try {
      payload = verifyAccessToken(token, config);
    } catch {
      // Missing, expired, or tampered-with tokens are all unauthorized.
      throw errors.unauthorized();
    }

    if (payload.accountType === 'dev') {
      // Only the synthetic subject may carry a dev token, and only while the
      // dev account is enabled.
      if (!config.devAccount.enabled || payload.userId !== DEV_ACCOUNT_ID) {
        throw errors.unauthorized();
      }
      req.user = getDevUser(config);
      req.pendingDeletion = false;
      return next();
    }

    // A valid token can outlive the user row (e.g. after permanent deletion).
    const user = await repos.users.findById(payload.userId);
    if (!user) {
      throw errors.unauthorized();
    }

    req.user = user;
    req.pendingDeletion = Boolean(await repos.accountDeletions.findByUserId(user.id));
    return next();
  });
}

/** Reject accounts that have a pending deletion with ACCOUNT_PENDING_DELETION. */
export function requireActiveAccount(req, res, next) {
  if (req.pendingDeletion) {
    return next(errors.accountPendingDeletion());
  }
  return next();
}

/**
 * Allow only admin accounts. The dev account is granted admin-level
 * authorization for maintenance and deployment tasks, but it still cannot use
 * persisted user-owned resources (enforced by the route guards).
 */
export function requireAdmin(req, res, next) {
  if (req.user.accountType !== 'admin' && req.user.accountType !== 'dev') {
    return next(errors.forbidden());
  }
  return next();
}

/** Allow only regular accounts (self-service flows such as deletion). */
export function requireRegularAccount(req, res, next) {
  if (req.user.accountType !== 'regular') {
    return next(errors.forbidden('Only regular accounts can perform this action.'));
  }
  return next();
}

/**
 * Allow only accounts that have a persisted `users` row. The synthetic dev
 * account has no row and must not use persisted user-owned resources such as
 * notifications.
 */
export function requireStoredAccount(req, res, next) {
  if (req.user.accountType === 'dev') {
    return next(errors.forbidden('The dev account cannot use persisted user-owned resources.'));
  }
  return next();
}
