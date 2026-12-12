import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const listQuerySchema = z.object({
  q: z.string().max(50).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Shared tag namespace for tree-hollow posts and floating-bottle themes. */
export function createTagsRouter({ config, community }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await community.listTags(query);
      res.status(200).json(result);
    }),
  );

  return router;
}
