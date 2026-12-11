import crypto from 'node:crypto';
import { verifySecret } from './password.js';
import { normalizeEmail } from './serializers.js';

/**
 * The dev account is synthetic: it is configured on the server and has no
 * `users` row. This id is a fixed, clearly non-real UUIDv7-shaped value so it
 * cannot collide with a generated account id.
 */
export const DEV_ACCOUNT_ID = '00000000-0000-7000-8000-000000000000';

/** Constant-time comparison for the optional plaintext dev password. */
function timingSafeStringEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Build the synthetic dev user from configuration.
 * It has no persisted row, so the creation date is a fixed epoch placeholder.
 */
export function getDevUser(config) {
  return {
    id: DEV_ACCOUNT_ID,
    creationDate: new Date(0),
    username: config.devAccount.username,
    email: config.devAccount.email,
    emailVerified: true,
    passwordHash: null,
    accountType: 'dev',
    extraInfo: null,
  };
}

/**
 * Check whether the supplied email and password match the configured dev
 * account. Prefers an Argon2 hash (`DEV_ACCOUNT_PASSWORD_HASH`) and falls back
 * to a constant-time comparison of `DEV_ACCOUNT_PASSWORD`.
 */
export async function devCredentialsMatch({ email, password, config }) {
  if (!config.devAccount.enabled) return false;
  if (!config.devAccount.email) return false;
  if (typeof password !== 'string') return false;
  if (normalizeEmail(email) !== normalizeEmail(config.devAccount.email)) return false;

  if (config.devAccount.passwordHash) {
    return verifySecret(config.devAccount.passwordHash, password);
  }
  if (config.devAccount.password) {
    return timingSafeStringEqual(config.devAccount.password, password);
  }
  return false;
}
