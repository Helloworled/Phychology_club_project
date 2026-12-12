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

function repeatedQuery(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return Array.isArray(value) ? value : [value];
}

const listQuerySchema = z.object({
  q: z.string().max(200).optional(),
  tag: z.preprocess(repeatedQuery, z.array(z.string().max(50)).max(15).optional()),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const postParamsSchema = z.object({ postId: z.uuid() });
const commentParamsSchema = z.object({ commentId: z.uuid() });

const createPostSchema = z.object({
  title: z.string().max(250).nullable().optional(),
  body: z.string().max(25000),
  visibility: z.enum(['public', 'private']).optional(),
  tags: z.array(z.string().max(50)).max(15).optional(),
});

const updatePostSchema = z.object({
  title: z.string().max(250).nullable().optional(),
  body: z.string().max(25000).optional(),
  visibility: z.enum(['public', 'private']).optional(),
  tags: z.array(z.string().max(50)).max(15).optional(),
});

const createCommentSchema = z.object({
  body: z.string().max(25000),
  parentCommentId: z.uuid().nullable().optional(),
  reactionLabel: z
    .enum(['shared_experience', 'understand_you', 'different_perspective', 'have_a_question'])
    .nullable()
    .optional(),
});

const updateCommentSchema = z.object({
  body: z.string().max(25000).optional(),
  reactionLabel: z
    .enum(['shared_experience', 'understand_you', 'different_perspective', 'have_a_question'])
    .nullable()
    .optional(),
});

/**
 * Tree-hollow routes under /v1/tree-hollow.
 *
 * Reads are public and deliberately ignore cookies. Writes require an active,
 * stored account and are additionally rejected while the account is banned.
 */
export function createTreeHollowRouter({ config, community, repos }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));
  const requireStored = [
    authenticate({ config, repos }),
    requireActiveAccount,
    requireStoredAccount,
  ];

  router.get(
    '/posts',
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await community.listTreeHollowPosts({
        q: query.q,
        tags: query.tag,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.status(200).json(result);
    }),
  );

  router.get(
    '/posts/:postId',
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      const post = await community.getTreeHollowPost({ postId });
      res.status(200).json(post);
    }),
  );

  router.get(
    '/posts/:postId/comments',
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      const query = parse(listQuerySchema, req.query);
      const result = await community.listTreeHollowComments({
        postId,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.status(200).json(result);
    }),
  );

  router.post(
    '/posts',
    ...requireStored,
    asyncHandler(async (req, res) => {
      const body = parse(createPostSchema, req.body);
      const post = await community.createTreeHollowPost({
        actor: req.user,
        title: body.title,
        body: body.body,
        visibility: body.visibility,
        tags: body.tags,
      });
      res.status(201).json(post);
    }),
  );

  router.patch(
    '/posts/:postId',
    ...requireStored,
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      const body = parse(updatePostSchema, req.body);
      await community.updateTreeHollowPost({ postId, actor: req.user, patch: body });
      res.status(204).end();
    }),
  );

  router.delete(
    '/posts/:postId',
    ...requireStored,
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      await community.deleteTreeHollowPost({ postId, actor: req.user });
      res.status(204).end();
    }),
  );

  router.post(
    '/posts/:postId/comments',
    ...requireStored,
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      const body = parse(createCommentSchema, req.body);
      const comment = await community.createTreeHollowComment({
        postId,
        actor: req.user,
        body: body.body,
        parentCommentId: body.parentCommentId,
        reactionLabel: body.reactionLabel,
      });
      res.status(201).json(comment);
    }),
  );

  router.patch(
    '/comments/:commentId',
    ...requireStored,
    asyncHandler(async (req, res) => {
      const { commentId } = parse(commentParamsSchema, req.params);
      const body = parse(updateCommentSchema, req.body);
      await community.updateTreeHollowComment({
        commentId,
        actor: req.user,
        patch: body,
      });
      res.status(204).end();
    }),
  );

  router.delete(
    '/comments/:commentId',
    ...requireStored,
    asyncHandler(async (req, res) => {
      const { commentId } = parse(commentParamsSchema, req.params);
      await community.deleteTreeHollowComment({ commentId, actor: req.user });
      res.status(204).end();
    }),
  );

  return router;
}
