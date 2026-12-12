import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  authenticate,
  requireActiveAccount,
  requireStoredAccount,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const createReportSchema = z.object({
  targetType: z.enum(['tree_hollow_post', 'tree_hollow_comment', 'bottle', 'bottle_comment']),
  targetId: z.uuid(),
  reasonCode: z.string().max(50),
  details: z.string().max(2000).nullable().optional(),
});

/** Public report reasons and authenticated report creation under /v1. */
export function createReportsRouter({ config, community, repos }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));

  router.get(
    '/report-reasons',
    asyncHandler(async (req, res) => {
      const result = await community.listReportReasons();
      res.status(200).json(result);
    }),
  );

  router.post(
    '/reports',
    authenticate({ config, repos }),
    requireActiveAccount,
    requireStoredAccount,
    asyncHandler(async (req, res) => {
      const body = parse(createReportSchema, req.body);
      const report = await community.createReport({
        actor: req.user,
        targetType: body.targetType,
        targetId: body.targetId,
        reasonCode: body.reasonCode,
        details: body.details,
      });
      res.set('Cache-Control', 'no-store');
      res.status(201).json(report);
    }),
  );

  return router;
}
