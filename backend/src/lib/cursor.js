import { validate as isUuid } from 'uuid';
import { errors } from './errors.js';

/**
 * Opaque pagination cursors.
 *
 * The cursor is the base64url-encoded id of the last item in the page. Ids are
 * UUIDv7, so ordering by id is both stable and roughly chronological.
 */
export function encodeCursor(id) {
  return Buffer.from(String(id), 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return null;

  let id;
  try {
    id = Buffer.from(String(cursor), 'base64url').toString('utf8');
  } catch {
    throw errors.invalidCursor();
  }

  if (!isUuid(id)) {
    throw errors.invalidCursor();
  }

  return id;
}
