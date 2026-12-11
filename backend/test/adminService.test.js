import { describe, expect, it } from 'vitest';
import { latestCodeFor, makeService, TEST_PASSWORD } from './helpers.js';

const ADMIN_PASSWORD = 'admin-password-12345';
const UNKNOWN_ID = '00000000-0000-7000-8000-000000000001';

async function registerVerified(harness, { email, password = TEST_PASSWORD, username }) {
  const user = await harness.auth.register({ email, password, username });
  const { code } = latestCodeFor(harness.mailer, email, 'email_verification');
  await harness.auth.confirmEmailVerification({ email, code });
  return user;
}

async function loginSelection(harness, account, password) {
  try {
    await harness.auth.login({ account, password });
  } catch (error) {
    return error;
  }
  throw new Error('Expected login to require account selection.');
}

describe('admin account creation', () => {
  it('creates a pre-verified admin account', async () => {
    const harness = makeService();
    const admin = await harness.admin.createAdmin({
      email: 'Admin@Example.com',
      password: ADMIN_PASSWORD,
      username: 'admin_user',
    });

    expect(admin).toMatchObject({
      email: 'admin@example.com',
      username: 'admin_user',
      accountType: 'admin',
      emailVerified: true,
    });

    const stored = await harness.repos.users.findById(admin.id);
    expect(stored.accountType).toBe('admin');
    expect(stored.passwordHash).not.toContain(ADMIN_PASSWORD);
  });

  it('generates a username when omitted and validates input', async () => {
    const harness = makeService();
    const admin = await harness.admin.createAdmin({ email: 'gen@example.com', password: ADMIN_PASSWORD });
    expect(admin.username).toMatch(/^[A-Za-z0-9_-]{3,100}$/);

    await expect(
      harness.admin.createAdmin({ email: 'weak@example.com', password: 'short' }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    await expect(
      harness.admin.createAdmin({ email: 'badname@example.com', password: ADMIN_PASSWORD, username: 'bad name' }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
  });

  it('enforces global username and per-type email uniqueness', async () => {
    const harness = makeService();
    const sharedEmail = 'shared@example.com';
    await registerVerified(harness, { email: sharedEmail, username: 'taken_username' });
    await harness.admin.createAdmin({ email: 'admin@example.com', password: ADMIN_PASSWORD, username: 'admin_unique' });

    // Usernames are unique across account types.
    await expect(
      harness.admin.createAdmin({ email: 'other@example.com', password: ADMIN_PASSWORD, username: 'taken_username' }),
    ).rejects.toMatchObject({ status: 409, code: 'USERNAME_TAKEN' });

    // Email is unique per account type: a regular and an admin may share one.
    const shared = await harness.admin.createAdmin({
      email: sharedEmail,
      password: ADMIN_PASSWORD,
      username: 'shared_admin',
    });
    expect(shared.accountType).toBe('admin');

    await expect(
      harness.admin.createAdmin({ email: 'SHARED@example.com', password: ADMIN_PASSWORD, username: 'another_admin' }),
    ).rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' });
  });
});

describe('login account selection', () => {
  it('requires selection when account types share an email and password', async () => {
    const harness = makeService();
    const email = 'both@example.com';
    await registerVerified(harness, { email, password: TEST_PASSWORD, username: 'regular_both' });
    const admin = await harness.admin.createAdmin({ email, password: TEST_PASSWORD, username: 'admin_both' });

    const selection = await loginSelection(harness, email, TEST_PASSWORD);
    expect(selection.status).toBe(409);
    expect(selection.code).toBe('ACCOUNT_SELECTION_REQUIRED');
    expect(typeof selection.details.selectionToken).toBe('string');
    expect(selection.details.accounts.map((entry) => entry.accountType).sort()).toEqual([
      'admin',
      'regular',
    ]);

    const asRegular = await harness.auth.selectAccount({
      selectionToken: selection.details.selectionToken,
      accountType: 'regular',
    });
    expect(asRegular.user.accountType).toBe('regular');

    const asAdmin = await harness.auth.selectAccount({
      selectionToken: selection.details.selectionToken,
      accountType: 'admin',
    });
    expect(asAdmin.user.accountType).toBe('admin');
    expect(asAdmin.user.id).toBe(admin.id);
  });

  it('rejects invalid tokens and account types that were not offered', async () => {
    const harness = makeService();
    const email = 'both2@example.com';
    await registerVerified(harness, { email, password: TEST_PASSWORD, username: 'regular_both2' });
    await harness.admin.createAdmin({ email, password: TEST_PASSWORD, username: 'admin_both2' });
    const selection = await loginSelection(harness, email, TEST_PASSWORD);

    await expect(
      harness.auth.selectAccount({ selectionToken: 'not-a-token', accountType: 'regular' }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_SELECTION_TOKEN' });

    await expect(
      harness.auth.selectAccount({ selectionToken: selection.details.selectionToken, accountType: 'dev' }),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('logs in directly when only one account matches the password', async () => {
    const harness = makeService();
    const email = 'split@example.com';
    await registerVerified(harness, { email, password: TEST_PASSWORD, username: 'regular_split' });
    await harness.admin.createAdmin({ email, password: ADMIN_PASSWORD, username: 'admin_split' });

    const asRegular = await harness.auth.login({ account: email, password: TEST_PASSWORD });
    expect(asRegular.user.accountType).toBe('regular');

    const asAdmin = await harness.auth.login({ account: email, password: ADMIN_PASSWORD });
    expect(asAdmin.user.accountType).toBe('admin');
  });

  it('applies status checks to the selected account only', async () => {
    const harness = makeService();
    const email = 'status@example.com';
    // The regular account is created but never verified.
    await harness.auth.register({ email, password: TEST_PASSWORD, username: 'unverified_regular' });
    await harness.admin.createAdmin({ email, password: TEST_PASSWORD, username: 'verified_admin' });

    const selection = await loginSelection(harness, email, TEST_PASSWORD);

    await expect(
      harness.auth.selectAccount({ selectionToken: selection.details.selectionToken, accountType: 'regular' }),
    ).rejects.toMatchObject({ status: 403, code: 'EMAIL_NOT_VERIFIED' });

    const asAdmin = await harness.auth.selectAccount({
      selectionToken: selection.details.selectionToken,
      accountType: 'admin',
    });
    expect(asAdmin.user.accountType).toBe('admin');
  });

  it('rejects selecting an account pending deletion', async () => {
    const harness = makeService();
    const email = 'deleting@example.com';
    const regular = await registerVerified(harness, { email, password: TEST_PASSWORD, username: 'deleting_regular' });
    await harness.admin.createAdmin({ email, password: TEST_PASSWORD, username: 'deleting_admin' });
    await harness.auth.requestDeletion({ userId: regular.id, keepPosts: true });

    const selection = await loginSelection(harness, email, TEST_PASSWORD);

    await expect(
      harness.auth.selectAccount({ selectionToken: selection.details.selectionToken, accountType: 'regular' }),
    ).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_PENDING_DELETION' });

    const asAdmin = await harness.auth.selectAccount({
      selectionToken: selection.details.selectionToken,
      accountType: 'admin',
    });
    expect(asAdmin.user.accountType).toBe('admin');
  });
});

describe('dev account', () => {
  const devConfig = {
    devAccount: { enabled: true, email: 'dev@example.com', password: 'dev-password-123' },
  };

  it('logs in with an access-token-only session', async () => {
    const harness = makeService(devConfig);
    const { user, session } = await harness.auth.login({
      account: 'dev@example.com',
      password: 'dev-password-123',
    });

    expect(user).toMatchObject({ accountType: 'dev', emailVerified: true, email: 'dev@example.com' });
    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeNull();
    expect(await harness.repos.refreshTokens.count()).toBe(0);

    const me = await harness.auth.getMe({ userId: user.id, accountType: 'dev' });
    expect(me.accountType).toBe('dev');
  });

  it('does not match when disabled or when the password is wrong', async () => {
    const disabled = makeService();
    await expect(
      disabled.auth.login({ account: 'dev@example.com', password: 'dev-password-123' }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });

    const enabled = makeService(devConfig);
    await expect(
      enabled.auth.login({ account: 'dev@example.com', password: 'wrong-password' }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
  });

  it('participates in account selection when it shares credentials', async () => {
    const harness = makeService({
      devAccount: { enabled: true, email: 'dev-shared@example.com', password: TEST_PASSWORD },
    });
    await registerVerified(harness, { email: 'dev-shared@example.com', password: TEST_PASSWORD, username: 'dev_regular' });

    const selection = await loginSelection(harness, 'dev-shared@example.com', TEST_PASSWORD);
    expect(selection.details.accounts.map((entry) => entry.accountType).sort()).toEqual(['dev', 'regular']);

    const asDev = await harness.auth.selectAccount({
      selectionToken: selection.details.selectionToken,
      accountType: 'dev',
    });
    expect(asDev.user.accountType).toBe('dev');
    expect(asDev.session.refreshToken).toBeNull();
  });
});

describe('admin user listing', () => {
  it('lists, filters, searches, and paginates users', async () => {
    const harness = makeService();
    const admin = await harness.admin.createAdmin({
      email: 'admin@example.com',
      password: ADMIN_PASSWORD,
      username: 'admin_list',
    });
    const alice = await registerVerified(harness, { email: 'alice@example.com', username: 'alice_user' });
    const bob = await registerVerified(harness, { email: 'bob@example.com', username: 'bob_user' });
    await registerVerified(harness, { email: 'carol@example.com', username: 'carol_user' });

    const all = await harness.admin.listUsers({ limit: 100 });
    expect(all.items).toHaveLength(4);
    expect(all.nextCursor).toBeNull();

    const firstPage = await harness.admin.listUsers({ limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(typeof firstPage.nextCursor).toBe('string');

    const secondPage = await harness.admin.listUsers({ limit: 2, cursor: firstPage.nextCursor });
    expect(secondPage.items).toHaveLength(2);
    expect(secondPage.nextCursor).toBeNull();

    const pagedIds = [...firstPage.items, ...secondPage.items].map((user) => user.id).sort();
    expect(pagedIds).toEqual(all.items.map((user) => user.id).sort());

    const adminsOnly = await harness.admin.listUsers({ accountType: 'admin' });
    expect(adminsOnly.items.map((user) => user.id)).toEqual([admin.id]);

    const byUsername = await harness.admin.listUsers({ q: 'alice' });
    expect(byUsername.items.map((user) => user.id)).toEqual([alice.id]);

    const byEmail = await harness.admin.listUsers({ q: 'bob@' });
    expect(byEmail.items.map((user) => user.id)).toEqual([bob.id]);

    await expect(harness.admin.listUsers({ cursor: 'not-a-cursor' })).rejects.toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
    });
  });
});

describe('admin deletion request control', () => {
  async function setupPendingDeletion(harness) {
    const user = await registerVerified(harness, { email: 'leaving@example.com', username: 'leaving_user' });
    await harness.auth.requestDeletion({ userId: user.id, keepPosts: true });
    return user;
  }

  it('returns the pending request and user-not-found errors', async () => {
    const harness = makeService();
    const user = await registerVerified(harness, { email: 'nodeletion@example.com', username: 'no_deletion' });

    await expect(harness.admin.getDeletionRequest({ userId: user.id })).rejects.toMatchObject({
      status: 404,
      code: 'NO_DELETION_REQUEST',
    });
    await expect(harness.admin.getDeletionRequest({ userId: UNKNOWN_ID })).rejects.toMatchObject({
      status: 404,
      code: 'USER_NOT_FOUND',
    });

    const pending = await setupPendingDeletion(harness);
    const request = await harness.admin.getDeletionRequest({ userId: pending.id });
    expect(request.keepPosts).toBe(true);
  });

  it('reverts a pending request before the scheduled time', async () => {
    const harness = makeService();
    const user = await setupPendingDeletion(harness);

    await harness.admin.revertDeletionRequest({ userId: user.id });
    expect(await harness.repos.accountDeletions.findByUserId(user.id)).toBeNull();

    const { user: loggedIn } = await harness.auth.login({
      account: 'leaving@example.com',
      password: TEST_PASSWORD,
    });
    expect(loggedIn.id).toBe(user.id);
  });

  it('refuses to revert after the scheduled deletion time', async () => {
    const harness = makeService();
    const user = await setupPendingDeletion(harness);

    harness.state.now = new Date(harness.state.now.getTime() + 8 * 24 * 60 * 60 * 1000);

    await expect(harness.admin.revertDeletionRequest({ userId: user.id })).rejects.toMatchObject({
      status: 409,
      code: 'DELETION_NOT_REVERSIBLE',
    });
  });
});

describe('admin account deletion', () => {
  it('deletes another admin, but not self or regular users', async () => {
    const harness = makeService();
    const first = await harness.admin.createAdmin({ email: 'a@example.com', password: ADMIN_PASSWORD, username: 'admin_a' });
    const second = await harness.admin.createAdmin({ email: 'b@example.com', password: ADMIN_PASSWORD, username: 'admin_b' });
    const regular = await registerVerified(harness, { email: 'r@example.com', username: 'regular_delete' });

    await expect(
      harness.admin.deleteAdmin({ requesterId: first.id, userId: first.id }),
    ).rejects.toMatchObject({ status: 403, code: 'CANNOT_DELETE_SELF' });

    await expect(
      harness.admin.deleteAdmin({ requesterId: first.id, userId: regular.id }),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

    await harness.admin.deleteAdmin({ requesterId: first.id, userId: second.id });
    expect(await harness.repos.users.findById(second.id)).toBeNull();

    await expect(
      harness.admin.deleteAdmin({ requesterId: first.id, userId: second.id }),
    ).rejects.toMatchObject({ status: 404, code: 'USER_NOT_FOUND' });
  });
});
