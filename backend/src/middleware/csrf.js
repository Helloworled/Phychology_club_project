import { errors } from '../lib/errors.js';

// Methods that change state and therefore must pass the Origin check.
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF protection for cookie-based authentication.
 *
 * Every state-changing request must carry an `Origin` header that exactly
 * matches the configured allowlist. Missing, `null`, or foreign origins are
 * rejected. This complements the SameSite=Lax cookie flag.
 */
export function csrfGuard(config) {
  const allowedOrigins = new Set(config.csrf.allowedOrigins);

  return function csrf(req, res, next) {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const origin = req.get('origin');
    if (!origin || origin === 'null' || !allowedOrigins.has(origin)) {
      return next(errors.csrfRejected());
    }

    return next();
  };
}
