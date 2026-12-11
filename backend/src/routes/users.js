import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  authenticate,
  requireActiveAccount,
  requireRegularAccount,
} from '../middleware/auth.js';

const deletionSchema = z.object({
  keepPosts: z.boolean(),
});

/**
 * Routes under /v1/users.
 *
 * Every route requires authentication. Most routes also require an active
 * account, but the deletion-request route intentionally does not: a second
 * request from a stalled account must reach the handler and return
 * DELETION_ALREADY_REQUESTED rather than ACCOUNT_PENDING_DELETION. That route
 * is restricted to regular accounts; admins are deleted by other admins and
 * the dev account must not use persisted user-owned resources.
 */
export function createUsersRouter({ config, auth, repos }) {
  const router = Router();
  router.use(authenticate({ config, repos }));

  router.get(
    '/me',
    requireActiveAccount,
    asyncHandler(async (req, res) => {
      const user = await auth.getMe({ userId: req.user.id, accountType: req.user.accountType });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(user);
    }),
  );

  router.post(
    '/me/deletion-request',
    requireRegularAccount,
    asyncHandler(async (req, res) => {
      const body = parse(deletionSchema, req.body);
      const request = await auth.requestDeletion({ userId: req.user.id, keepPosts: body.keepPosts });
      // The access token intentionally remains valid until it expires; the
      // account-status check is what stalls the account.
      res.set('Cache-Control', 'no-store');
      res.status(201).json(request);
    }),
  );

  return router;
}
