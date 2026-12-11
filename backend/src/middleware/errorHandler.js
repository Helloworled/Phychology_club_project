import { AppError } from '../lib/errors.js';

/** Fallback handler for unknown routes. */
export function notFound(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Resource not found.' },
  });
}

/**
 * Central error handler that renders the documented error envelope.
 *
 * - AppError carries its own status/code/details.
 * - Body-parser errors are mapped to the matching client errors.
 * - Anything else is logged and reported as a generic 500.
 */
export function errorHandler(err, req, res, next) {
  // If a response already started, let Express close the connection.
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    if (err.retryAfterSeconds !== undefined) {
      res.set('Retry-After', String(Math.max(1, Math.ceil(err.retryAfterSeconds))));
    }
    const payload = { error: { code: err.code, message: err.message } };
    if (err.details !== undefined) {
      payload.error.details = err.details;
    }
    res.status(err.status).json(payload);
    return undefined;
  }

  // Malformed JSON from express.json().
  if (err && err.type === 'entity.parse.failed') {
    res.status(422).json({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON.' },
    });
    return undefined;
  }

  // Request body exceeded the configured size limit.
  if (err && err.type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' },
    });
    return undefined;
  }

  console.error('[error]', err);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' },
  });
  return undefined;
}
