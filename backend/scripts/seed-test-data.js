import { randomBytes } from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db/pool.js';
import { hashSecret } from '../src/lib/password.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const USAGE = `Usage: npm run seed -- [options]

Generates random test data for the development database. All seeded accounts
share the same password and have email_verified = true.

Options:
  --users <n>             Number of regular users (default 10, minimum 1)
  --posts <n>             Number of tree-hollow posts (default 25)
  --bottles <n>           Number of floating bottles (default 25)
  --tags <n>              Number of new tags (default 20)
  --post-comments <n>     Maximum root comments per post (default 4)
  --bottle-comments <n>   Maximum comments per bottle (default 4)
  --pickups <n>           Number of bottle pickups (default 30)
  --notifications <n>     Number of notifications (default 40)
  --reports <n>           Number of reports (default 12)
  --blocks <n>            Number of user blocks (default 12)
  --bans <n>              Number of account bans (default 2)
  --deletions <n>         Number of pending account deletions (default 0)
  --password <value>      Password for every seeded account
  --seed <number>         Seed the random generator for repeatable content
  --reset                 Delete existing application rows before seeding
  --help, -h              Show this help

Examples:
  npm run seed
  npm run seed -- --users 20 --posts 50 --bottles 50
  npm run seed -- --reset --seed 42
`;

const ADJECTIVES = [
  'calm', 'brave', 'quiet', 'bright', 'gentle', 'curious', 'kind', 'bold',
  'warm', 'open', 'steady', 'clear', 'soft', 'vivid', 'honest', 'sunny',
  'patient', 'hopeful', 'thoughtful', 'cheerful',
];

const NOUNS = [
  'river', 'meadow', 'stone', 'cloud', 'sparrow', 'forest', 'harbor',
  'willow', 'ember', 'lantern', 'bridge', 'garden', 'compass', 'echo',
  'horizon', 'valley', 'island', 'candle', 'orchard', 'breeze',
];

const WORDS = [
  'acceptance', 'attention', 'balance', 'belonging', 'boundaries', 'breath',
  'calm', 'care', 'clarity', 'comfort', 'community', 'confidence', 'courage',
  'curiosity', 'emotion', 'empathy', 'energy', 'evening', 'family', 'feeling',
  'focus', 'friendship', 'gentle', 'gratitude', 'growth', 'habit', 'healing',
  'hope', 'journey', 'kindness', 'learning', 'listening', 'loneliness',
  'meaning', 'memory', 'mindfulness', 'morning', 'motivation', 'patience',
  'peace', 'practice', 'reflection', 'rest', 'routine', 'safety', 'selfcare',
  'sleep', 'space', 'strength', 'stress', 'support', 'thought', 'trust',
  'understanding', 'values', 'wellbeing', 'wonder', 'worry',
];

const TOPIC_WORDS = [
  'anxiety', 'study', 'friendship', 'family', 'sleep', 'selfcare',
  'mindfulness', 'gratitude', 'stress', 'motivation', 'loneliness', 'growth',
  'habits', 'emotions', 'coping', 'therapy', 'boundaries', 'confidence',
  'grief', 'hope',
];

const REACTION_LABELS = [
  'shared_experience', 'understand_you', 'different_perspective', 'have_a_question',
];

const BAN_REASONS = [
  'Repeated community guideline violations.',
  'Harassment of other members.',
  'Spam or advertising in community content.',
  'Temporary suspension pending review.',
];

const COUNT_OPTIONS = {
  '--users': 'users',
  '--posts': 'posts',
  '--bottles': 'bottles',
  '--tags': 'tags',
  '--post-comments': 'postComments',
  '--bottle-comments': 'bottleComments',
  '--pickups': 'pickups',
  '--notifications': 'notifications',
  '--reports': 'reports',
  '--blocks': 'blocks',
  '--bans': 'bans',
  '--deletions': 'deletions',
};

function printUsage() {
  console.log(USAGE);
}

function parseCount(value, name) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer.`);
  }
  return parsed;
}

function parseArgs(argv) {
  const options = {
    users: 10,
    posts: 25,
    bottles: 25,
    tags: 20,
    postComments: 4,
    bottleComments: 4,
    pickups: 30,
    notifications: 40,
    reports: 12,
    blocks: 12,
    bans: 2,
    deletions: 0,
    seed: null,
    password: 'TestPassw0rd!',
    reset: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--reset') {
      options.reset = true;
      continue;
    }

    if (arg === '--seed') {
      const value = Number(argv[index + 1]);
      if (!Number.isFinite(value)) throw new Error('--seed must be a number.');
      options.seed = value >>> 0;
      index += 1;
      continue;
    }

    if (arg === '--password') {
      const value = argv[index + 1];
      if (!value) throw new Error('--password requires a value.');
      options.password = value;
      index += 1;
      continue;
    }

    if (Object.hasOwn(COUNT_OPTIONS, arg)) {
      options[COUNT_OPTIONS[arg]] = parseCount(argv[index + 1], arg);
      index += 1;
      continue;
    }

    throw new Error(`Unknown option: ${arg}`);
  }

  if (options.users < 1) throw new Error('--users must be at least 1.');
  return options;
}

function createRng(seed) {
  if (seed === null) return Math.random;

  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function int(rng, min, max) {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function chance(rng, probability) {
  return rng() < probability;
}

function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

function pickDistinct(rng, items, count) {
  if (count <= 0 || items.length === 0) return [];

  const copy = [...items];
  const result = [];
  const limit = Math.min(count, copy.length);

  for (let index = 0; index < limit; index += 1) {
    const swapIndex = int(rng, index, copy.length - 1);
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    result.push(copy[index]);
  }

  return result;
}

function weightedPick(rng, entries) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng() * total;

  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }

  return entries[entries.length - 1][0];
}

function randomDateBetween(rng, start, end) {
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (endMs <= startMs) return new Date(startMs);
  return new Date(int(rng, startMs, endMs));
}

function randomSentence(rng, minWords = 5, maxWords = 12) {
  const wordCount = int(rng, minWords, maxWords);
  const words = [];
  for (let index = 0; index < wordCount; index += 1) {
    words.push(pick(rng, WORDS));
  }
  return `${words.join(' ')}.`;
}

function randomParagraph(rng, minSentences = 2, maxSentences = 5) {
  const sentenceCount = int(rng, minSentences, maxSentences);
  const sentences = [];
  for (let index = 0; index < sentenceCount; index += 1) {
    sentences.push(randomSentence(rng));
  }
  return sentences.join(' ');
}

function randomBody(rng) {
  return randomParagraph(rng, 2, 5);
}

function randomTitle(rng) {
  return randomSentence(rng, 3, 8).replace(/\.$/, '');
}

function pickTags(rng, tagPool, max) {
  return pickDistinct(rng, tagPool, int(rng, 0, Math.min(max, tagPool.length)));
}

const REQUIRED_TABLES = [
  'users',
  'refresh_tokens',
  'verification_codes',
  'account_deletions',
  'tags',
  'report_reasons',
  'reports',
  'user_blocks',
  'account_bans',
  'tree_hollow_posts',
  'tree_hollow_comments',
  'tree_hollow_post_tags',
  'bottles',
  'bottle_comments',
  'bottle_tags',
  'bottle_pickups',
  'notifications',
];

const RESET_TABLES = [
  'bottle_pickups',
  'reports',
  'user_blocks',
  'account_bans',
  'account_deletions',
  'notifications',
  'bottle_comments',
  'bottle_tags',
  'bottles',
  'tree_hollow_comments',
  'tree_hollow_post_tags',
  'tree_hollow_posts',
  'verification_codes',
  'refresh_tokens',
  'tags',
  'users',
];

async function assertSchema(client) {
  const missing = [];

  for (const table of REQUIRED_TABLES) {
    const result = await client.query('SELECT to_regclass($1) AS name', [`public.${table}`]);
    if (!result.rows[0].name) missing.push(table);
  }

  if (missing.length > 0) {
    throw new Error(`Missing tables: ${missing.join(', ')}. Run "npm run migrate" first.`);
  }
}

async function resetData(client) {
  for (const table of RESET_TABLES) {
    await client.query(`DELETE FROM ${table}`);
  }
}

async function ensureAdmin(client, passwordHash, runTag) {
  const existing = await client.query(
    `SELECT id, username, email
       FROM users
      WHERE account_type = 'admin'
      ORDER BY creation_date ASC
      LIMIT 1`,
  );

  if (existing.rowCount > 0) {
    return { ...existing.rows[0], created: false };
  }

  const id = uuidv7();
  const username = `seed_admin_${runTag}`;
  const email = `${username}@seed.test`;

  await client.query(
    `INSERT INTO users
       (id, username, email, email_verified, password_hash, account_type)
     VALUES ($1, $2, $3, true, $4, 'admin')`,
    [id, username, email, passwordHash],
  );

  return { id, username, email, created: true };
}

async function insertTreeComment(client, rng, now, post, parent, users) {
  const id = uuidv7();
  const author = pick(rng, users);
  const start = parent ? parent.creationDate : post.creationDate;
  const creationDate = randomDateBetween(rng, start, now);
  const deletedAt = chance(rng, 0.05)
    ? randomDateBetween(rng, creationDate, now)
    : null;
  const reactionLabel = !parent && chance(rng, 0.5)
    ? pick(rng, REACTION_LABELS)
    : null;
  const body = randomParagraph(rng, 1, 3);

  await client.query(
    `INSERT INTO tree_hollow_comments
       (id, creation_date, last_modified_date, user_id, post_id,
        parent_comment_id, reaction_label, body, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      creationDate,
      deletedAt ?? creationDate,
      author.id,
      post.id,
      parent ? parent.id : null,
      reactionLabel,
      body,
      deletedAt,
    ],
  );

  return {
    id,
    userId: author.id,
    postId: post.id,
    parentId: parent ? parent.id : null,
    creationDate,
    deletedAt,
  };
}

function buildReportTargets(posts, treeComments, bottles, bottleComments) {
  const targets = [];

  for (const post of posts) {
    if (!post.deletedAt && post.visibility === 'public') {
      targets.push({
        type: 'tree_hollow_post',
        id: post.id,
        ownerId: post.userId,
        creationDate: post.creationDate,
      });
    }
  }

  for (const comment of treeComments) {
    if (!comment.deletedAt) {
      targets.push({
        type: 'tree_hollow_comment',
        id: comment.id,
        ownerId: comment.userId,
        creationDate: comment.creationDate,
      });
    }
  }

  for (const bottle of bottles) {
    if (!bottle.deletedAt) {
      targets.push({
        type: 'bottle',
        id: bottle.id,
        ownerId: bottle.userId,
        creationDate: bottle.creationDate,
      });
    }
  }

  for (const comment of bottleComments) {
    if (!comment.deletedAt) {
      targets.push({
        type: 'bottle_comment',
        id: comment.id,
        ownerId: comment.userId,
        creationDate: comment.creationDate,
      });
    }
  }

  return targets;
}

async function seed(pool, options, passwordHash) {
  const client = await pool.connect();
  const runTag = `${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;

  try {
    await client.query('BEGIN');
    await assertSchema(client);

    if (options.reset) {
      await resetData(client);
    }

    const rng = createRng(options.seed);
    const now = new Date();
    const users = [];

    for (let index = 0; index < options.users; index += 1) {
      const id = uuidv7();
      const username = `seed_${pick(rng, ADJECTIVES)}_${pick(rng, NOUNS)}_${runTag}_${index}`;
      const email = `${username}@seed.test`;
      const creationDate = randomDateBetween(
        rng,
        new Date(now.getTime() - 60 * DAY_MS),
        now,
      );

      await client.query(
        `INSERT INTO users
           (id, creation_date, username, email, email_verified, password_hash, account_type)
         VALUES ($1, $2, $3, $4, true, $5, 'regular')`,
        [id, creationDate, username, email, passwordHash],
      );

      users.push({ id, username, email, creationDate });
    }

    const admin = await ensureAdmin(client, passwordHash, runTag);

    const existingTags = await client.query(
      'SELECT id FROM tags ORDER BY creation_date DESC LIMIT 200',
    );
    const tagPool = existingTags.rows.map((row) => row.id);

    for (let index = 0; index < options.tags; index += 1) {
      const id = uuidv7();
      const name = `${pick(rng, TOPIC_WORDS)}-${runTag}-${index}`;
      await client.query('INSERT INTO tags (id, name) VALUES ($1, $2)', [id, name]);
      tagPool.push(id);
    }

    const posts = [];

    for (let index = 0; index < options.posts; index += 1) {
      const id = uuidv7();
      const author = pick(rng, users);
      const creationDate = randomDateBetween(
        rng,
        new Date(now.getTime() - 30 * DAY_MS),
        now,
      );
      const visibility = chance(rng, 0.15) ? 'private' : 'public';
      const title = chance(rng, 0.2) ? null : randomTitle(rng);
      const body = randomBody(rng);
      const deletedAt = chance(rng, 0.08)
        ? randomDateBetween(rng, creationDate, now)
        : null;

      await client.query(
        `INSERT INTO tree_hollow_posts
           (id, creation_date, last_modified_date, user_id, title, body,
            visibility, deleted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          creationDate,
          deletedAt ?? creationDate,
          author.id,
          title,
          body,
          visibility,
          deletedAt,
        ],
      );

      posts.push({ id, userId: author.id, creationDate, visibility, deletedAt });

      for (const tagId of pickTags(rng, tagPool, 5)) {
        await client.query(
          `INSERT INTO tree_hollow_post_tags (post_id, tag_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [id, tagId],
        );
      }
    }

    const treeComments = [];

    for (const post of posts) {
      if (
        options.postComments < 1
        || post.deletedAt
        || post.visibility !== 'public'
        || !chance(rng, 0.8)
      ) {
        continue;
      }

      const rootCount = int(rng, 1, Math.max(1, options.postComments));
      const roots = [];

      for (let index = 0; index < rootCount; index += 1) {
        const comment = await insertTreeComment(client, rng, now, post, null, users);
        treeComments.push(comment);
        roots.push(comment);
      }

      for (const root of roots) {
        if (!chance(rng, 0.35)) continue;

        let parent = root;
        const replyCount = int(rng, 1, 3);

        for (let index = 0; index < replyCount; index += 1) {
          const reply = await insertTreeComment(client, rng, now, post, parent, users);
          treeComments.push(reply);
          if (chance(rng, 0.4)) parent = reply;
        }
      }
    }

    const bottles = [];

    for (let index = 0; index < options.bottles; index += 1) {
      const id = uuidv7();
      const author = pick(rng, users);
      const creationDate = randomDateBetween(
        rng,
        new Date(now.getTime() - 45 * DAY_MS),
        now,
      );
      const openDays = pick(rng, [1, 7, 30, 90]);
      const openUntil = new Date(creationDate.getTime() + openDays * DAY_MS);
      const editCount = int(rng, 0, 3);
      const deletedAt = chance(rng, 0.08)
        ? randomDateBetween(rng, creationDate, now)
        : null;
      const body = randomBody(rng);

      await client.query(
        `INSERT INTO bottles
           (id, creation_date, last_modified_date, user_id, body, open_until,
            edit_count, active_comment_count, deleted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8)`,
        [
          id,
          creationDate,
          deletedAt ?? creationDate,
          author.id,
          body,
          openUntil,
          editCount,
          deletedAt,
        ],
      );

      bottles.push({
        id,
        userId: author.id,
        creationDate,
        deletedAt,
        activeCommentCount: 0,
      });

      for (const tagId of pickTags(rng, tagPool, 5)) {
        await client.query(
          `INSERT INTO bottle_tags (bottle_id, tag_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [id, tagId],
        );
      }
    }

    const bottleComments = [];

    for (const bottle of bottles) {
      if (bottle.deletedAt) continue;

      const maxComments = Math.min(options.bottleComments, users.length);
      if (maxComments < 1) continue;

      const commentCount = chance(rng, 0.25) ? 0 : int(rng, 1, maxComments);
      const authors = pickDistinct(rng, users, commentCount);
      let activeCount = 0;

      for (const author of authors) {
        const id = uuidv7();
        const creationDate = randomDateBetween(rng, bottle.creationDate, now);
        const deletedAt = chance(rng, 0.06)
          ? randomDateBetween(rng, creationDate, now)
          : null;
        const body = randomParagraph(rng, 1, 3);

        await client.query(
          `INSERT INTO bottle_comments
             (id, creation_date, last_modified_date, user_id, bottle_id,
              body, deleted_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            id,
            creationDate,
            deletedAt ?? creationDate,
            author.id,
            bottle.id,
            body,
            deletedAt,
          ],
        );

        if (!deletedAt) activeCount += 1;
        bottleComments.push({
          id,
          userId: author.id,
          bottleId: bottle.id,
          creationDate,
          deletedAt,
        });
      }

      bottle.activeCommentCount = activeCount;
      await client.query(
        'UPDATE bottles SET active_comment_count = $1 WHERE id = $2',
        [activeCount, bottle.id],
      );
    }

    const activeBottles = bottles.filter((bottle) => !bottle.deletedAt);
    let pickupsInserted = 0;

    if (activeBottles.length > 0) {
      for (let index = 0; index < options.pickups; index += 1) {
        const user = pick(rng, users);
        const bottle = pick(rng, activeBottles);
        const creationDate = randomDateBetween(rng, bottle.creationDate, now);
        const countedTowardLimit = bottle.activeCommentCount >= 150
          ? false
          : chance(rng, 0.9);

        await client.query(
          `INSERT INTO bottle_pickups
             (id, creation_date, user_id, bottle_id, counted_toward_limit)
           VALUES ($1, $2, $3, $4, $5)`,
          [uuidv7(), creationDate, user.id, bottle.id, countedTowardLimit],
        );

        pickupsInserted += 1;
      }
    }

    let notificationsInserted = 0;

    for (let index = 0; index < options.notifications; index += 1) {
      const id = uuidv7();
      const user = pick(rng, users);
      const creationDate = randomDateBetween(
        rng,
        new Date(now.getTime() - 30 * DAY_MS),
        now,
      );
      const type = weightedPick(rng, [
        ['message', 0.5],
        ['warning', 0.2],
        ['error', 0.1],
        ['admin_message', 0.2],
      ]);
      const title = chance(rng, 0.3) ? null : randomTitle(rng);
      const body = randomParagraph(rng, 1, 4);
      const priority = weightedPick(rng, [
        ['medium', 0.6],
        ['low', 0.25],
        ['high', 0.15],
      ]);
      const readAt = chance(rng, 0.4)
        ? randomDateBetween(rng, creationDate, now)
        : null;
      const deletedAt = chance(rng, 0.15)
        ? randomDateBetween(rng, creationDate, now)
        : null;

      await client.query(
        `INSERT INTO notifications
           (id, creation_date, user_id, type, title, body, priority,
            read_at, deleted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          id,
          creationDate,
          user.id,
          type,
          title,
          body,
          priority,
          readAt,
          deletedAt,
        ],
      );

      notificationsInserted += 1;
    }

    const reasons = await client.query(
      `SELECT id
         FROM report_reasons
        WHERE is_active = true
        ORDER BY sort_order ASC`,
    );
    const reportTargets = buildReportTargets(posts, treeComments, bottles, bottleComments);
    const usedReportKeys = new Set();
    let reportsInserted = 0;

    if (
      options.reports > 0
      && reportTargets.length > 0
      && reasons.rowCount > 0
      && users.length >= 2
    ) {
      for (let index = 0; index < options.reports; index += 1) {
        let inserted = false;

        for (let attempt = 0; attempt < 50 && !inserted; attempt += 1) {
          const target = pick(rng, reportTargets);
          const candidates = users.filter((user) => user.id !== target.ownerId);
          if (candidates.length === 0) continue;

          const reporter = pick(rng, candidates);
          const key = `${reporter.id}:${target.type}:${target.id}`;
          if (usedReportKeys.has(key)) continue;

          usedReportKeys.add(key);

          const creationDate = randomDateBetween(rng, target.creationDate, now);
          const status = chance(rng, 0.65)
            ? 'open'
            : chance(rng, 0.5)
              ? 'dismissed'
              : 'resolved';
          let resolution = null;
          let handledBy = null;
          let handledAt = null;

          if (status !== 'open') {
            handledBy = admin.id;
            handledAt = randomDateBetween(rng, creationDate, now);
            resolution = status === 'dismissed'
              ? 'dismissed'
              : pick(rng, ['content_deleted', 'author_banned']);
          }

          await client.query(
            `INSERT INTO reports
               (id, creation_date, reporter_id, target_type, target_id,
                reason_id, details, status, resolution, handled_by, handled_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              uuidv7(),
              creationDate,
              reporter.id,
              target.type,
              target.id,
              pick(rng, reasons.rows).id,
              chance(rng, 0.4) ? randomParagraph(rng, 1, 2) : null,
              status,
              resolution,
              handledBy,
              handledAt,
            ],
          );

          reportsInserted += 1;
          inserted = true;
        }

        if (!inserted) break;
      }
    }

    const usedBlockKeys = new Set();
    let blocksInserted = 0;

    if (options.blocks > 0 && users.length >= 2) {
      for (let index = 0; index < options.blocks; index += 1) {
        let inserted = false;

        for (let attempt = 0; attempt < 50 && !inserted; attempt += 1) {
          const blocker = pick(rng, users);
          const blocked = pick(rng, users);
          if (blocker.id === blocked.id) continue;

          const key = `${blocker.id}:${blocked.id}`;
          if (usedBlockKeys.has(key)) continue;

          usedBlockKeys.add(key);

          const result = await client.query(
            `INSERT INTO user_blocks (blocker_id, blocked_id, creation_date)
             VALUES ($1, $2, $3)
             ON CONFLICT DO NOTHING`,
            [
              blocker.id,
              blocked.id,
              randomDateBetween(rng, new Date(now.getTime() - 60 * DAY_MS), now),
            ],
          );

          if (result.rowCount > 0) {
            blocksInserted += 1;
            inserted = true;
          }
        }

        if (!inserted) break;
      }
    }

    let bansInserted = 0;

    if (options.bans > 0 && users.length > 0) {
      const targets = pickDistinct(rng, users, Math.min(options.bans, users.length));

      for (const user of targets) {
        const id = uuidv7();
        const creationDate = randomDateBetween(
          rng,
          new Date(now.getTime() - 30 * DAY_MS),
          now,
        );
        const revoked = chance(rng, 0.25);
        const expiresAt = revoked
          ? new Date(Math.max(creationDate.getTime() + DAY_MS, now.getTime() + 30 * DAY_MS))
          : chance(rng, 0.5)
            ? null
            : new Date(now.getTime() + int(rng, 1, 120) * DAY_MS);
        const revokedAt = revoked ? randomDateBetween(rng, creationDate, now) : null;

        await client.query(
          `INSERT INTO account_bans
             (id, creation_date, user_id, reason, created_by, expires_at,
              revoked_at, revoked_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            creationDate,
            user.id,
            pick(rng, BAN_REASONS),
            admin.id,
            expiresAt,
            revokedAt,
            revoked ? admin.id : null,
          ],
        );

        bansInserted += 1;
      }
    }

    let deletionsInserted = 0;

    if (options.deletions > 0 && users.length > 0) {
      const targets = pickDistinct(rng, users, Math.min(options.deletions, users.length));

      for (const user of targets) {
        const result = await client.query(
          `INSERT INTO account_deletions
             (id, creation_date, user_id, scheduled_deletion_date, keep_posts)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id) DO NOTHING`,
          [
            uuidv7(),
            now,
            user.id,
            new Date(now.getTime() + 7 * DAY_MS),
            chance(rng, 0.5),
          ],
        );

        if (result.rowCount > 0) deletionsInserted += 1;
      }
    }

    await client.query('COMMIT');

    return {
      runTag,
      password: options.password,
      users,
      admin,
      tags: options.tags,
      posts: posts.length,
      treeHollowComments: treeComments.length,
      bottles: bottles.length,
      bottleComments: bottleComments.length,
      pickups: pickupsInserted,
      notifications: notificationsInserted,
      reports: reportsInserted,
      blocks: blocksInserted,
      bans: bansInserted,
      deletions: deletionsInserted,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function printSummary(summary) {
  console.log(`Seeded random test data (run ${summary.runTag}).`);
  console.log(`Password for every seeded account: ${summary.password}`);
  console.log('');
  console.log(`Regular users: ${summary.users.length} (email_verified = true)`);
  console.log(
    `Admin: ${summary.admin.username} <${summary.admin.email}>`
      + `${summary.admin.created ? ' (created)' : ' (existing)'}`,
  );
  console.log(`Tags created: ${summary.tags}`);
  console.log(`Tree hollow posts: ${summary.posts}`);
  console.log(`Tree hollow comments: ${summary.treeHollowComments}`);
  console.log(`Bottles: ${summary.bottles}`);
  console.log(`Bottle comments: ${summary.bottleComments}`);
  console.log(`Bottle pickups: ${summary.pickups}`);
  console.log(`Notifications: ${summary.notifications}`);
  console.log(`Reports: ${summary.reports}`);
  console.log(`User blocks: ${summary.blocks}`);
  console.log(`Account bans: ${summary.bans}`);
  console.log(`Account deletions: ${summary.deletions}`);
  console.log('');
  console.log('Sample logins (email or username plus password):');

  for (const user of summary.users.slice(0, 5)) {
    console.log(`  ${user.email}  (${user.username})`);
  }

  if (summary.users.length > 5) {
    console.log(`  ... and ${summary.users.length - 5} more`);
  }

  if (summary.deletions > 0) {
    console.log('Note: accounts with pending account-deletion rows cannot log in.');
  }
}

async function main() {
  let options;

  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error('');
    printUsage();
    process.exitCode = 1;
    return;
  }

  if (options.help) {
    printUsage();
    return;
  }

  const config = loadConfig();
  if (!config.databaseUrl) {
    console.error('DATABASE_URL is required to seed test data.');
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashSecret(options.password);
  const pool = createPool(config);

  try {
    const summary = await seed(pool, options, passwordHash);
    printSummary(summary);
  } catch (error) {
    console.error('[seed] failed:', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

await main();
