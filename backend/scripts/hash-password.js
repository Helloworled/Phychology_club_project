/**
 * Print an Argon2id hash for a password.
 *
 * Useful for generating DEV_ACCOUNT_PASSWORD_HASH without storing a plaintext
 * password in the server config.
 *
 * Usage: npm run hash-password -- "your-password"
 */
import { hashSecret } from '../src/lib/password.js';

const password = process.argv[2] ?? process.env.PASSWORD;

if (!password) {
  console.error('Usage: npm run hash-password -- "your-password"');
  process.exit(1);
}

console.log(await hashSecret(password));
