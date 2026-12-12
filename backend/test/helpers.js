import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createConsoleMailer } from '../src/mailer/index.js';
import { createMemoryRepositories } from '../src/repositories/memory.js';
import { createAdminService } from '../src/services/adminService.js';
import { createAuthService } from '../src/services/authService.js';
import { createCommunityService } from '../src/services/communityService.js';
import { createNotificationService } from '../src/services/notificationService.js';

export const TEST_ORIGIN = 'http://localhost:5173';
export const TEST_PASSWORD = 'correct-horse-battery-staple';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, overrides) {
  if (!isPlainObject(overrides)) return base;
  const result = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (isPlainObject(value) && isPlainObject(base[key])) {
      result[key] = deepMerge(base[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export function makeTestConfig(overrides = {}) {
  const testDefaults = {
    env: 'test',
    cookies: { secure: false },
    accessToken: { secret: 'test-access-secret' },
    rateLimit: { enabled: false },
  };
  return loadConfig(deepMerge(testDefaults, overrides));
}

export function makeService(overrides = {}) {
  const config = makeTestConfig(overrides);
  const repos = createMemoryRepositories();
  const mailer = createConsoleMailer({ log: { info() {} } });
  const state = { now: new Date('2026-12-08T00:00:00.000Z') };
  const clock = () => new Date(state.now.getTime());
  const auth = createAuthService({ config, repos, mailer, clock });
  const admin = createAdminService({ config, repos, clock });
  const notifications = createNotificationService({ repos, clock });
  const community = createCommunityService({ config, repos, clock });
  return { config, repos, mailer, auth, admin, notifications, community, state };
}

export function makeHttpApp(overrides = {}) {
  const config = makeTestConfig(overrides);
  const repos = createMemoryRepositories();
  const mailer = createConsoleMailer({ log: { info() {} } });
  const { app, auth, admin, notifications, community } = createApp({
    config,
    repos,
    mailer,
  });
  return {
    app,
    auth,
    admin,
    notifications,
    community,
    config,
    repos,
    mailer,
    origin: TEST_ORIGIN,
  };
}

export function latestCodeFor(mailer, email, purpose) {
  const normalized = email.toLowerCase();
  return mailer.outbox
    .filter((message) => message.to === normalized && (!purpose || message.purpose === purpose))
    .at(-1);
}
