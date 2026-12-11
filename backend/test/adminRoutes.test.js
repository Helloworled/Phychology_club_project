import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { latestCodeFor, makeHttpApp, TEST_ORIGIN, TEST_PASSWORD } from './helpers.js';

const ADMIN_PASSWORD = 'admin-password-12345';
const UNKNOWN_ID = '00000000-0000-7000-8000-000000000001';

async function registerVerifiedDirect(harness, { email, password = TEST_PASSWORD, username }) {
  const user = await harness.auth.register({ email, password, username });
  const { code } = latestCodeFor(harness.mailer, email, 'email_verification');
  await harness.auth.confirmEmailVerification({ email, code });
  return user;
}

async function createAdminAgent(harness, { email, password = ADMIN_PASSWORD, username }) {
  await harness.admin.createAdmin({ email, password, username });
  const agent = request.agent(harness.app);
  const login = await agent
    .post('/v1/auth/login')
    .set('Origin', TEST_ORIGIN)
    .send({ account: email, password });

  expect(login.status).toBe(200);
  expect(login.body.user.accountType).toBe('admin');
  return { agent, user: login.body.user };
}

async function createRegularAgent(harness, { email, password = TEST_PASSWORD, username }) {
  const agent = request.agent(harness.app);

  const register = await agent
    .post('/v1/auth/register')
    .set('Origin', TEST_ORIGIN)
    .send({ email, password, username });
  expect(register.status).toBe(201);

  const { code } = latestCodeFor(harness.mailer, email, 'email_verification');
  await agent
    .post('/v1/auth/email-verification/confirm')
    .set('Origin', TEST_ORIGIN)
    .send({ email, code })
    .expect(204);

  const login = await agent
    .post('/v1/auth/login')
    .set('Origin', TEST_ORIGIN)
    .send({ account: email, password });
  expect(login.status).toBe(200);

  return { agent, user: login.body.user };
}

describe('admin access control', () => {
  it('rejects anonymous and regular users', async () => {
    const harness = makeHttpApp();
    await request(harness.app).get('/v1/admin/users').expect(401);

    const { agent } = await createRegularAgent(harness, {
      email: 'regular@example.com',
      username: 'regular_user',
    });
    const forbidden = await agent.get('/v1/admin/users');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /v1/admin/users', () => {
  it('lists users with search and account type filters', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });
    await registerVerifiedDirect(harness, { email: 'alice@example.com', username: 'alice_user' });

    const search = await agent.get('/v1/admin/users').query({ q: 'alice' });
    expect(search.status).toBe(200);
    expect(search.body.items).toHaveLength(1);
    expect(search.body.items[0].username).toBe('alice_user');
    expect(search.body.nextCursor).toBeNull();

    const admins = await agent.get('/v1/admin/users').query({ accountType: 'admin' });
    expect(admins.status).toBe(200);
    expect(admins.body.items.length).toBeGreaterThanOrEqual(1);
    expect(admins.body.items.every((user) => user.accountType === 'admin')).toBe(true);

    const invalidType = await agent.get('/v1/admin/users').query({ accountType: 'dev' });
    expect(invalidType.status).toBe(422);
    expect(invalidType.body.error.code).toBe('VALIDATION_ERROR');

    const invalidCursor = await agent.get('/v1/admin/users').query({ cursor: 'nope' });
    expect(invalidCursor.status).toBe(422);

    const invalidLimit = await agent.get('/v1/admin/users').query({ limit: 500 });
    expect(invalidLimit.status).toBe(422);
  });
});

describe('POST /v1/admin/users', () => {
  it('creates admins and enforces uniqueness', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });

    const created = await agent
      .post('/v1/admin/users')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'newadmin@example.com', password: ADMIN_PASSWORD, username: 'new_admin' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      accountType: 'admin',
      emailVerified: true,
      username: 'new_admin',
    });

    const duplicateUsername = await agent
      .post('/v1/admin/users')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'other@example.com', password: ADMIN_PASSWORD, username: 'new_admin' });
    expect(duplicateUsername.status).toBe(409);
    expect(duplicateUsername.body.error.code).toBe('USERNAME_TAKEN');

    const duplicateEmail = await agent
      .post('/v1/admin/users')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'NEWADMIN@example.com', password: ADMIN_PASSWORD, username: 'other_admin' });
    expect(duplicateEmail.status).toBe(409);
    expect(duplicateEmail.body.error.code).toBe('EMAIL_TAKEN');

    await registerVerifiedDirect(harness, { email: 'shared@example.com', username: 'shared_regular' });
    const shared = await agent
      .post('/v1/admin/users')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'shared@example.com', password: ADMIN_PASSWORD, username: 'shared_admin' });
    expect(shared.status).toBe(201);
    expect(shared.body.email).toBe('shared@example.com');
  });

  it('rejects missing Origin (CSRF) and invalid bodies', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });

    const csrf = await agent
      .post('/v1/admin/users')
      .send({ email: 'x@example.com', password: ADMIN_PASSWORD });
    expect(csrf.status).toBe(403);
    expect(csrf.body.error.code).toBe('CSRF_REJECTED');

    const invalid = await agent
      .post('/v1/admin/users')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'not-an-email', password: 'short' });
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('admin deletion request endpoints', () => {
  it('inspects and reverts a pending deletion', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });
    const regular = await registerVerifiedDirect(harness, {
      email: 'leaving@example.com',
      username: 'leaving_user',
    });

    const before = await agent.get(`/v1/admin/users/${regular.id}/deletion-request`);
    expect(before.status).toBe(404);
    expect(before.body.error.code).toBe('NO_DELETION_REQUEST');

    await harness.auth.requestDeletion({ userId: regular.id, keepPosts: true });

    const pending = await agent.get(`/v1/admin/users/${regular.id}/deletion-request`);
    expect(pending.status).toBe(200);
    expect(pending.body.keepPosts).toBe(true);

    const reverted = await agent
      .delete(`/v1/admin/users/${regular.id}/deletion-request`)
      .set('Origin', TEST_ORIGIN);
    expect(reverted.status).toBe(204);

    const after = await agent.get(`/v1/admin/users/${regular.id}/deletion-request`);
    expect(after.status).toBe(404);
    expect(after.body.error.code).toBe('NO_DELETION_REQUEST');

    const login = await request(harness.app)
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ account: 'leaving@example.com', password: TEST_PASSWORD });
    expect(login.status).toBe(200);
  });

  it('returns USER_NOT_FOUND for unknown users and rejects malformed ids', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });

    const getUnknown = await agent.get(`/v1/admin/users/${UNKNOWN_ID}/deletion-request`);
    expect(getUnknown.status).toBe(404);
    expect(getUnknown.body.error.code).toBe('USER_NOT_FOUND');

    const deleteUnknown = await agent
      .delete(`/v1/admin/users/${UNKNOWN_ID}/deletion-request`)
      .set('Origin', TEST_ORIGIN);
    expect(deleteUnknown.status).toBe(404);
    expect(deleteUnknown.body.error.code).toBe('USER_NOT_FOUND');

    const malformed = await agent.get('/v1/admin/users/not-a-uuid/deletion-request');
    expect(malformed.status).toBe(422);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('DELETE /v1/admin/users/:userId', () => {
  it('deletes another admin but not self or regular users', async () => {
    const harness = makeHttpApp();
    const first = await createAdminAgent(harness, { email: 'a@example.com', username: 'admin_a' });
    const second = await createAdminAgent(harness, { email: 'b@example.com', username: 'admin_b' });
    const regular = await registerVerifiedDirect(harness, {
      email: 'r@example.com',
      username: 'regular_user',
    });

    const self = await first.agent
      .delete(`/v1/admin/users/${first.user.id}`)
      .set('Origin', TEST_ORIGIN);
    expect(self.status).toBe(403);
    expect(self.body.error.code).toBe('CANNOT_DELETE_SELF');

    const regularTarget = await first.agent
      .delete(`/v1/admin/users/${regular.id}`)
      .set('Origin', TEST_ORIGIN);
    expect(regularTarget.status).toBe(403);
    expect(regularTarget.body.error.code).toBe('FORBIDDEN');

    const deleted = await first.agent
      .delete(`/v1/admin/users/${second.user.id}`)
      .set('Origin', TEST_ORIGIN);
    expect(deleted.status).toBe(204);

    const deletedMe = await second.agent.get('/v1/users/me');
    expect(deletedMe.status).toBe(401);

    const unknown = await first.agent
      .delete(`/v1/admin/users/${UNKNOWN_ID}`)
      .set('Origin', TEST_ORIGIN);
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('USER_NOT_FOUND');
  });
});

describe('user self-service restrictions', () => {
  it('forbids admins from requesting deletion themselves', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });

    const response = await agent
      .post('/v1/users/me/deletion-request')
      .set('Origin', TEST_ORIGIN)
      .send({ keepPosts: true });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});

describe('login account selection over HTTP', () => {
  it('completes login after selection and sets cookies', async () => {
    const harness = makeHttpApp();
    const email = 'both@example.com';
    await registerVerifiedDirect(harness, { email, password: TEST_PASSWORD, username: 'regular_both' });
    await harness.admin.createAdmin({ email, password: TEST_PASSWORD, username: 'admin_both' });

    const agent = request.agent(harness.app);
    const login = await agent
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ account: email, password: TEST_PASSWORD });
    expect(login.status).toBe(409);
    expect(login.body.error.code).toBe('ACCOUNT_SELECTION_REQUIRED');

    const { selectionToken, accounts } = login.body.error.details;
    expect(accounts.map((entry) => entry.accountType).sort()).toEqual(['admin', 'regular']);

    const selected = await agent
      .post('/v1/auth/login/select')
      .set('Origin', TEST_ORIGIN)
      .send({ selectionToken, accountType: 'admin' });
    expect(selected.status).toBe(200);
    expect(selected.body.user.accountType).toBe('admin');

    const cookies = selected.headers['set-cookie'] ?? [];
    expect(cookies.some((cookie) => cookie.startsWith('access_token='))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('refresh_token=') && /Max-Age=\d+/.test(cookie))).toBe(
      true,
    );

    const me = await agent.get('/v1/users/me');
    expect(me.status).toBe(200);
    expect(me.body.accountType).toBe('admin');

    const invalid = await agent
      .post('/v1/auth/login/select')
      .set('Origin', TEST_ORIGIN)
      .send({ selectionToken: 'bad-token', accountType: 'regular' });
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('INVALID_SELECTION_TOKEN');

    const notOffered = await agent
      .post('/v1/auth/login/select')
      .set('Origin', TEST_ORIGIN)
      .send({ selectionToken, accountType: 'dev' });
    expect(notOffered.status).toBe(403);
    expect(notOffered.body.error.code).toBe('FORBIDDEN');
  });
});

describe('dev account sessions over HTTP', () => {
  it('uses access-only cookies and is limited to allowed resources', async () => {
    const harness = makeHttpApp({
      devAccount: { enabled: true, email: 'dev@example.com', password: 'dev-password-123' },
    });
    const agent = request.agent(harness.app);

    const login = await agent
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ account: 'dev@example.com', password: 'dev-password-123' });
    expect(login.status).toBe(200);
    expect(login.body.user.accountType).toBe('dev');

    const cookies = login.headers['set-cookie'] ?? [];
    expect(cookies.some((cookie) => cookie.startsWith('access_token='))).toBe(true);
    const refreshCookie = cookies.find((cookie) => cookie.startsWith('refresh_token='));
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toMatch(/^refresh_token=;/);
    expect(await harness.repos.refreshTokens.count()).toBe(0);

    const me = await agent.get('/v1/users/me');
    expect(me.status).toBe(200);
    expect(me.body.accountType).toBe('dev');

    const deleteSelf = await agent
      .post('/v1/users/me/deletion-request')
      .set('Origin', TEST_ORIGIN)
      .send({ keepPosts: true });
    expect(deleteSelf.status).toBe(403);
    expect(deleteSelf.body.error.code).toBe('FORBIDDEN');

    // The dev account has admin-level authorization for maintenance work.
    const adminList = await agent.get('/v1/admin/users');
    expect(adminList.status).toBe(200);

    // It has no refresh token, so refresh must fail.
    const refresh = await agent.post('/v1/auth/refresh').set('Origin', TEST_ORIGIN);
    expect(refresh.status).toBe(401);
    expect(refresh.body.error.code).toBe('INVALID_REFRESH_TOKEN');
  });
});
