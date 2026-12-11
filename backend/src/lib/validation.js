import { AppError } from './errors.js';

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
