import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/validation.js';
import { requireInternalApiKey } from '../middleware/internalApiKey.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const createNotificationSchema = z.object({
  userId: z.uuid(),
  type: z.enum(['error', 'warning', 'message']),
  title: z.string().max(200).optional(),
  body: z.string().min(1).max(5000),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
});

/**
 * Internal service-to-service routes under /v1/internal.
 *
 * This router is mounted before the public CORS and CSRF middleware and never
 * authenticates user cookies. Access is controlled by a shared API key.
 */
export function createInternalRouter({ config, notifications }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));
  router.use(requireInternalApiKey(config));

  router.post(
    '/notifications',
    asyncHandler(async (req, res) => {
      const body = parse(createNotificationSchema, req.body);
      const notification = await notifications.createInternal(body);
      res.set('Cache-Control', 'no-store');
      res.status(201).json(notification);
    }),
  );

  return router;
}
