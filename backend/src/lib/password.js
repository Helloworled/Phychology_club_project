import { hash, verify } from '@node-rs/argon2';

// Argon2id parameters recommended by OWASP (19 MiB memory, 2 iterations).
// The same routine hashes both passwords and one-time verification codes.
const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

/** Hash a password or verification code with Argon2id. */
export async function hashSecret(secret) {
  return hash(secret, ARGON2_OPTIONS);
}

/**
 * Verify a secret against an encoded Argon2 hash.
 * Returns false (instead of throwing) for malformed hashes or non-string input.
 */
export async function verifySecret(encodedHash, secret) {
  if (typeof encodedHash !== 'string' || typeof secret !== 'string') return false;
  try {
    return await verify(encodedHash, secret);
  } catch {
    return false;
  }
}

/** Return a list of human-readable password policy violations. */
export function checkPasswordPolicy(password, { minLength, maxLength }) {
  const issues = [];
  if (typeof password !== 'string') {
    issues.push('Password must be a string.');
    return issues;
  }
  if (password.length < minLength) {
    issues.push(`Password must be at least ${minLength} characters.`);
  }
  if (password.length > maxLength) {
    issues.push(`Password must be at most ${maxLength} characters.`);
  }
  return issues;
}
