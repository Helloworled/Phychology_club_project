/**
 * Core authentication business logic.
 *
 * Token model:
 * - Access token: a short-lived HS256 JWT containing the user id and account
 *   type. It is not stored on the server and cannot be revoked individually.
 * - Refresh token: an opaque random value. Only its SHA-256 hash is stored, and
 *   it uses a sliding expiry capped by an absolute session age. The synthetic
 *   dev account uses access-token-only sessions and has no refresh token.
 *
 * Verification codes (email verification and password reset) are stored only
 * as Argon2 hashes, are single-use, expire after a short TTL, and are deleted
 * after too many failed attempts.
 */
import { v7 as uuidv7 } from 'uuid';
import { DEV_ACCOUNT_ID, devCredentialsMatch, getDevUser } from '../lib/devAccount.js';
import { errors } from '../lib/errors.js';
import { signAccessToken } from '../lib/jwt.js';
import { checkPasswordPolicy, hashSecret, verifySecret } from '../lib/password.js';
import { signSelectionToken, verifySelectionToken } from '../lib/selectionToken.js';
import { normalizeEmail, toDeletionRequest, toPublicUser } from '../lib/serializers.js';
import { generateNumericCode, generateOpaqueToken, hashToken } from '../lib/tokens.js';
import { createAccountRecord } from './accountFactory.js';

// Re-exported for callers/tests that previously imported these from here.
export { normalizeEmail, toDeletionRequest, toPublicUser } from '../lib/serializers.js';

// Stage 1 created regular accounts; stage 2 adds admin accounts. Dev is
// config-only and has no users row.
const ACCOUNT_TYPE_REGULAR = 'regular';
const PURPOSE_EMAIL_VERIFICATION = 'email_verification';
const PURPOSE_PASSWORD_RESET = 'password_reset';

/**
 * Create the auth service.
 *
 * `clock` and `generateId` are injectable so tests can freeze time and produce
 * deterministic ids. In production the defaults (real time, UUIDv7) are used.
 */
export function createAuthService({ config, repos, mailer, clock = () => new Date(), generateId = uuidv7 }) {
  const { users, refreshTokens, verificationCodes, accountDeletions } = repos;

  function currentTime() {
    return clock();
  }

  function addSeconds(date, seconds) {
    return new Date(date.getTime() + seconds * 1000);
  }

  /**
   * Create (or replace) the active code for a user and purpose, then email it.
   * Only the hash is persisted; the plaintext code exists only in the message.
   */
  async function issueVerificationCode(user, purpose) {
    const createdAt = currentTime();
    const code = generateNumericCode(config.verificationCodeLength || 6);
    const codeHash = await hashSecret(code);
    const expirationDate = addSeconds(createdAt, config.verificationCode.ttlSeconds);

    // The (user_id, purpose) unique key ensures at most one active code.
    await verificationCodes.upsert({
      id: generateId(),
      creationDate: createdAt,
      userId: user.id,
      purpose,
      expirationDate,
      codeHash,
      attemptCount: 0,
      extraInfo: null,
    });

    await mailer.send({ to: user.email, purpose, code });
    return code;
  }

  /** Load a code if it exists and has not expired; delete it if expired. */
  async function getActiveCode(user, purpose) {
    const row = await verificationCodes.findByUserAndPurpose(user.id, purpose);
    if (!row) return null;

    if (currentTime().getTime() >= new Date(row.expirationDate).getTime()) {
      await verificationCodes.deleteById(row.id);
      return null;
    }

    return row;
  }

  /**
   * Validate a submitted code and consume it.
   *
   * On a wrong code, increments the attempt counter and deletes the row once
   * the configured maximum is reached. On success, deletes the code so it
   * cannot be reused.
   */
  async function consumeCodeOrThrow(user, purpose, code) {
    const row = await getActiveCode(user, purpose);
    if (!row) throw errors.invalidOrExpiredCode();

    const matches = await verifySecret(row.codeHash, String(code));
    if (!matches) {
      const attempts = row.attemptCount + 1;
      if (attempts >= config.verificationCode.maxAttempts) {
        await verificationCodes.deleteById(row.id);
      } else {
        await verificationCodes.updateAttempts(row.id, attempts);
      }
      throw errors.invalidOrExpiredCode();
    }

    await verificationCodes.deleteById(row.id);
    return row;
  }

  /** Reject a resend that arrives before the per-account cooldown has elapsed. */
  async function applyResendCooldown(user, purpose) {
    const existing = await verificationCodes.findByUserAndPurpose(user.id, purpose);
    if (!existing) return;

    const ageSeconds = (currentTime().getTime() - new Date(existing.creationDate).getTime()) / 1000;
    if (ageSeconds < config.verificationCode.cooldownSeconds) {
      throw errors.rateLimited(config.verificationCode.cooldownSeconds - ageSeconds);
    }
  }

  /**
   * Create a new session: a stored refresh-token hash plus a fresh access JWT.
   * The plaintext refresh token is returned so the route can set the cookie.
   */
  async function createSession(user) {
    const createdAt = currentTime();
    const refreshToken = generateOpaqueToken();
    const tokenHash = hashToken(refreshToken);
    const expirationDate = addSeconds(createdAt, config.refreshToken.slidingTtlSeconds);
    const absoluteExpirationDate = addSeconds(createdAt, config.refreshToken.absoluteTtlSeconds);

    await refreshTokens.create({
      id: generateId(),
      creationDate: createdAt,
      userId: user.id,
      expirationDate,
      absoluteExpirationDate,
      tokenHash,
      extraInfo: null,
    });

    const accessToken = signAccessToken({ userId: user.id, accountType: user.accountType }, config);
    return { accessToken, refreshToken, refreshExpiresAt: expirationDate };
  }

  /**
   * The dev account has no users row and no refresh token: it is
   * access-token-only by design.
   */
  function createDevSession() {
    const accessToken = signAccessToken({ userId: DEV_ACCOUNT_ID, accountType: 'dev' }, config);
    return { accessToken, refreshToken: null, refreshExpiresAt: null };
  }

  /**
   * Turn one credential-matching candidate into a session.
   *
   * Status checks (pending deletion, unverified email) happen here, after the
   * password has been verified, so they apply to the selected account only.
   */
  async function finalizeLogin(candidate, { viaSelection = false } = {}) {
    if (candidate.accountType === 'dev') {
      if (!config.devAccount.enabled) throw errors.forbidden();
      return { user: toPublicUser(getDevUser(config)), session: createDevSession() };
    }

    const user = await users.findById(candidate.userId);
    if (!user) {
      throw viaSelection ? errors.invalidSelectionToken() : errors.invalidCredentials();
    }
    if (user.accountType !== candidate.accountType) {
      throw viaSelection ? errors.invalidSelectionToken() : errors.invalidCredentials();
    }
    if (await accountDeletions.findByUserId(user.id)) throw errors.accountPendingDeletion();
    if (!user.emailVerified) throw errors.emailNotVerified();

    const session = await createSession(user);
    return { user: toPublicUser(user), session };
  }

  return {
    /**
     * Register a regular account.
     * - Validates the password policy and optional username.
     * - Generates a unique username when one is omitted.
     * - Enforces case-insensitive username/email uniqueness.
     * - Sends an email verification code; no session is created.
     */
    async register({ email, password, username } = {}) {
      const createdAt = currentTime();
      const user = await createAccountRecord({
        users,
        config,
        email,
        password,
        username,
        accountType: ACCOUNT_TYPE_REGULAR,
        emailVerified: false,
        generateId,
        now: createdAt,
      });

      await issueVerificationCode(user, PURPOSE_EMAIL_VERIFICATION);
      return toPublicUser(user);
    },

    /**
     * Resend an email verification code.
     * Deliberately silent for missing, already-verified, or pending-deletion
     * accounts so the response does not reveal account state.
     */
    async requestEmailVerification({ email } = {}) {
      const normalizedEmail = normalizeEmail(email);
      const user = await users.findByEmail(normalizedEmail, ACCOUNT_TYPE_REGULAR);
      if (!user || user.emailVerified) return;
      if (await accountDeletions.findByUserId(user.id)) return;

      await applyResendCooldown(user, PURPOSE_EMAIL_VERIFICATION);
      await issueVerificationCode(user, PURPOSE_EMAIL_VERIFICATION);
    },

    /** Consume an email verification code and mark the email as verified. */
    async confirmEmailVerification({ email, code } = {}) {
      const normalizedEmail = normalizeEmail(email);
      const user = await users.findByEmail(normalizedEmail, ACCOUNT_TYPE_REGULAR);
      if (!user || user.emailVerified) throw errors.invalidOrExpiredCode();
      if (await accountDeletions.findByUserId(user.id)) throw errors.invalidOrExpiredCode();

      await consumeCodeOrThrow(user, PURPOSE_EMAIL_VERIFICATION, code);
      await users.setEmailVerified(user.id);
    },

    /**
     * Authenticate with an email or username plus password.
     *
     * `account` containing "@" is treated as an email; usernames cannot contain
     * "@", so this is unambiguous. All accounts whose password matches are
     * candidates. If more than one account type matches, a short-lived
     * selection token is returned instead of a session.
     */
    async login({ account, password } = {}) {
      const identifier = String(account);
      const passwordString = String(password ?? '');
      const candidates = [];

      if (identifier.includes('@')) {
        const email = normalizeEmail(identifier);
        const matches = await users.findAllByEmail(email);

        for (const user of matches) {
          if (await verifySecret(user.passwordHash, passwordString)) {
            candidates.push({ accountType: user.accountType, userId: user.id });
          }
        }

        if (await devCredentialsMatch({ email, password: passwordString, config })) {
          candidates.push({ accountType: 'dev', userId: null });
        }
      } else {
        // Usernames are globally unique, so at most one real account matches.
        const user = await users.findByUsername(identifier);
        if (user && (await verifySecret(user.passwordHash, passwordString))) {
          candidates.push({ accountType: user.accountType, userId: user.id });
        }
      }

      if (candidates.length === 0) throw errors.invalidCredentials();

      if (candidates.length > 1) {
        const selectionToken = signSelectionToken(candidates, config);
        throw errors.accountSelectionRequired({
          selectionToken,
          accounts: candidates.map((candidate) => ({ accountType: candidate.accountType })),
        });
      }

      return finalizeLogin(candidates[0]);
    },

    /**
     * Complete login after ACCOUNT_SELECTION_REQUIRED.
     * The selection token is a short-lived, signed list of the candidates that
     * matched the credentials; the chosen account type must be one of them.
     */
    async selectAccount({ selectionToken, accountType } = {}) {
      let candidates;
      try {
        candidates = verifySelectionToken(selectionToken, config);
      } catch {
        throw errors.invalidSelectionToken();
      }

      const candidate = candidates.find((entry) => entry.accountType === accountType);
      if (!candidate) throw errors.forbidden();

      return finalizeLogin(candidate, { viaSelection: true });
    },

    /**
     * Exchange a refresh token for a new access token.
     *
     * The refresh token value is never rotated. Its row is extended to
     * `min(now + sliding TTL, absolute expiry)` and must still be within its
     * current sliding window. A missing/expired/revoked token is rejected.
     */
    async refresh({ refreshToken } = {}) {
      if (!refreshToken) throw errors.invalidRefreshToken();

      const tokenHash = hashToken(refreshToken);
      const row = await refreshTokens.findByTokenHash(tokenHash);
      if (!row) throw errors.invalidRefreshToken();

      const now = currentTime();
      const absolute = new Date(row.absoluteExpirationDate);
      const slidingExpiry = new Date(row.expirationDate);
      if (now.getTime() >= absolute.getTime() || now.getTime() >= slidingExpiry.getTime()) {
        await refreshTokens.deleteById(row.id);
        throw errors.invalidRefreshToken();
      }

      // A token can outlive its user, or belong to an account that has since
      // requested deletion (its tokens are deleted, but be defensive).
      const user = await users.findById(row.userId);
      if (!user) {
        await refreshTokens.deleteById(row.id);
        throw errors.invalidRefreshToken();
      }
      if (await accountDeletions.findByUserId(user.id)) {
        await refreshTokens.deleteById(row.id);
        throw errors.invalidRefreshToken();
      }

      // Slide the expiry forward, but never past the absolute session cap.
      const slidingCandidate = addSeconds(now, config.refreshToken.slidingTtlSeconds);
      const newExpiration = slidingCandidate.getTime() < absolute.getTime() ? slidingCandidate : absolute;
      await refreshTokens.updateExpiration(row.id, newExpiration);

      const accessToken = signAccessToken({ userId: user.id, accountType: user.accountType }, config);
      return { accessToken, refreshToken, refreshExpiresAt: newExpiration };
    },

    /** Delete the presented refresh token. Idempotent when no token is present. */
    async logout({ refreshToken } = {}) {
      if (!refreshToken) return;
      await refreshTokens.deleteByTokenHash(hashToken(refreshToken));
    },

    /**
     * Request a password reset code.
     * Deliberately silent for missing, unverified, or pending-deletion accounts.
     *
     * Password reset remains regular-account scoped; multi-account email
     * disambiguation for reset is not defined by the stage 2 API yet.
     */
    async requestPasswordReset({ email } = {}) {
      const normalizedEmail = normalizeEmail(email);
      const user = await users.findByEmail(normalizedEmail, ACCOUNT_TYPE_REGULAR);
      if (!user || !user.emailVerified) return;
      if (await accountDeletions.findByUserId(user.id)) return;

      await applyResendCooldown(user, PURPOSE_PASSWORD_RESET);
      await issueVerificationCode(user, PURPOSE_PASSWORD_RESET);
    },

    /**
     * Consume a password reset code, set the new password hash, and revoke all
     * existing refresh tokens. Outstanding access tokens remain valid until
     * their short expiry, which is accepted by the design.
     */
    async confirmPasswordReset({ email, code, newPassword } = {}) {
      const passwordIssues = checkPasswordPolicy(newPassword, config.password);
      if (passwordIssues.length > 0) {
        throw errors.validation(
          'Request validation failed.',
          passwordIssues.map((issue) => ({ field: 'newPassword', issue })),
        );
      }

      const normalizedEmail = normalizeEmail(email);
      const user = await users.findByEmail(normalizedEmail, ACCOUNT_TYPE_REGULAR);
      if (!user) throw errors.invalidOrExpiredCode();
      if (await accountDeletions.findByUserId(user.id)) throw errors.invalidOrExpiredCode();

      await consumeCodeOrThrow(user, PURPOSE_PASSWORD_RESET, code);

      const passwordHash = await hashSecret(newPassword);
      await users.updatePasswordHash(user.id, passwordHash);
      await refreshTokens.deleteByUserId(user.id);
    },

    /** Return the current user's public profile (synthetic for the dev account). */
    async getMe({ userId, accountType } = {}) {
      if (accountType === 'dev') return toPublicUser(getDevUser(config));

      const user = await users.findById(userId);
      if (!user) throw errors.unauthorized();
      return toPublicUser(user);
    },

    /**
     * Schedule permanent deletion 7 days from now and immediately stall the
     * account by removing all refresh tokens and verification codes. The
     * account row and posts remain until the deletion worker runs.
     * This self-service flow is for regular accounts only; the route rejects
     * admin and dev accounts before reaching this method.
     */
    async requestDeletion({ userId, keepPosts } = {}) {
      const user = await users.findById(userId);
      if (!user) throw errors.unauthorized();
      // Defense in depth: the route also guards this, but the service must never
      // let an admin or the dev account use the regular self-service flow.
      if (user.accountType !== ACCOUNT_TYPE_REGULAR) {
        throw errors.forbidden('Only regular accounts can request deletion.');
      }

      const existing = await accountDeletions.findByUserId(user.id);
      if (existing) throw errors.deletionAlreadyRequested();

      const activeBan = repos.accountBans
        ? await repos.accountBans.findActiveByUserId(user.id, currentTime())
        : null;
      if (activeBan) throw errors.accountBanned();

      const createdAt = currentTime();
      const scheduledDeletionDate = addSeconds(createdAt, config.deletion.delayDays * 24 * 60 * 60);

      const request = await accountDeletions.create({
        id: generateId(),
        creationDate: createdAt,
        userId: user.id,
        scheduledDeletionDate,
        keepPosts: Boolean(keepPosts),
        extraInfo: null,
      });

      // The presence of the deletion row is the "pending deletion" state; all
      // existing sessions and codes are invalidated right away.
      await refreshTokens.deleteByUserId(user.id);
      await verificationCodes.deleteByUserId(user.id);

      return toDeletionRequest(request);
    },
  };
}
