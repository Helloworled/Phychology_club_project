import crypto from 'node:crypto';

/**
 * Generate a high-entropy opaque token (used for refresh tokens).
 * URL-safe base64 keeps it safe to place directly in a cookie.
 */
export function generateOpaqueToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('base64url');
}

/**
 * Hash an opaque token for storage and lookup.
 *
 * Refresh tokens are random and high-entropy, so a fast SHA-256 digest is
 * sufficient. User-chosen passwords and low-entropy verification codes use
 * Argon2 instead (see password.js).
 */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Generate a zero-padded numeric code for email verification / password reset. */
export function generateNumericCode(length = 6) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += crypto.randomInt(0, 10).toString();
  }
  return code;
}
