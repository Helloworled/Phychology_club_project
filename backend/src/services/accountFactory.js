import { errors } from '../lib/errors.js';
import { checkPasswordPolicy, hashSecret } from '../lib/password.js';
import { normalizeEmail } from '../lib/serializers.js';
import { checkUsername, generateUsername } from '../lib/username.js';

/** Generate a username that does not collide, retrying a bounded number of times. */
async function generateUniqueUsername(users) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = generateUsername();
    if (!(await users.usernameExists(candidate))) return candidate;
  }
  throw new Error('Unable to generate a unique username.');
}

/**
 * Validate and persist a new account record.
 *
 * Shared by regular registration and admin-created accounts so password policy,
 * username rules, and uniqueness checks stay identical. The caller decides the
 * account type and initial verification state, and is responsible for any
 * follow-up such as sending an email verification code.
 */
export async function createAccountRecord({
  users,
  config,
  email,
  password,
  username,
  accountType,
  emailVerified,
  generateId,
  now,
}) {
  const normalizedEmail = normalizeEmail(email);
  const fieldIssues = [];

  for (const issue of checkPasswordPolicy(password, config.password)) {
    fieldIssues.push({ field: 'password', issue });
  }

  // An empty username is treated the same as an omitted one.
  let finalUsername = username;
  if (finalUsername === undefined || finalUsername === null || finalUsername === '') {
    finalUsername = null;
  } else {
    for (const issue of checkUsername(finalUsername, config.username)) {
      fieldIssues.push({ field: 'username', issue });
    }
  }

  if (fieldIssues.length > 0) {
    throw errors.validation('Request validation failed.', fieldIssues);
  }

  if (finalUsername !== null) {
    if (await users.usernameExists(finalUsername)) throw errors.usernameTaken();
  } else {
    finalUsername = await generateUniqueUsername(users);
  }

  // Email uniqueness is scoped to the account type (regular vs admin).
  if (await users.emailExists(normalizedEmail, accountType)) throw errors.emailTaken();

  const passwordHash = await hashSecret(password);
  return users.create({
    id: generateId(),
    creationDate: now,
    username: finalUsername,
    email: normalizedEmail,
    emailVerified,
    passwordHash,
    accountType,
    extraInfo: null,
  });
}
