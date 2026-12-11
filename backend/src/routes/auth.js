import { Router } from 'express';
import { z } from 'zod';
import { clearAuthCookies, setAuthCookies } from '../lib/cookies.js';
import { parse } from '../lib/validation.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

// Request schemas validate shape and basic formatting. Semantic rules such as
// password policy, username uniqueness, and email normalization live in the
// auth service so they are shared with unit tests.
const emailSchema = z.object({
  email: z.email().max(254),
});

const registerSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(1024),
  username: z.string().max(100).optional(),
});

const emailVerificationConfirmSchema = z.object({
  email: z.email().max(254),
  code: z.string().min(1).max(20),
});

const loginSchema = z.object({
  account: z.string().min(1).max(254),
  password: z.string().min(1).max(1024),
});

const passwordResetConfirmSchema = z.object({
  email: z.email().max(254),
  code: z.string().min(1).max(20),
  newPassword: z.string().min(1).max(1024),
});

const loginSelectionSchema = z.object({
  selectionToken: z.string().min(1).max(4096),
  accountType: z.enum(['regular', 'admin', 'dev']),
});

/** Routes under /v1/auth. All are public; cookies carry the session. */
export function createAuthRouter({ config, auth }) {
  const router = Router();
  router.use(createRateLimiter(config.rateLimit));

  // Creates the account and sends a verification code; no session is created.
  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const body = parse(registerSchema, req.body);
      const user = await auth.register(body);
      res.set('Cache-Control', 'no-store');
      res.status(201).json({ user });
    }),
  );

  // Always 202: the response must not reveal whether the email exists.
  router.post(
    '/email-verification/request',
    asyncHandler(async (req, res) => {
      const body = parse(emailSchema, req.body);
      await auth.requestEmailVerification(body);
      res.status(202).end();
    }),
  );

  router.post(
    '/email-verification/confirm',
    asyncHandler(async (req, res) => {
      const body = parse(emailVerificationConfirmSchema, req.body);
      await auth.confirmEmailVerification(body);
      res.status(204).end();
    }),
  );

  // Verifies credentials and sets both auth cookies.
  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const body = parse(loginSchema, req.body);
      const { user, session } = await auth.login(body);
      setAuthCookies(res, session, config);
      res.set('Cache-Control', 'no-store');
      res.status(200).json({ user });
    }),
  );

  // Completes login after ACCOUNT_SELECTION_REQUIRED. The short-lived, signed
  // selection token proves which account types matched the credentials.
  router.post(
    '/login/select',
    asyncHandler(async (req, res) => {
      const body = parse(loginSelectionSchema, req.body);
      const { user, session } = await auth.selectAccount(body);
      setAuthCookies(res, session, config);
      res.set('Cache-Control', 'no-store');
      res.status(200).json({ user });
    }),
  );

  // Exchanges a valid refresh cookie for a new access cookie. The refresh token
  // value is not rotated; only its sliding expiry is extended.
  router.post(
    '/refresh',
    asyncHandler(async (req, res) => {
      try {
        const session = await auth.refresh({ refreshToken: req.cookies ? req.cookies.refresh_token : undefined });
        setAuthCookies(res, session, config);
        res.set('Cache-Control', 'no-store');
        res.status(204).end();
      } catch (error) {
        // Never leave stale cookies after a failed refresh.
        clearAuthCookies(res, config);
        throw error;
      }
    }),
  );

  // Idempotent: deletes the presented refresh token (if any) and clears cookies.
  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      await auth.logout({ refreshToken: req.cookies ? req.cookies.refresh_token : undefined });
      clearAuthCookies(res, config);
      res.set('Cache-Control', 'no-store');
      res.status(204).end();
    }),
  );

  // Always 202: the response must not reveal whether the email exists.
  router.post(
    '/password-reset/request',
    asyncHandler(async (req, res) => {
      const body = parse(emailSchema, req.body);
      await auth.requestPasswordReset(body);
      res.status(202).end();
    }),
  );

  // Resets the password, revokes all refresh tokens, and clears cookies.
  router.post(
    '/password-reset/confirm',
    asyncHandler(async (req, res) => {
      const body = parse(passwordResetConfirmSchema, req.body);
      await auth.confirmPasswordReset(body);
      clearAuthCookies(res, config);
      res.set('Cache-Control', 'no-store');
      res.status(204).end();
    }),
  );

  return router;
}
