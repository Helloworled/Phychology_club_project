import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { latestCodeFor, makeHttpApp, TEST_ORIGIN, TEST_PASSWORD } from './helpers.js';

const ADMIN_PASSWORD = 'admin-password-12345';
const UNKNOWN_ID = '00000000-0000-7000-8000-000000000001';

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

describe('community blog routes', () => {
  it('supports public tree-hollow reads, nested comments, and deleted placeholders', async () => {
    const harness = makeHttpApp();
    const alice = await createRegularAgent(harness, {
      email: 'alice@example.com',
      username: 'alice_user',
    });
    const bob = await createRegularAgent(harness, {
      email: 'bob@example.com',
      username: 'bob_user',
    });

    const created = await alice.agent
      .post('/v1/tree-hollow/posts')
      .set('Origin', TEST_ORIGIN)
      .send({
        title: 'A public title',
        body: 'This is a long enough public post body.',
        tags: ['Anxiety', 'Stress'],
      });
    expect(created.status).toBe(201);
    expect(created.body.tags.map((tag) => tag.name)).toEqual(['Anxiety', 'Stress']);
    expect(created.body.authorNickname).toBe('alice_user');

    const postId = created.body.id;
    const publicList = await request(harness.app).get('/v1/tree-hollow/posts');
    expect(publicList.status).toBe(200);
    expect(publicList.body.items.map((post) => post.id)).toContain(postId);

    const search = await request(harness.app)
      .get('/v1/tree-hollow/posts')
      .query({ q: 'public title', tag: ['anxiety', 'stress'] });
    expect(search.status).toBe(200);
    expect(search.body.items.map((post) => post.id)).toEqual([postId]);

    const tags = await request(harness.app).get('/v1/tags').query({ q: 'anx' });
    expect(tags.status).toBe(200);
    expect(tags.body.items[0]).toMatchObject({ name: 'Anxiety' });

    const top = await bob.agent
      .post(`/v1/tree-hollow/posts/${postId}/comments`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'I have been through this.', reactionLabel: 'understand_you' });
    expect(top.status).toBe(201);

    const reply = await alice.agent
      .post(`/v1/tree-hollow/posts/${postId}/comments`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Thank you for sharing.', parentCommentId: top.body.id });
    expect(reply.status).toBe(201);

    const labelOnReply = await alice.agent
      .post(`/v1/tree-hollow/posts/${postId}/comments`)
      .set('Origin', TEST_ORIGIN)
      .send({
        body: 'Invalid label reply.',
        parentCommentId: top.body.id,
        reactionLabel: 'understand_you',
      });
    expect(labelOnReply.status).toBe(422);

    // Soft-deleting the top-level comment leaves a placeholder with the reply.
    await bob.agent
      .delete(`/v1/tree-hollow/comments/${top.body.id}`)
      .set('Origin', TEST_ORIGIN)
      .expect(204);

    const comments = await request(harness.app).get(
      `/v1/tree-hollow/posts/${postId}/comments`,
    );
    expect(comments.status).toBe(200);
    expect(comments.body.items).toHaveLength(1);
    expect(comments.body.items[0]).toMatchObject({
      id: top.body.id,
      isDeleted: true,
      body: null,
      authorNickname: null,
    });
    expect(comments.body.items[0].replies).toHaveLength(1);

    // Removing the last descendant makes the deleted leaf disappear.
    await alice.agent
      .delete(`/v1/tree-hollow/comments/${reply.body.id}`)
      .set('Origin', TEST_ORIGIN)
      .expect(204);
    const empty = await request(harness.app).get(
      `/v1/tree-hollow/posts/${postId}/comments`,
    );
    expect(empty.body.items).toEqual([]);
  });

  it('enforces private posts, ownership, blocks, and personalized feeds', async () => {
    const harness = makeHttpApp();
    const alice = await createRegularAgent(harness, {
      email: 'alice@example.com',
      username: 'alice_user',
    });
    const bob = await createRegularAgent(harness, {
      email: 'bob@example.com',
      username: 'bob_user',
    });

    const priv = await alice.agent
      .post('/v1/tree-hollow/posts')
      .set('Origin', TEST_ORIGIN)
      .send({
        body: 'A private long enough post body.',
        visibility: 'private',
      });
    expect(priv.status).toBe(201);

    await request(harness.app)
      .get(`/v1/tree-hollow/posts/${priv.body.id}`)
      .expect(404);
    await bob.agent
      .post(`/v1/tree-hollow/posts/${priv.body.id}/comments`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Should not work.' })
      .expect(404);

    const own = await alice.agent.get(`/v1/users/me/tree-hollow/posts/${priv.body.id}`);
    expect(own.status).toBe(200);
    expect(own.body.visibility).toBe('private');

    const publicPost = await alice.agent
      .post('/v1/tree-hollow/posts')
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Another long enough public body.' });
    expect(publicPost.status).toBe(201);

    const blocked = await bob.agent
      .post('/v1/users/me/blocks')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'alice_user' });
    expect(blocked.status).toBe(201);
    expect(blocked.body.username).toBe('alice_user');

    const feed = await bob.agent.get('/v1/users/me/tree-hollow/feed');
    expect(feed.status).toBe(200);
    expect(feed.body.items.map((post) => post.id)).not.toContain(publicPost.body.id);
    expect(feed.headers['cache-control']).toBe('no-store');

    const publicFeed = await request(harness.app).get('/v1/tree-hollow/posts');
    expect(publicFeed.body.items.map((post) => post.id)).toContain(publicPost.body.id);

    // Blocks do not affect direct access by ID.
    await request(harness.app)
      .get(`/v1/tree-hollow/posts/${publicPost.body.id}`)
      .expect(200);

    const blocks = await bob.agent.get('/v1/users/me/blocks');
    expect(blocks.status).toBe(200);
    expect(blocks.body.items).toHaveLength(1);

    await bob.agent
      .delete('/v1/users/me/blocks/alice_user')
      .set('Origin', TEST_ORIGIN)
      .expect(204);
    expect((await bob.agent.get('/v1/users/me/blocks')).body.items).toEqual([]);
  });

  it('implements floating-bottle pickup, one comment per user, and edit limits', async () => {
    const harness = makeHttpApp();
    const alice = await createRegularAgent(harness, {
      email: 'alice@example.com',
      username: 'alice_user',
    });
    const bob = await createRegularAgent(harness, {
      email: 'bob@example.com',
      username: 'bob_user',
    });

    const created = await alice.agent
      .post('/v1/bottles')
      .set('Origin', TEST_ORIGIN)
      .send({
        body: 'A bottle body that is long enough.',
        tags: ['stress'],
        openFor: '7d',
      });
    expect(created.status).toBe(201);
    expect(created.body.isOwn).toBe(true);
    expect(created.body.editsRemaining).toBe(3);
    expect(created.body.tags[0].name).toBe('stress');

    const bottleId = created.body.id;

    // An author cannot pick their own bottle; no candidates -> 204.
    const ownPick = await alice.agent
      .post('/v1/bottles/pick')
      .set('Origin', TEST_ORIGIN)
      .send({ filter: 'all' });
    expect(ownPick.status).toBe(204);

    const picked = await bob.agent
      .post('/v1/bottles/pick')
      .set('Origin', TEST_ORIGIN)
      .send({ filter: 'not_commented' });
    expect(picked.status).toBe(200);
    expect(picked.body.countedTowardLimit).toBe(true);
    expect(picked.body.remainingPickups).toBe(19);
    expect(picked.body.bottle.id).toBe(bottleId);

    const direct = await bob.agent.get(`/v1/bottles/${bottleId}`);
    expect(direct.status).toBe(200);
    expect(direct.body.hasCommented).toBe(false);

    const comment = await bob.agent
      .post(`/v1/bottles/${bottleId}/comments`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'A bottle comment.' });
    expect(comment.status).toBe(201);
    expect(comment.body.isOwn).toBe(true);

    const duplicate = await bob.agent
      .post(`/v1/bottles/${bottleId}/comments`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Another comment.' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('BOTTLE_ALREADY_COMMENTED');

    const list = await bob.agent.get(`/v1/bottles/${bottleId}/comments`);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ isOwn: true, body: 'A bottle comment.' });

    const commented = await bob.agent.get('/v1/users/me/bottles/commented');
    expect(commented.body.items.map((bottle) => bottle.id)).toContain(bottleId);
    expect(commented.body.items[0].hasCommented).toBe(true);

    // Three edits are allowed; the fourth is rejected.
    for (let index = 0; index < 3; index += 1) {
      await alice.agent
        .patch(`/v1/bottles/${bottleId}`)
        .set('Origin', TEST_ORIGIN)
        .send({ body: `Edited bottle body number ${index + 1}.` })
        .expect(204);
    }
    const fourth = await alice.agent
      .patch(`/v1/bottles/${bottleId}`)
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Fourth edit should fail.' });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe('BOTTLE_EDIT_LIMIT_REACHED');

    const ownBottles = await alice.agent.get('/v1/users/me/bottles');
    expect(ownBottles.body.items[0]).toMatchObject({ id: bottleId, editsRemaining: 0 });
  });

  it('handles reports, admin moderation, and account bans', async () => {
    const harness = makeHttpApp();
    const alice = await createRegularAgent(harness, {
      email: 'alice@example.com',
      username: 'alice_user',
    });
    const bob = await createRegularAgent(harness, {
      email: 'bob@example.com',
      username: 'bob_user',
    });
    const admin = await createAdminAgent(harness, {
      email: 'admin@example.com',
      username: 'admin_user',
    });

    const post = await alice.agent
      .post('/v1/tree-hollow/posts')
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'A public post body long enough.' });
    expect(post.status).toBe(201);

    const reasons = await request(harness.app).get('/v1/report-reasons');
    expect(reasons.status).toBe(200);
    expect(reasons.body.items.some((reason) => reason.code === 'personal_attack')).toBe(true);

    const selfReport = await alice.agent
      .post('/v1/reports')
      .set('Origin', TEST_ORIGIN)
      .send({
        targetType: 'tree_hollow_post',
        targetId: post.body.id,
        reasonCode: 'personal_attack',
      });
    expect(selfReport.status).toBe(403);
    expect(selfReport.body.error.code).toBe('CANNOT_REPORT_SELF');

    const report = await bob.agent
      .post('/v1/reports')
      .set('Origin', TEST_ORIGIN)
      .send({
        targetType: 'tree_hollow_post',
        targetId: post.body.id,
        reasonCode: 'personal_attack',
        details: 'Insulting content.',
      });
    expect(report.status).toBe(201);
    expect(report.body.status).toBe('open');

    const duplicate = await bob.agent
      .post('/v1/reports')
      .set('Origin', TEST_ORIGIN)
      .send({
        targetType: 'tree_hollow_post',
        targetId: post.body.id,
        reasonCode: 'harassment',
      });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_REPORTED');

    const adminList = await admin.agent.get('/v1/admin/reports');
    expect(adminList.status).toBe(200);
    expect(adminList.body.items[0]).toMatchObject({
      id: report.body.id,
      targetAuthorId: alice.user.id,
      status: 'open',
    });

    const single = await admin.agent.get(`/v1/admin/reports/${report.body.id}`);
    expect(single.status).toBe(200);
    expect(single.body.target.id).toBe(post.body.id);

    const ban = await admin.agent
      .post(`/v1/admin/users/${alice.user.id}/bans`)
      .set('Origin', TEST_ORIGIN)
      .send({ reason: 'Repeated harassment.' });
    expect(ban.status).toBe(201);

    const bannedPost = await alice.agent
      .post('/v1/tree-hollow/posts')
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'This should be blocked by the ban.' });
    expect(bannedPost.status).toBe(403);
    expect(bannedPost.body.error.code).toBe('ACCOUNT_BANNED');

    const resolved = await admin.agent
      .patch(`/v1/admin/reports/${report.body.id}`)
      .set('Origin', TEST_ORIGIN)
      .send({ action: 'dismiss' });
    expect(resolved.status).toBe(204);

    const handled = await admin.agent.get(`/v1/admin/reports/${report.body.id}`);
    expect(handled.body).toMatchObject({ status: 'dismissed', resolution: 'dismissed' });

    const bans = await admin.agent.get(`/v1/admin/users/${alice.user.id}/bans`);
    expect(bans.body.items).toHaveLength(1);

    await admin.agent
      .delete(`/v1/admin/users/${alice.user.id}/bans/${ban.body.id}`)
      .set('Origin', TEST_ORIGIN)
      .expect(204);

    const afterUnban = await alice.agent
      .post('/v1/tree-hollow/posts')
      .set('Origin', TEST_ORIGIN)
      .send({ body: 'Posting works again after the ban.' });
    expect(afterUnban.status).toBe(201);

    // Unknown resources and self-moderation guards.
    await request(harness.app)
      .get(`/v1/tree-hollow/posts/${UNKNOWN_ID}`)
      .expect(404);
    const selfBan = await admin.agent
      .post(`/v1/admin/users/${admin.user.id}/bans`)
      .set('Origin', TEST_ORIGIN)
      .send({ reason: 'Self ban.' });
    expect(selfBan.status).toBe(403);
    expect(selfBan.body.error.code).toBe('CANNOT_BAN_SELF');
  });
});
