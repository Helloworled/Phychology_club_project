import crypto from 'node:crypto';
import { errors } from '../lib/errors.js';

/** Constant-time comparison of two strings, tolerating different lengths. */
function timingSafeStringEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Authenticate an internal service-to-service request with a shared secret.
 *
 * The key is configured through `INTERNAL_NOTIFICATIONS_API_KEY`. It is
 * mandatory in production. Outside production an unset key leaves the endpoint
 * open to local service calls so development and tests need no setup; the
 * endpoint is still mounted outside the public CORS and cookie-auth layers.
 */
export function requireInternalApiKey(config) {
  const expected = config.internalNotifications.apiKey;
  const mustAuthenticate = Boolean(expected) || config.env === 'production';

  return function internalApiKey(req, res, next) {
    if (!mustAuthenticate) return next();

    const provided = req.get('x-internal-api-key');
    if (!expected || !provided || !timingSafeStringEqual(provided, expected)) {
      return next(errors.forbidden('Invalid internal API key.'));
    }

    return next();
  };
}
