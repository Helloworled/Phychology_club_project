import crypto from 'node:crypto';

// Usernames are letters, digits, underscore, or hyphen. `@` is reserved so the
// login endpoint can unambiguously tell an email from a username.
const USERNAME_PATTERN = /^[A-Za-z0-9_-]+$/;

/** Return a list of username rule violations. */
export function checkUsername(username, { minLength = 3, maxLength = 100 } = {}) {
  if (typeof username !== 'string') {
    return ['Username must be a string.'];
  }

  const issues = [];
  if (username.length < minLength) {
    issues.push(`Username must be at least ${minLength} characters.`);
  }
  if (username.length > maxLength) {
    issues.push(`Username must be at most ${maxLength} characters.`);
  }
  if (username.includes('@')) {
    issues.push('Username must not contain "@".');
  }
  if (!USERNAME_PATTERN.test(username)) {
    issues.push('Username may contain only letters, digits, "_", and "-".');
  }
  return issues;
}

/** Generate a random fallback username when the client omits one. */
export function generateUsername() {
  return `user_${crypto.randomBytes(8).toString('hex')}`;
}
