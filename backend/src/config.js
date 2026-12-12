/**
 * Configuration loading.
 *
 * All values come from environment variables with development-friendly
 * defaults. `loadConfig` accepts partial overrides (used by tests) and
 * deep-merges them, so callers only specify the fields they want to change.
 */

/** Parse a boolean-ish environment value, falling back when it is unset. */
function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return value === 'true' || value === '1' || value === 'yes';
}

/** Split a comma-separated origin allowlist into trimmed origins. */
function parseOrigins(value) {
  return String(value || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Recursively merge `overrides` into `base` without mutating either input. */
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

export function loadConfig(overrides = {}) {
  const env = process.env;
  const nodeEnv = env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';
  const appOrigin = env.APP_ORIGIN || 'http://localhost:5173';
  const allowedOrigins = parseOrigins(env.ALLOWED_ORIGINS || appOrigin);

  const base = {
    env: nodeEnv,
    port: Number(env.PORT || 3000),
    databaseUrl: env.DATABASE_URL || null,

    // Short-lived access JWT. A production secret is mandatory (checked below).
    accessToken: {
      secret: env.ACCESS_TOKEN_SECRET || (isProduction ? null : 'development-only-insecure-secret-change-me'),
      ttlSeconds: Number(env.ACCESS_TOKEN_TTL_SECONDS || 600),
    },

    // Refresh tokens use a sliding expiry capped by an absolute session age.
    refreshToken: {
      slidingTtlSeconds: Number(env.REFRESH_TOKEN_TTL_SECONDS || 7 * 24 * 60 * 60),
      absoluteTtlSeconds: Number(env.REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS || 30 * 24 * 60 * 60),
    },

    // How long a login account-selection token stays valid.
    loginSelection: {
      ttlSeconds: Number(env.LOGIN_SELECTION_TTL_SECONDS || 120),
    },

    // Email verification and password reset codes.
    verificationCode: {
      ttlSeconds: Number(env.VERIFICATION_CODE_TTL_SECONDS || 600),
      maxAttempts: Number(env.VERIFICATION_CODE_MAX_ATTEMPTS || 5),
      cooldownSeconds: Number(env.VERIFICATION_CODE_COOLDOWN_SECONDS || 60),
    },
    verificationCodeLength: 6,

    password: {
      minLength: Number(env.PASSWORD_MIN_LENGTH || 12),
      maxLength: Number(env.PASSWORD_MAX_LENGTH || 128),
    },

    username: {
      minLength: 3,
      maxLength: 100,
    },

    // Cookie paths scope the refresh token to the auth endpoints only.
    cookies: {
      secure: parseBoolean(env.COOKIE_SECURE, isProduction),
      domain: env.COOKIE_DOMAIN || undefined,
      accessPath: '/v1',
      refreshPath: '/v1/auth',
    },

    // Optional synthetic dev account (config-only, no users row). It is meant
    // for maintenance/deployment and should be disabled after deployment.
    devAccount: {
      enabled: parseBoolean(env.DEV_ACCOUNT_ENABLED, false),
      email: env.DEV_ACCOUNT_EMAIL ? String(env.DEV_ACCOUNT_EMAIL).trim().toLowerCase() : null,
      username: env.DEV_ACCOUNT_USERNAME || 'dev',
      passwordHash: env.DEV_ACCOUNT_PASSWORD_HASH || null,
      password: env.DEV_ACCOUNT_PASSWORD || null,
    },

    // CORS and CSRF share the same explicit origin allowlist.
    cors: { allowedOrigins },
    csrf: { allowedOrigins },

    // Account deletion delay and how often the worker runs.
    deletion: {
      delayDays: Number(env.ACCOUNT_DELETION_DELAY_DAYS || 7),
      workerIntervalSeconds: Number(env.DELETION_WORKER_INTERVAL_SECONDS || 60),
    },

    // Soft-deleted notifications are permanently removed after this retention
    // period. The purge worker runs on the configured interval.
    notifications: {
      retentionDays: Number(env.NOTIFICATION_RETENTION_DAYS || 30),
      purgeIntervalSeconds: Number(env.NOTIFICATION_PURGE_INTERVAL_SECONDS || 3600),
    },

    // Community-blog limits and the timezone used for daily quota resets.
    community: {
      dailyQuotaTimezone: env.DAILY_QUOTA_TIMEZONE || 'Asia/Shanghai',
      maxBottleCreationsPerDay: Number(env.BOTTLE_CREATION_DAILY_LIMIT || 3),
      maxBottlePickupsPerDay: Number(env.BOTTLE_PICKUP_DAILY_LIMIT || 20),
      maxBottleComments: Number(env.BOTTLE_MAX_COMMENTS || 150),
      maxBottleEdits: Number(env.BOTTLE_MAX_EDITS || 3),
    },

    // Shared secret for the service-to-service notification endpoint. In
    // production a key is mandatory; it is exposed to no browser origin.
    internalNotifications: {
      apiKey: env.INTERNAL_NOTIFICATIONS_API_KEY || null,
    },

    // Rate limiting is enabled by default outside tests.
    rateLimit: {
      enabled: parseBoolean(env.RATE_LIMIT_ENABLED, !isTest),
      windowMs: Number(env.RATE_LIMIT_WINDOW_MS || 60000),
      max: Number(env.RATE_LIMIT_MAX || 60),
    },
  };

  const merged = deepMerge(base, overrides);

  // Refuse to start in production with the insecure development secret.
  if (merged.env === 'production' && !merged.accessToken.secret) {
    throw new Error('ACCESS_TOKEN_SECRET must be set when NODE_ENV=production.');
  }

  // The dev account is config-only; refuse to enable it without credentials.
  if (merged.devAccount.enabled) {
    if (!merged.devAccount.email) {
      throw new Error('DEV_ACCOUNT_EMAIL must be set when the dev account is enabled.');
    }
    if (!merged.devAccount.passwordHash && !merged.devAccount.password) {
      throw new Error(
        'DEV_ACCOUNT_PASSWORD_HASH or DEV_ACCOUNT_PASSWORD must be set when the dev account is enabled.',
      );
    }
  }

  return merged;
}
