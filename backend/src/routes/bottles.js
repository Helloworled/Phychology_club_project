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

const bottleParamsSchema = z.object({ bottleId: z.uuid() });
const commentParamsSchema = z.object({ commentId: z.uuid() });

const listQuerySchema = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const createBottleSchema = z.object({
  body: z.string().max(25000),
  tags: z.array(z.string().max(50)).max(15).optional(),
  openFor: z.enum(['1d', '7d', '30d', '90d']).optional(),
});

const updateBottleSchema = z.object({
  body: z.string().max(25000).optional(),
  tags: z.array(z.string().max(50)).max(15).optional(),
  openFor: z.enum(['1d', '7d', '30d', '90d']).optional(),
});

const pickSchema = z.object({
  filter: z.enum(['all', 'not_commented', 'commented']).optional(),
});

const createCommentSchema = z.object({ body: z.string().max(25000) });
const updateCommentSchema = z.object({ body: z.string().max(25000) });

/** Floating-bottle routes under /v1/bottles. Every endpoint requires login. */
export function createBottlesRouter({ config, community, repos }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));
  router.use(authenticate({ config, repos }));
  router.use(requireActiveAccount);
  router.use(requireStoredAccount);

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const body = parse(createBottleSchema, req.body);
      const bottle = await community.createBottle({
        actor: req.user,
        body: body.body,
        tags: body.tags,
        openFor: body.openFor,
      });
      res.set('Cache-Control', 'no-store');
      res.status(201).json(bottle);
    }),
  );

  router.post(
    '/pick',
    asyncHandler(async (req, res) => {
      const body = parse(pickSchema, req.body);
      const result = await community.pickBottle({
        actor: req.user,
        filter: body.filter ?? 'all',
      });
      if (!result) return res.status(204).end();
      res.set('Cache-Control', 'no-store');
      return res.status(200).json(result);
    }),
  );

  router.get(
    '/:bottleId',
    asyncHandler(async (req, res) => {
      const { bottleId } = parse(bottleParamsSchema, req.params);
      const bottle = await community.getBottle({ bottleId, actor: req.user });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(bottle);
    }),
  );

  router.patch(
    '/:bottleId',
    asyncHandler(async (req, res) => {
      const { bottleId } = parse(bottleParamsSchema, req.params);
      const body = parse(updateBottleSchema, req.body);
      await community.updateBottle({ bottleId, actor: req.user, patch: body });
      res.status(204).end();
    }),
  );

  router.delete(
    '/:bottleId',
    asyncHandler(async (req, res) => {
      const { bottleId } = parse(bottleParamsSchema, req.params);
      await community.deleteBottle({ bottleId, actor: req.user });
      res.status(204).end();
    }),
  );

  router.get(
    '/:bottleId/comments',
    asyncHandler(async (req, res) => {
      const { bottleId } = parse(bottleParamsSchema, req.params);
      const query = parse(listQuerySchema, req.query);
      const result = await community.listBottleComments({
        bottleId,
        actor: req.user,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.post(
    '/:bottleId/comments',
    asyncHandler(async (req, res) => {
      const { bottleId } = parse(bottleParamsSchema, req.params);
      const body = parse(createCommentSchema, req.body);
      const comment = await community.createBottleComment({
        bottleId,
        actor: req.user,
        body: body.body,
      });
      res.set('Cache-Control', 'no-store');
      res.status(201).json(comment);
    }),
  );

  router.patch(
    '/comments/:commentId',
    asyncHandler(async (req, res) => {
      const { commentId } = parse(commentParamsSchema, req.params);
      const body = parse(updateCommentSchema, req.body);
      await community.updateBottleComment({
        commentId,
        actor: req.user,
        body: body.body,
      });
      res.status(204).end();
    }),
  );

  router.delete(
    '/comments/:commentId',
    asyncHandler(async (req, res) => {
      const { commentId } = parse(commentParamsSchema, req.params);
      await community.deleteBottleComment({ commentId, actor: req.user });
      res.status(204).end();
    }),
  );

  return router;
}
