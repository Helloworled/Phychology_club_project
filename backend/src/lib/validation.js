import { z } from 'zod';
import { AppError } from './errors.js';

/**
 * Parse a boolean query parameter. Only the literal strings `true` and `false`
 * (or booleans, when used directly in tests) are accepted; anything else is a
 * validation error. An omitted parameter yields `undefined` so callers can
 * apply their own default.
 */
export const booleanQueryParam = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
}, z.boolean().optional());

/**
 * Validate a request payload with a Zod schema.
 *
 * On failure, throws a 422 VALIDATION_ERROR whose `details` array lists each
 * invalid field, matching the API's documented error envelope.
 */
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join('.') : '(root)',
      issue: issue.message,
    }));
    throw new AppError(422, 'VALIDATION_ERROR', 'Request validation failed.', details);
  }
  return result.data;
}
