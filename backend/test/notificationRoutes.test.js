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

describe('regular-user notification endpoints', () => {
  it('requires authentication, lists, reads, and deletes own notifications', async () => {
    const harness = makeHttpApp();
    await request(harness.app).get('/v1/notifications').expect(401);

    const { agent, user } = await createRegularAgent(harness, {
      email: 'user@example.com',
      username: 'notify_user',
    });

    const first = await harness.notifications.createInternal({
      userId: user.id,
      type: 'message',
      title: 'First',
      body: 'First body',
    });
    const second = await harness.notifications.createInternal({
      userId: user.id,
      type: 'warning',
      title: 'Second',
      body: 'Second body',
      priority: 'high',
    });

    const list = await agent.get('/v1/notifications');
    expect(list.status).toBe(200);
    expect(list.body.items.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(list.headers['cache-control']).toBe('no-store');

    const unreadOnly = await agent.get('/v1/notifications').query({ unreadOnly: 'true' });
    expect(unreadOnly.status).toBe(200);
    expect(unreadOnly.body.items).toHaveLength(2);

    const count = await agent.get('/v1/notifications/unread-count');
    expect(count.status).toBe(200);
    expect(count.body).toEqual({ count: 2 });

    const single = await agent.get(`/v1/notifications/${second.id}`);
    expect(single.status).toBe(200);
    expect(single.body).toMatchObject({ id: second.id, isRead: false });

    const marked = await agent
      .patch(`/v1/notifications/${second.id}`)
      .set('Origin', TEST_ORIGIN)
      .send({ isRead: true });
    expect(marked.status).toBe(204);

    const afterRead = await agent.get('/v1/notifications/unread-count');
    expect(afterRead.body).toEqual({ count: 1 });

    const allRead = await agent.post('/v1/notifications/read-all').set('Origin', TEST_ORIGIN);
    expect(allRead.status).toBe(204);
    expect((await agent.get('/v1/notifications/unread-count')).body).toEqual({ count: 0 });

    const deleted = await agent
      .delete(`/v1/notifications/${first.id}`)
      .set('Origin', TEST_ORIGIN);
    expect(deleted.status).toBe(204);
    expect((await agent.get(`/v1/notifications/${first.id}`)).status).toBe(404);

    // Soft-deleting again is idempotent.
    const deletedAgain = await agent
      .delete(`/v1/notifications/${first.id}`)
      .set('Origin', TEST_ORIGIN);
    expect(deletedAgain.status).toBe(204);
  });

  it('enforces ownership, CSRF, and validation', async () => {
    const harness = makeHttpApp();
    const alice = await createRegularAgent(harness, {
      email: 'alice@example.com',
      username: 'alice_notify',
    });
    const bob = await createRegularAgent(harness, {
      email: 'bob@example.com',
      username: 'bob_notify',
    });

    const bobNotification = await harness.notifications.createInternal({
      userId: bob.user.id,
      type: 'message',
      body: 'For Bob only',
    });

    expect((await alice.agent.get(`/v1/notifications/${bobNotification.id}`)).status).toBe(404);
    expect(
      (
        await alice.agent
          .patch(`/v1/notifications/${bobNotification.id}`)
          .set('Origin', TEST_ORIGIN)
          .send({ isRead: true })
      ).status,
    ).toBe(404);
    expect(
      (
        await alice.agent
          .delete(`/v1/notifications/${bobNotification.id}`)
          .set('Origin', TEST_ORIGIN)
      ).status,
    ).toBe(404);

    const csrf = await alice.agent.patch(`/v1/notifications/${bobNotification.id}`).send({ isRead: true });
    expect(csrf.status).toBe(403);
    expect(csrf.body.error.code).toBe('CSRF_REJECTED');

    const invalidPatch = await alice.agent
      .patch(`/v1/notifications/${bobNotification.id}`)
      .set('Origin', TEST_ORIGIN)
      .send({ isRead: 'yes' });
    expect(invalidPatch.status).toBe(422);

    const invalidId = await alice.agent.get('/v1/notifications/not-a-uuid');
    expect(invalidId.status).toBe(422);

    const invalidBoolean = await alice.agent.get('/v1/notifications').query({ unreadOnly: 'maybe' });
    expect(invalidBoolean.status).toBe(422);

    const hugeLimit = await alice.agent.get('/v1/notifications').query({ limit: 500 });
    expect(hugeLimit.status).toBe(422);
  });

  it('rejects the synthetic dev account', async () => {
    const harness = makeHttpApp({
      devAccount: { enabled: true, email: 'dev@example.com', password: 'dev-password-123' },
    });
    const agent = request.agent(harness.app);
    const login = await agent
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ account: 'dev@example.com', password: 'dev-password-123' });
    expect(login.status).toBe(200);

    const response = await agent.get('/v1/notifications');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});

describe('internal notification endpoint', () => {
  it('creates notifications and validates recipients and types', async () => {
    const harness = makeHttpApp();
    const user = await registerVerifiedDirect(harness, {
      email: 'recipient@example.com',
      username: 'recipient_user',
    });

    const created = await request(harness.app)
      .post('/v1/internal/notifications')
      .send({
        userId: user.id,
        type: 'message',
        title: 'Internal message',
        body: 'Body text',
      });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      type: 'message',
      title: 'Internal message',
      priority: 'medium',
      isRead: false,
    });

    const adminType = await request(harness.app)
      .post('/v1/internal/notifications')
      .send({ userId: user.id, type: 'admin_message', body: 'No' });
    expect(adminType.status).toBe(422);

    const missingUser = await request(harness.app)
      .post('/v1/internal/notifications')
      .send({ userId: UNKNOWN_ID, type: 'error', body: 'No recipient' });
    expect(missingUser.status).toBe(404);
    expect(missingUser.body.error.code).toBe('USER_NOT_FOUND');

    await harness.auth.requestDeletion({ userId: user.id, keepPosts: true });
    const pending = await request(harness.app)
      .post('/v1/internal/notifications')
      .send({ userId: user.id, type: 'error', body: 'Pending' });
    expect(pending.status).toBe(403);
    expect(pending.body.error.code).toBe('ACCOUNT_PENDING_DELETION');
  });

  it('enforces the configured internal API key', async () => {
    const harness = makeHttpApp({ internalNotifications: { apiKey: 'test-internal-key' } });
    const user = await registerVerifiedDirect(harness, {
      email: 'recipient@example.com',
      username: 'key_recipient',
    });
    const payload = { userId: user.id, type: 'message', body: 'Key protected' };

    const missing = await request(harness.app).post('/v1/internal/notifications').send(payload);
    expect(missing.status).toBe(403);
    expect(missing.body.error.code).toBe('FORBIDDEN');

    const wrong = await request(harness.app)
      .post('/v1/internal/notifications')
      .set('x-internal-api-key', 'wrong-key')
      .send(payload);
    expect(wrong.status).toBe(403);

    const accepted = await request(harness.app)
      .post('/v1/internal/notifications')
      .set('x-internal-api-key', 'test-internal-key')
      .send(payload);
    expect(accepted.status).toBe(201);
  });
});

describe('admin notification endpoints', () => {
  it('creates and manages notifications for a target user', async () => {
    const harness = makeHttpApp();
    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_no',
    });
    const user = await registerVerifiedDirect(harness, {
      email: 'target@example.com',
      username: 'target_user',
    });

    const created = await agent
      .post(`/v1/admin/users/${user.id}/notifications`)
      .set('Origin', TEST_ORIGIN)
      .send({ title: 'Admin note', body: 'Read this.', priority: 'high' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      type: 'admin_message',
      title: 'Admin note',
      priority: 'high',
      isRead: false,
    });

    await harness.notifications.createInternal({
      userId: user.id,
      type: 'error',
      body: 'System error',
    });

    const list = await agent.get(`/v1/admin/users/${user.id}/notifications`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(2);

    const filtered = await agent
      .get(`/v1/admin/users/${user.id}/notifications`)
      .query({ type: 'admin_message', priority: 'high' });
    expect(filtered.status).toBe(200);
    expect(filtered.body.items.map((item) => item.id)).toEqual([created.body.id]);

    const single = await agent.get(`/v1/admin/notifications/${created.body.id}`);
    expect(single.status).toBe(200);

    const marked = await agent
      .patch(`/v1/admin/notifications/${created.body.id}`)
      .set('Origin', TEST_ORIGIN)
      .send({ isRead: true });
    expect(marked.status).toBe(204);
    expect(
      (await agent.get(`/v1/admin/notifications/${created.body.id}`)).body.isRead,
    ).toBe(true);

    await agent
      .delete(`/v1/admin/notifications/${created.body.id}`)
      .set('Origin', TEST_ORIGIN)
      .expect(204);

    expect((await agent.get(`/v1/admin/notifications/${created.body.id}`)).status).toBe(404);
    expect(
      (
        await agent
          .get(`/v1/admin/notifications/${created.body.id}`)
          .query({ includeDeleted: 'true' })
      ).status,
    ).toBe(200);

    const visible = await agent.get(`/v1/admin/users/${user.id}/notifications`);
    expect(visible.body.items).toHaveLength(1);
    const withDeleted = await agent
      .get(`/v1/admin/users/${user.id}/notifications`)
      .query({ includeDeleted: 'true' });
    expect(withDeleted.body.items).toHaveLength(2);
  });

  it('is admin-only and reports missing or pending targets', async () => {
    const harness = makeHttpApp();
    const regular = await createRegularAgent(harness, {
      email: 'regular@example.com',
      username: 'regular_no',
    });
    const forbidden = await regular.agent
      .post(`/v1/admin/users/${regular.user.id}/notifications`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Nope' });
    expect(forbidden.status).toBe(403);

    const { agent } = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_no2',
    });

    const missing = await agent
      .post(`/v1/admin/users/${UNKNOWN_ID}/notifications`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Missing' });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('USER_NOT_FOUND');

    const listMissing = await agent.get(`/v1/admin/users/${UNKNOWN_ID}/notifications`);
    expect(listMissing.status).toBe(404);

    await harness.auth.requestDeletion({ userId: regular.user.id, keepPosts: true });
    const pending = await agent
      .post(`/v1/admin/users/${regular.user.id}/notifications`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Pending' });
    expect(pending.status).toBe(403);
    expect(pending.body.error.code).toBe('ACCOUNT_PENDING_DELETION');

    const pendingList = await agent.get(`/v1/admin/users/${regular.user.id}/notifications`);
    expect(pendingList.status).toBe(200);
    expect(pendingList.body.items).toEqual([]);

    const invalidType = await agent
      .get(`/v1/admin/users/${regular.user.id}/notifications`)
      .query({ type: 'unknown' });
    expect(invalidType.status).toBe(422);

    const unknownNotification = await agent.get(`/v1/admin/notifications/${UNKNOWN_ID}`);
    expect(unknownNotification.status).toBe(404);
    expect(unknownNotification.body.error.code).toBe('NOTIFICATION_NOT_FOUND');
  });
});
