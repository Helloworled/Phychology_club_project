import { v7 as uuidv7 } from 'uuid';
import { describe, expect, it } from 'vitest';
import { makeService } from './helpers.js';

async function seedUser(repos, state, username, accountType = 'regular') {
  return repos.users.create({
    id: uuidv7(),
    creationDate: state.now,
    username,
    email: `${username}@example.com`,
    emailVerified: true,
    passwordHash: 'not-used',
    accountType,
    extraInfo: null,
  });
}

function seedBottle(repos, state, userId, overrides = {}) {
  return repos.bottles.create({
    id: uuidv7(),
    creationDate: state.now,
    lastModifiedDate: state.now,
    userId,
    body: 'A seeded bottle body long enough.',
    openUntil: new Date(state.now.getTime() + 7 * 24 * 60 * 60 * 1000),
    editCount: 0,
    activeCommentCount: 0,
    extraInfo: null,
    ...overrides,
  });
}

describe('community service quotas and bottle lifecycle', () => {
  it('resets the 3-per-day creation quota at midnight in the configured timezone', async () => {
    const { repos, community, state } = makeService();
    state.now = new Date('2026-12-08T00:00:00.000Z'); // 08:00 Asia/Shanghai
    const alice = await seedUser(repos, state, 'alice_user');

    for (let index = 0; index < 3; index += 1) {
      const bottle = await community.createBottle({
        actor: alice,
        body: `Seeded bottle body number ${index + 1}.`,
      });
      expect(bottle.id).toBeTruthy();
    }

    await expect(
      community.createBottle({
        actor: alice,
        body: 'This fourth bottle should be rejected.',
      }),
    ).rejects.toMatchObject({ code: 'BOTTLE_CREATION_LIMIT_REACHED' });

    // 2026-12-09 00:00:01 Asia/Shanghai.
    state.now = new Date('2026-12-08T16:00:01.000Z');
    const afterReset = await community.createBottle({
      actor: alice,
      body: 'A bottle created after the daily reset.',
    });
    expect(afterReset.id).toBeTruthy();
  });

  it('enforces the daily pickup quota and does not count full-bottle pickups', async () => {
    const { repos, community, state } = makeService();
    state.now = new Date('2026-12-08T00:00:00.000Z');
    const alice = await seedUser(repos, state, 'alice_user');
    const bob = await seedUser(repos, state, 'bob_user');

    for (let index = 0; index < 21; index += 1) {
      await seedBottle(repos, state, alice.id);
    }

    for (let index = 0; index < 20; index += 1) {
      const picked = await community.pickBottle({ actor: bob, filter: 'all' });
      expect(picked.countedTowardLimit).toBe(true);
    }
    await expect(community.pickBottle({ actor: bob, filter: 'all' })).rejects.toMatchObject({
      code: 'BOTTLE_PICKUP_LIMIT_REACHED',
    });

    // A fresh user can still pick a full bottle; that pickup is not counted.
    const fullHarness = makeService();
    fullHarness.state.now = new Date('2026-12-08T00:00:00.000Z');
    const fullAuthor = await seedUser(fullHarness.repos, fullHarness.state, 'full_author');
    const carol = await seedUser(fullHarness.repos, fullHarness.state, 'carol_user');
    const full = await seedBottle(fullHarness.repos, fullHarness.state, fullAuthor.id, {
      activeCommentCount: 150,
    });
    const pickedFull = await fullHarness.community.pickBottle({ actor: carol, filter: 'all' });
    expect(pickedFull.countedTowardLimit).toBe(false);
    expect(pickedFull.remainingPickups).toBe(20);
    expect(pickedFull.bottle.id).toBe(full.id);
    expect(pickedFull.bottle.isFull).toBe(true);

    await expect(
      fullHarness.community.createBottleComment({
        actor: carol,
        bottleId: full.id,
        body: 'A comment on a full bottle.',
      }),
    ).rejects.toMatchObject({ code: 'BOTTLE_COMMENT_LIMIT_REACHED' });
  });

  it('hides a closed bottle from picked-only viewers but keeps it for commenters and the author', async () => {
    const { repos, community, state } = makeService();
    state.now = new Date('2026-12-08T00:00:00.000Z');
    const alice = await seedUser(repos, state, 'alice_user');
    const bob = await seedUser(repos, state, 'bob_user');
    const dave = await seedUser(repos, state, 'dave_user');

    const bottle = await community.createBottle({
      actor: alice,
      body: 'A bottle that will close soon.',
      openFor: '1d',
    });

    await community.pickBottle({ actor: bob, filter: 'all' });
    await community.pickBottle({ actor: dave, filter: 'all' });
    await community.createBottleComment({
      actor: dave,
      bottleId: bottle.id,
      body: 'Dave has commented on this bottle.',
    });

    state.now = new Date('2026-12-09T00:00:01.000Z');

    await expect(
      community.getBottle({ bottleId: bottle.id, actor: bob }),
    ).rejects.toMatchObject({ code: 'BOTTLE_NOT_FOUND' });
    expect((await community.getBottle({ bottleId: bottle.id, actor: dave })).isClosed).toBe(true);
    expect((await community.getBottle({ bottleId: bottle.id, actor: alice })).isClosed).toBe(true);

    await expect(
      community.createBottleComment({
        actor: bob,
        bottleId: bottle.id,
        body: 'Closed bottles reject new comments.',
      }),
    ).rejects.toMatchObject({ code: 'BOTTLE_NOT_FOUND' });
  });

  it('blocks ban_author actions on orphaned content and bans active authors', async () => {
    const { repos, community, state } = makeService();
    state.now = new Date('2026-12-08T00:00:00.000Z');
    const alice = await seedUser(repos, state, 'alice_user');
    const bob = await seedUser(repos, state, 'bob_user');
    const admin = await seedUser(repos, state, 'admin_user', 'admin');

    const orphan = await repos.treeHollowPosts.create({
      id: uuidv7(),
      creationDate: state.now,
      lastModifiedDate: state.now,
      userId: null,
      title: null,
      body: 'An orphaned public post body long enough.',
      visibility: 'public',
      extraInfo: null,
    });

    const orphanReport = await community.createReport({
      actor: bob,
      targetType: 'tree_hollow_post',
      targetId: orphan.id,
      reasonCode: 'other',
    });
    await expect(
      community.handleReportForAdmin({
        reportId: orphanReport.id,
        actorId: admin.id,
        action: 'ban_author',
      }),
    ).rejects.toMatchObject({ code: 'TARGET_HAS_NO_AUTHOR' });

    const post = await community.createTreeHollowPost({
      actor: alice,
      body: 'A reportable public post body long enough.',
    });
    const report = await community.createReport({
      actor: bob,
      targetType: 'tree_hollow_post',
      targetId: post.id,
      reasonCode: 'harassment',
    });
    await community.handleReportForAdmin({
      reportId: report.id,
      actorId: admin.id,
      action: 'ban_author',
      banReason: 'Repeated harassment.',
    });

    const handled = await community.getReportForAdmin({ reportId: report.id });
    expect(handled).toMatchObject({ status: 'resolved', resolution: 'author_banned' });

    await expect(
      community.createTreeHollowPost({
        actor: alice,
        body: 'A banned author cannot create content.',
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_BANNED' });

    // A ban does not prevent deleting one's own content or reporting others.
    await community.deleteTreeHollowPost({ actor: alice, postId: post.id });
    const reportAgain = await community.createReport({
      actor: alice,
      targetType: 'tree_hollow_post',
      targetId: orphan.id,
      reasonCode: 'other',
    });
    expect(reportAgain.id).toBeTruthy();
  });
});
