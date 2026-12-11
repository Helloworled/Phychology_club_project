import { errors } from '../lib/errors.js';

/**
 * Create a fixed-window, in-memory rate limiter.
 *
 * Requests are bucketed by client IP, method, and route, so each endpoint has
 * its own budget. This is intentionally simple: a multi-instance deployment
 * should back the counters with a shared store (e.g. Redis).
 */
export function createRateLimiter({ enabled = true, windowMs = 60000, max = 60, keyGenerator } = {}) {
  if (!enabled) {
    return function disabledRateLimiter(req, res, next) {
      return next();
    };
  }

  const buckets = new Map();

  // Periodically drop buckets whose window has expired.
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, windowMs);
  if (typeof cleanup.unref === 'function') cleanup.unref();

  function defaultKey(req) {
    return `${req.ip}:${req.method}:${req.baseUrl}${req.path}`;
  }

  return function rateLimiter(req, res, next) {
    const key = keyGenerator ? keyGenerator(req) : defaultKey(req);
    const now = Date.now();
    let bucket = buckets.get(key);

    // Start a new window when there is no bucket or the current one expired.
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      const error = errors.rateLimited(retryAfterSeconds);
      res.set('Retry-After', String(retryAfterSeconds));
      return next(error);
    }

    return next();
  };
}
