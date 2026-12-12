import { Router } from 'express';
import { z } from 'zod';
import { booleanQueryParam, parse } from '../lib/validation.js';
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

const createNotificationSchema = z.object({
  title: z.string().max(200).optional(),
  body: z.string().min(1).max(5000),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
});

const notificationListQuerySchema = z.object({
  unreadOnly: booleanQueryParam,
  type: z.enum(['error', 'warning', 'message', 'admin_message']).optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  includeDeleted: booleanQueryParam,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const notificationQuerySchema = z.object({
  includeDeleted: booleanQueryParam,
});

const notificationParamsSchema = z.object({ notificationId: z.uuid() });

const markReadSchema = z.object({
  isRead: z.boolean(),
});

const reportListQuerySchema = z.object({
  status: z.enum(['open', 'dismissed', 'resolved']).optional(),
  targetType: z
    .enum(['tree_hollow_post', 'tree_hollow_comment', 'bottle', 'bottle_comment'])
    .optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const reportParamsSchema = z.object({ reportId: z.uuid() });

const handleReportSchema = z.object({
  action: z.enum(['dismiss', 'delete_content', 'ban_author']),
  banExpiresAt: z.string().max(50).nullable().optional(),
  banReason: z.string().max(500).nullable().optional(),
});

const banListQuerySchema = z.object({
  activeOnly: booleanQueryParam,
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const createBanSchema = z.object({
  reason: z.string().max(500).nullable().optional(),
  expiresAt: z.string().max(50).nullable().optional(),
});

const banParamsSchema = z.object({ userId: z.uuid(), banId: z.uuid() });

/**
 * Admin-only user management, notification, report, and ban routes under
 * /v1/admin.
 *
 * All routes require authentication plus admin authorization. The dev account
 * is granted admin-level access for maintenance tasks.
 */
export function createAdminRouter({ config, admin, repos, notifications, community }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));
  router.use(authenticate({ config, repos }));
  router.use(requireActiveAccount);
  router.use(requireAdmin);

  // Admin actions by the config-only dev account store no acting user.
  const actingUserId = (req) => (req.user.accountType === 'dev' ? null : req.user.id);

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

  // Create a forced `admin_message` notification for one user.
  router.post(
    '/users/:userId/notifications',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      const body = parse(createNotificationSchema, req.body);
      const notification = await notifications.createAdminMessage({ userId, ...body });
      res.set('Cache-Control', 'no-store');
      res.status(201).json(notification);
    }),
  );

  // List a target user's notifications, optionally including soft-deleted rows.
  router.get(
    '/users/:userId/notifications',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      const query = parse(notificationListQuerySchema, req.query);
      const result = await notifications.listForAdmin({
        userId,
        unreadOnly: query.unreadOnly ?? false,
        type: query.type,
        priority: query.priority,
        includeDeleted: query.includeDeleted ?? false,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/notifications/:notificationId',
    asyncHandler(async (req, res) => {
      const { notificationId } = parse(notificationParamsSchema, req.params);
      const query = parse(notificationQuerySchema, req.query);
      const notification = await notifications.getForAdmin({
        notificationId,
        includeDeleted: query.includeDeleted ?? false,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(notification);
    }),
  );

  router.patch(
    '/notifications/:notificationId',
    asyncHandler(async (req, res) => {
      const { notificationId } = parse(notificationParamsSchema, req.params);
      const body = parse(markReadSchema, req.body);
      await notifications.setReadForAdmin({ notificationId, isRead: body.isRead });
      res.status(204).end();
    }),
  );

  router.delete(
    '/notifications/:notificationId',
    asyncHandler(async (req, res) => {
      const { notificationId } = parse(notificationParamsSchema, req.params);
      await notifications.deleteForAdmin({ notificationId });
      res.status(204).end();
    }),
  );

  // ---------------------------------------------------------------------
  // Community-blog moderation
  // ---------------------------------------------------------------------

  router.get(
    '/reports',
    asyncHandler(async (req, res) => {
      const query = parse(reportListQuerySchema, req.query);
      const result = await community.listReportsForAdmin(query);
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/reports/:reportId',
    asyncHandler(async (req, res) => {
      const { reportId } = parse(reportParamsSchema, req.params);
      const report = await community.getReportForAdmin({ reportId });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(report);
    }),
  );

  router.patch(
    '/reports/:reportId',
    asyncHandler(async (req, res) => {
      const { reportId } = parse(reportParamsSchema, req.params);
      const body = parse(handleReportSchema, req.body);
      await community.handleReportForAdmin({
        reportId,
        actorId: actingUserId(req),
        action: body.action,
        banExpiresAt: body.banExpiresAt ?? null,
        banReason: body.banReason ?? null,
      });
      res.status(204).end();
    }),
  );

  router.get(
    '/users/:userId/bans',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      const query = parse(banListQuerySchema, req.query);
      const result = await community.listBansForAdmin({
        userId,
        activeOnly: query.activeOnly ?? false,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.post(
    '/users/:userId/bans',
    asyncHandler(async (req, res) => {
      const { userId } = parse(userIdParamsSchema, req.params);
      const body = parse(createBanSchema, req.body);
      const ban = await community.createBanForAdmin({
        userId,
        actorId: actingUserId(req),
        reason: body.reason ?? null,
        expiresAt: body.expiresAt ?? null,
      });
      res.set('Cache-Control', 'no-store');
      res.status(201).json(ban);
    }),
  );

  router.delete(
    '/users/:userId/bans/:banId',
    asyncHandler(async (req, res) => {
      const { userId, banId } = parse(banParamsSchema, req.params);
      await community.revokeBanForAdmin({
        userId,
        banId,
        actorId: actingUserId(req),
      });
      res.status(204).end();
    }),
  );

  return router;
}
