import { describe, expect, it } from 'vitest';
import { latestCodeFor, makeService, TEST_PASSWORD } from './helpers.js';

const NEW_PASSWORD = 'a-brand-new-long-password';

async function registerVerified(harness, { email = 'user@example.com', password = TEST_PASSWORD, username = 'example' } = {}) {
  const user = await harness.auth.register({ email, password, username });
  const message = latestCodeFor(harness.mailer, email, 'email_verification');
  await harness.auth.confirmEmailVerification({ email, code: message.code });
  return user;
}

describe('registration', () => {
  it('creates a regular, unverified user and sends a verification code', async () => {
    const harness = makeService();
    const user = await harness.auth.register({ email: 'User@Example.com', password: TEST_PASSWORD });

    expect(user.email).toBe('user@example.com');
    expect(user.emailVerified).toBe(false);
    expect(user.accountType).toBe('regular');
    expect(user.username).toMatch(/^[A-Za-z0-9_-]{3,100}$/);

    expect(harness.mailer.outbox).toHaveLength(1);
    expect(harness.mailer.outbox[0]).toMatchObject({
      to: 'user@example.com',
      purpose: 'email_verification',
    });
    expect(harness.mailer.outbox[0].code).toMatch(/^\d{6}$/);
  });

  it('keeps a provided username', async () => {
    const harness = makeService();
    const user = await harness.auth.register({
      email: 'named@example.com',
      password: TEST_PASSWORD,
      username: 'custom_user',
    });
    expect(user.username).toBe('custom_user');
  });

  it('rejects duplicate usernames case-insensitively', async () => {
    const harness = makeService();
    await harness.auth.register({ email: 'one@example.com', password: TEST_PASSWORD, username: 'Taken_Name' });

    await expect(
      harness.auth.register({ email: 'two@example.com', password: TEST_PASSWORD, username: 'taken_name' }),
    ).rejects.toMatchObject({ status: 409, code: 'USERNAME_TAKEN' });
  });

  it('rejects duplicate emails case-insensitively', async () => {
    const harness = makeService();
    await harness.auth.register({ email: 'dup@example.com', password: TEST_PASSWORD, username: 'first_user' });

    await expect(
      harness.auth.register({ email: 'DUP@example.com', password: TEST_PASSWORD, username: 'second_user' }),
    ).rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' });
  });

  it('validates the password policy and username format', async () => {
    const harness = makeService();

    await expect(
      harness.auth.register({ email: 'weak@example.com', password: 'short' }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });

    await expect(
      harness.auth.register({ email: 'badname@example.com', password: TEST_PASSWORD, username: 'bad name' }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
  });
});

describe('email verification', () => {
  it('blocks login until the email is verified, then allows it', async () => {
    const harness = makeService();
    const email = 'verify@example.com';
    await harness.auth.register({ email, password: TEST_PASSWORD, username: 'verify_user' });
    const { code } = latestCodeFor(harness.mailer, email, 'email_verification');

    await expect(harness.auth.login({ account: email, password: TEST_PASSWORD })).rejects.toMatchObject({
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
    });

    await harness.auth.confirmEmailVerification({ email, code });

    const { user, session } = await harness.auth.login({ account: email, password: TEST_PASSWORD });
    expect(user.emailVerified).toBe(true);
    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeTruthy();
  });

  it('deletes the code after the maximum number of failed attempts', async () => {
    const harness = makeService();
    const email = 'attempts@example.com';
    const user = await harness.auth.register({ email, password: TEST_PASSWORD, username: 'attempt_user' });
    const { code } = latestCodeFor(harness.mailer, email, 'email_verification');
    const wrongCode = String((Number(code) + 1) % 1000000).padStart(6, '0');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        harness.auth.confirmEmailVerification({ email, code: wrongCode }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_OR_EXPIRED_CODE' });
    }

    const stored = await harness.repos.verificationCodes.findByUserAndPurpose(user.id, 'email_verification');
    expect(stored).toBeNull();

    await expect(
      harness.auth.confirmEmailVerification({ email, code }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_OR_EXPIRED_CODE' });
  });

  it('rejects expired codes', async () => {
    const harness = makeService();
    const email = 'expired@example.com';
    await harness.auth.register({ email, password: TEST_PASSWORD, username: 'expired_user' });
    const { code } = latestCodeFor(harness.mailer, email, 'email_verification');

    harness.state.now = new Date(harness.state.now.getTime() + 601 * 1000);

    await expect(
      harness.auth.confirmEmailVerification({ email, code }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_OR_EXPIRED_CODE' });
  });

  it('enforces a resend cooldown', async () => {
    const harness = makeService();
    const email = 'resend@example.com';
    await harness.auth.register({ email, password: TEST_PASSWORD, username: 'resend_user' });

    await expect(harness.auth.requestEmailVerification({ email })).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
    });

    harness.state.now = new Date(harness.state.now.getTime() + 61 * 1000);
    await expect(harness.auth.requestEmailVerification({ email })).resolves.toBeUndefined();
  });

  it('does not reveal whether an email exists when requesting verification', async () => {
    const harness = makeService();
    await expect(harness.auth.requestEmailVerification({ email: 'missing@example.com' })).resolves.toBeUndefined();
    expect(harness.mailer.outbox).toHaveLength(0);
  });
});

describe('login', () => {
  it('accepts email and username identifiers', async () => {
    const harness = makeService();
    const email = 'login@example.com';
    await registerVerified(harness, { email, username: 'login_user' });

    await expect(harness.auth.login({ account: email, password: TEST_PASSWORD })).resolves.toBeTruthy();
    await expect(harness.auth.login({ account: 'LOGIN_USER', password: TEST_PASSWORD })).resolves.toBeTruthy();
  });

  it('rejects an incorrect password and unknown account', async () => {
    const harness = makeService();
    const email = 'wrong@example.com';
    await registerVerified(harness, { email, username: 'wrong_user' });

    await expect(harness.auth.login({ account: email, password: 'not-the-password' })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    await expect(harness.auth.login({ account: 'nobody@example.com', password: TEST_PASSWORD })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
  });
});

describe('refresh tokens', () => {
  it('extends the sliding expiry without rotating the token', async () => {
    const harness = makeService();
    const email = 'refresh@example.com';
    await registerVerified(harness, { email, username: 'refresh_user' });
    const { session } = await harness.auth.login({ account: email, password: TEST_PASSWORD });

    harness.state.now = new Date(harness.state.now.getTime() + 24 * 60 * 60 * 1000);
    const refreshed = await harness.auth.refresh({ refreshToken: session.refreshToken });

    expect(refreshed.refreshToken).toBe(session.refreshToken);
    expect(refreshed.accessToken).toBeTruthy();
    expect(refreshed.refreshExpiresAt.getTime()).toBeGreaterThan(session.refreshExpiresAt.getTime());
  });

  it('rejects missing, unknown, and expired refresh tokens', async () => {
    const harness = makeService();
    const email = 'expire@example.com';
    await registerVerified(harness, { email, username: 'expire_user' });
    const { session } = await harness.auth.login({ account: email, password: TEST_PASSWORD });

    await expect(harness.auth.refresh({})).rejects.toMatchObject({ status: 401, code: 'INVALID_REFRESH_TOKEN' });
    await expect(harness.auth.refresh({ refreshToken: 'unknown' })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });

    harness.state.now = new Date(harness.state.now.getTime() + 8 * 24 * 60 * 60 * 1000);
    await expect(harness.auth.refresh({ refreshToken: session.refreshToken })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  });

  it('invalidates the refresh token on logout', async () => {
    const harness = makeService();
    const email = 'logout@example.com';
    await registerVerified(harness, { email, username: 'logout_user' });
    const { session } = await harness.auth.login({ account: email, password: TEST_PASSWORD });

    await harness.auth.logout({ refreshToken: session.refreshToken });

    await expect(harness.auth.refresh({ refreshToken: session.refreshToken })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
    expect(await harness.repos.refreshTokens.count()).toBe(0);
  });
});

describe('password reset', () => {
  it('resets the password, invalidates sessions, and blocks the old password', async () => {
    const harness = makeService();
    const email = 'reset@example.com';
    await registerVerified(harness, { email, username: 'reset_user' });
    const { session } = await harness.auth.login({ account: email, password: TEST_PASSWORD });

    await harness.auth.requestPasswordReset({ email });
    const { code } = latestCodeFor(harness.mailer, email, 'password_reset');
    expect(code).toMatch(/^\d{6}$/);

    await harness.auth.confirmPasswordReset({ email, code, newPassword: NEW_PASSWORD });

    await expect(harness.auth.login({ account: email, password: TEST_PASSWORD })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    await expect(harness.auth.login({ account: email, password: NEW_PASSWORD })).resolves.toBeTruthy();

    await expect(harness.auth.refresh({ refreshToken: session.refreshToken })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  });

  it('does not send a reset code for unknown or unverified accounts', async () => {
    const harness = makeService();
    await harness.auth.register({ email: 'unverified@example.com', password: TEST_PASSWORD, username: 'unverified_user' });

    await harness.auth.requestPasswordReset({ email: 'missing@example.com' });
    await harness.auth.requestPasswordReset({ email: 'unverified@example.com' });

    expect(harness.mailer.outbox.some((message) => message.purpose === 'password_reset')).toBe(false);
  });

  it('rejects invalid reset codes', async () => {
    const harness = makeService();
    const email = 'badreset@example.com';
    await registerVerified(harness, { email, username: 'badreset_user' });
    await harness.auth.requestPasswordReset({ email });

    await expect(
      harness.auth.confirmPasswordReset({ email, code: '000000', newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_OR_EXPIRED_CODE' });
  });
});

describe('account deletion', () => {
  it('schedules deletion, stalls the account, and blocks re-requests', async () => {
    const harness = makeService();
    const email = 'delete@example.com';
    const user = await registerVerified(harness, { email, username: 'delete_user' });
    const { session } = await harness.auth.login({ account: email, password: TEST_PASSWORD });

    await harness.auth.requestPasswordReset({ email });
    expect(await harness.repos.verificationCodes.count()).toBeGreaterThan(0);

    const request = await harness.auth.requestDeletion({ userId: user.id, keepPosts: true });
    expect(request.keepPosts).toBe(true);
    expect(request.scheduledDeletionAt).toBe('2026-12-15T00:00:00.000Z');

    expect(await harness.repos.refreshTokens.count()).toBe(0);
    expect(await harness.repos.verificationCodes.count()).toBe(0);

    await expect(
      harness.auth.requestDeletion({ userId: user.id, keepPosts: false }),
    ).rejects.toMatchObject({ status: 409, code: 'DELETION_ALREADY_REQUESTED' });

    await expect(harness.auth.login({ account: email, password: TEST_PASSWORD })).rejects.toMatchObject({
      status: 403,
      code: 'ACCOUNT_PENDING_DELETION',
    });

    await expect(harness.auth.refresh({ refreshToken: session.refreshToken })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  });
});
