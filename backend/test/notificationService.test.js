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

async function setupNotification(harness, user, overrides = {}) {
  return harness.notifications.createInternal({
    userId: user.id,
    type: 'message',
    title: 'Hello',
    body: 'Notification body',
    priority: 'medium',
    ...overrides,
  });
}

describe('notification user operations', () => {
  it('lists, counts, reads, and soft-deletes own notifications', async () => {
    const harness = makeService();
    const user = await registerVerified(harness, { email: 'user@example.com', username: 'user_one' });
    const first = await setupNotification(harness, user, { title: 'First' });

    harness.state.now = new Date(harness.state.now.getTime() + 1000);
    const second = await setupNotification(harness, user, {
      title: 'Second',
      priority: 'high',
    });

    const list = await harness.notifications.listForUser({ userId: user.id });
    expect(list.items.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(list.items[0]).toMatchObject({
      id: second.id,
      type: 'message',
      title: 'Second',
      priority: 'high',
      isRead: false,
    });
    expect(list.nextCursor).toBeNull();

    expect(await harness.notifications.unreadCount({ userId: user.id })).toEqual({ count: 2 });

    await harness.notifications.setReadForUser({
      userId: user.id,
      notificationId: second.id,
      isRead: true,
    });
    expect(await harness.notifications.unreadCount({ userId: user.id })).toEqual({ count: 1 });
    expect(await harness.notifications.getForUser({ userId: user.id, notificationId: second.id })).toMatchObject({
      id: second.id,
      isRead: true,
    });

    // Marking unread clears read_at again.
    await harness.notifications.setReadForUser({
      userId: user.id,
      notificationId: second.id,
      isRead: false,
    });
    expect(await harness.notifications.unreadCount({ userId: user.id })).toEqual({ count: 2 });

    await harness.notifications.markAllRead({ userId: user.id });
    expect(await harness.notifications.unreadCount({ userId: user.id })).toEqual({ count: 0 });
    const unreadOnly = await harness.notifications.listForUser({ userId: user.id, unreadOnly: true });
    expect(unreadOnly.items).toHaveLength(0);

    await harness.notifications.deleteForUser({ userId: user.id, notificationId: first.id });
    expect(await harness.notifications.listForUser({ userId: user.id })).toMatchObject({
      items: [expect.objectContaining({ id: second.id })],
    });
    await expect(
      harness.notifications.getForUser({ userId: user.id, notificationId: first.id }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });

    // Deleting an already soft-deleted notification is idempotent.
    await expect(
      harness.notifications.deleteForUser({ userId: user.id, notificationId: first.id }),
    ).resolves.toBeUndefined();
  });

  it('hides other users\' notifications and paginates newest first', async () => {
    const harness = makeService();
    const alice = await registerVerified(harness, { email: 'alice@example.com', username: 'alice_user' });
    const bob = await registerVerified(harness, { email: 'bob@example.com', username: 'bob_user' });

    const created = [];
    for (let index = 0; index < 3; index += 1) {
      harness.state.now = new Date(harness.state.now.getTime() + 1000);
      created.push(
        await setupNotification(harness, alice, {
          title: `Notification ${index}`,
          body: `Body ${index}`,
        }),
      );
    }
    const bobNotification = await setupNotification(harness, bob, { title: 'Bob only' });

    const firstPage = await harness.notifications.listForUser({ userId: alice.id, limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.items.map((item) => item.id)).toEqual([created[2].id, created[1].id]);
    expect(typeof firstPage.nextCursor).toBe('string');

    const secondPage = await harness.notifications.listForUser({
      userId: alice.id,
      limit: 2,
      cursor: firstPage.nextCursor,
    });
    expect(secondPage.items.map((item) => item.id)).toEqual([created[0].id]);
    expect(secondPage.nextCursor).toBeNull();

    // Alice cannot see or mutate Bob's notification.
    await expect(
      harness.notifications.getForUser({ userId: alice.id, notificationId: bobNotification.id }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });
    await expect(
      harness.notifications.setReadForUser({
        userId: alice.id,
        notificationId: bobNotification.id,
        isRead: true,
      }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });
    await expect(
      harness.notifications.deleteForUser({ userId: alice.id, notificationId: bobNotification.id }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });

    await expect(
      harness.notifications.listForUser({ userId: alice.id, cursor: 'not-a-cursor' }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
  });
});

describe('internal notification creation', () => {
  it('creates notifications and rejects invalid recipients/types', async () => {
    const harness = makeService();
    const user = await registerVerified(harness, { email: 'user@example.com', username: 'user_internal' });

    const created = await harness.notifications.createInternal({
      userId: user.id,
      type: 'warning',
      title: 'Heads up',
      body: 'Something happened',
    });
    expect(created).toMatchObject({
      type: 'warning',
      title: 'Heads up',
      body: 'Something happened',
      priority: 'medium',
      isRead: false,
    });
    expect(created).not.toHaveProperty('readAt');
    expect(created).not.toHaveProperty('deletedAt');

    await expect(
      harness.notifications.createInternal({
        userId: UNKNOWN_ID,
        type: 'message',
        body: 'Nobody',
      }),
    ).rejects.toMatchObject({ status: 404, code: 'USER_NOT_FOUND' });

    await expect(
      harness.notifications.createInternal({
        userId: user.id,
        type: 'admin_message',
        body: 'Not allowed internally',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });

    await harness.auth.requestDeletion({ userId: user.id, keepPosts: true });
    await expect(
      harness.notifications.createInternal({ userId: user.id, type: 'message', body: 'Stalled' }),
    ).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_PENDING_DELETION' });
  });
});

describe('admin notification management', () => {
  async function setup() {
    const harness = makeService();
    const admin = await harness.admin.createAdmin({
      email: 'admin@example.com',
      password: ADMIN_PASSWORD,
      username: 'admin_user',
    });
    const user = await registerVerified(harness, { email: 'user@example.com', username: 'target_user' });
    return { harness, admin, user };
  }

  it('creates, lists, filters, reads, and soft-deletes admin messages', async () => {
    const { harness, user } = await setup();

    const created = await harness.notifications.createAdminMessage({
      userId: user.id,
      title: 'Admin notice',
      body: 'Please read this.',
    });
    expect(created).toMatchObject({ type: 'admin_message', priority: 'medium', isRead: false });

    await harness.notifications.createInternal({
      userId: user.id,
      type: 'error',
      title: 'System error',
      body: 'Something failed.',
      priority: 'high',
    });

    const all = await harness.notifications.listForAdmin({ userId: user.id });
    expect(all.items).toHaveLength(2);
    expect(all.items[0].type).toBe('error');

    const onlyAdmin = await harness.notifications.listForAdmin({
      userId: user.id,
      type: 'admin_message',
    });
    expect(onlyAdmin.items.map((item) => item.id)).toEqual([created.id]);

    const highPriority = await harness.notifications.listForAdmin({
      userId: user.id,
      priority: 'high',
    });
    expect(highPriority.items).toHaveLength(1);

    const unread = await harness.notifications.listForAdmin({ userId: user.id, unreadOnly: true });
    expect(unread.items).toHaveLength(2);

    await harness.notifications.setReadForAdmin({ notificationId: created.id, isRead: true });
    expect(
      await harness.notifications.getForAdmin({ notificationId: created.id }),
    ).toMatchObject({ id: created.id, isRead: true });

    await harness.notifications.deleteForAdmin({ notificationId: created.id });
    await expect(
      harness.notifications.getForAdmin({ notificationId: created.id }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });
    expect(
      await harness.notifications.getForAdmin({ notificationId: created.id, includeDeleted: true }),
    ).toMatchObject({ id: created.id });

    const activeOnly = await harness.notifications.listForAdmin({ userId: user.id });
    expect(activeOnly.items).toHaveLength(1);
    const withDeleted = await harness.notifications.listForAdmin({
      userId: user.id,
      includeDeleted: true,
    });
    expect(withDeleted.items).toHaveLength(2);

    // Repeated admin deletes are idempotent; unknown ids 404.
    await expect(
      harness.notifications.deleteForAdmin({ notificationId: created.id }),
    ).resolves.toBeUndefined();
    await expect(
      harness.notifications.deleteForAdmin({ notificationId: UNKNOWN_ID }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });

    // Admin updates are refused on soft-deleted rows.
    await expect(
      harness.notifications.setReadForAdmin({ notificationId: created.id, isRead: false }),
    ).rejects.toMatchObject({ status: 404, code: 'NOTIFICATION_NOT_FOUND' });
  });

  it('rejects missing and pending recipients', async () => {
    const { harness, user } = await setup();

    await expect(
      harness.notifications.createAdminMessage({ userId: UNKNOWN_ID, body: 'Missing' }),
    ).rejects.toMatchObject({ status: 404, code: 'USER_NOT_FOUND' });
    await expect(
      harness.notifications.listForAdmin({ userId: UNKNOWN_ID }),
    ).rejects.toMatchObject({ status: 404, code: 'USER_NOT_FOUND' });

    await harness.auth.requestDeletion({ userId: user.id, keepPosts: true });
    await expect(
      harness.notifications.createAdminMessage({ userId: user.id, body: 'Pending' }),
    ).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_PENDING_DELETION' });

    // Pending-deletion users may still be inspected.
    const listed = await harness.notifications.listForAdmin({ userId: user.id });
    expect(listed.items).toEqual([]);
  });
});
