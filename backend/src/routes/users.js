import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  authenticate,
  requireActiveAccount,
  requireRegularAccount,
  requireStoredAccount,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const deletionSchema = z.object({
  keepPosts: z.boolean(),
});

function repeatedQuery(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return Array.isArray(value) ? value : [value];
}

const feedQuerySchema = z.object({
  q: z.string().max(200).optional(),
  tag: z.preprocess(repeatedQuery, z.array(z.string().max(50)).max(15).optional()),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const ownPostsQuerySchema = z.object({
  visibility: z.enum(['public', 'private']).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const listQuerySchema = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const postParamsSchema = z.object({ postId: z.uuid() });
const usernameParamsSchema = z.object({ username: z.string().min(1).max(100) });
const blockSchema = z.object({ username: z.string().min(1).max(100) });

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
export function createUsersRouter({ config, auth, repos, community }) {
  const router = Router();
  router.use(authenticate({ config, repos }));
  const communityLimiter = createRateLimiter(config.rateLimit);
  const requireStored = [requireActiveAccount, requireStoredAccount];
  const communityGuard = [communityLimiter, ...requireStored];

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

  // ---------------------------------------------------------------------
  // Personalized community views
  // ---------------------------------------------------------------------

  router.get(
    '/me/tree-hollow/feed',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const query = parse(feedQuerySchema, req.query);
      const result = await community.listTreeHollowFeed({
        actor: req.user,
        q: query.q,
        tags: query.tag,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/me/tree-hollow/posts',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const query = parse(ownPostsQuerySchema, req.query);
      const result = await community.listOwnTreeHollowPosts({
        actor: req.user,
        visibility: query.visibility,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/me/tree-hollow/posts/:postId',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      const post = await community.getOwnTreeHollowPost({ postId, actor: req.user });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(post);
    }),
  );

  router.get(
    '/me/tree-hollow/posts/:postId/comments',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const { postId } = parse(postParamsSchema, req.params);
      const query = parse(listQuerySchema, req.query);
      const result = await community.listOwnTreeHollowComments({
        postId,
        actor: req.user,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/me/bottles',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await community.listOwnBottles({
        actor: req.user,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/me/bottles/commented',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await community.listCommentedBottles({
        actor: req.user,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.get(
    '/me/blocks',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const query = parse(listQuerySchema, req.query);
      const result = await community.listUserBlocks({
        actor: req.user,
        cursor: query.cursor,
        limit: query.limit,
      });
      res.set('Cache-Control', 'no-store');
      res.status(200).json(result);
    }),
  );

  router.post(
    '/me/blocks',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const body = parse(blockSchema, req.body);
      const result = await community.createUserBlock({
        actor: req.user,
        username: body.username,
      });
      res.set('Cache-Control', 'no-store');
      res.status(result.created ? 201 : 200).json(result.block);
    }),
  );

  router.delete(
    '/me/blocks/:username',
    ...communityGuard,
    asyncHandler(async (req, res) => {
      const { username } = parse(usernameParamsSchema, req.params);
      await community.deleteUserBlock({ actor: req.user, username });
      res.status(204).end();
    }),
  );

  return router;
}
