import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { authenticate, requireActiveAccount, requireAdmin } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const listQuerySchema = z.object({
  q: z.string().max(254).optional(),
  accountType: z.enum(['regular', 'admin']).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const createAdminSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(1024),
  username: z.string().max(100).optional(),
});

const userIdParamsSchema = z.object({ userId: z.uuid() });

/**
 * Admin-only user management routes under /v1/admin.
 *
 * All routes require authentication plus admin authorization. The dev account
 * is granted admin-level access for maintenance tasks.
 */
export function createAdminRouter({ config, admin, repos }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));
  router.use(authenticate({ config, repos }));
  router.use(requireActiveAccount);
  router.use(requireAdmin);

  // List and search users (regular and admin). The dev account is not stored
  // in the users table, so it never appears here.
  router.get(
    '/users',
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await admin.listUsers(query);
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  // Create an admin account. The server assigns accountType = "admin".
  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      const body = parse(createAdminSchema, req.body);
      const user = await admin.createAdmin(body);
      res.set('Cache-Control', 'no-store');
      res.status(201).json(user);
    }),
  );

  // Inspect a regular user's pending deletion request.
  router.get(
    '/users/:userId/deletion-request',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      const request = await admin.getDeletionRequest({ userId });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(request);
    }),
  );

  // Revert a pending deletion before its scheduled time.
  router.delete(
    '/users/:userId/deletion-request',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      await admin.revertDeletionRequest({ userId });
      res.status(204).end();
    }),
  );

  // Permanently delete another admin account.
  router.delete(
    '/users/:userId',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      await admin.deleteAdmin({ requesterId: req.user.id, userId });
      res.status(204).end();
    }),
  );

  return router;
}
