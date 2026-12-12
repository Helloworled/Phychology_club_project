import { Router } from 'express';
import { z } from 'zod';
import { booleanQueryParam, parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  authenticate,
  requireActiveAccount,
  requireStoredAccount,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const listQuerySchema = z.object({
  unreadOnly: booleanQueryParam,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const notificationParamsSchema = z.object({ notificationId: z.uuid() });

const markReadSchema = z.object({
  isRead: z.boolean(),
});

/**
 * Regular-user notification routes under /v1/notifications.
 *
 * Notifications are a persisted user-owned resource, so the synthetic dev
 * account (which has no users row) is rejected. Pending-deletion accounts are
 * stalled by `requireActiveAccount` like every other authenticated endpoint.
 */
export function createNotificationsRouter({ config, notifications, repos }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));
  router.use(authenticate({ config, repos }));
  router.use(requireActiveAccount);
  router.use(requireStoredAccount);

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await notifications.listForUser({
        userId: req.user.id,
        unreadOnly: query.unreadOnly ?? false,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  // Declared before /:notificationId so the literal path is not captured as an id.
  router.get(
    '/unread-count',
    asyncHandler(async (req, res) => {
      const result = await notifications.unreadCount({ userId: req.user.id });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/:notificationId',
    asyncHandler(async (req, res) => {
      const { notificationId } = parse(notificationParamsSchema, req.params);
      const notification = await notifications.getForUser({
        userId: req.user.id,
        notificationId,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(notification);
    }),
  );

  router.patch(
    '/:notificationId',
    asyncHandler(async (req, res) => {
      const { notificationId } = parse(notificationParamsSchema, req.params);
      const body = parse(markReadSchema, req.body);
      await notifications.setReadForUser({
        userId: req.user.id,
        notificationId,
        isRead: body.isRead,
      });
      res.status(204).end();
    }),
  );

  router.post(
    '/read-all',
    asyncHandler(async (req, res) => {
      await notifications.markAllRead({ userId: req.user.id });
      res.status(204).end();
    }),
  );

  router.delete(
    '/:notificationId',
    asyncHandler(async (req, res) => {
      const { notificationId } = parse(notificationParamsSchema, req.params);
      await notifications.deleteForUser({
        userId: req.user.id,
        notificationId,
      });
      res.status(204).end();
    }),
  );

  return router;
}
