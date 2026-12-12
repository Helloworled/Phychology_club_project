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

/**
 * Generic opaque cursor for keyset pagination over arbitrary JSON-safe values.
 * Used by community listings that order by `(creation_date, id)`, tag name, or
 * block creation time.
 */
export function encodeObjectCursor(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function decodeObjectCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return null;

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
  } catch {
    throw errors.invalidCursor();
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw errors.invalidCursor();
  }
  return parsed;
}

/**
 * Notifications are ordered by `(creation_date DESC, id DESC)`. To paginate
 * that ordering stably, the cursor carries both the creation timestamp and the
 * id of the last row on the page.
 */
export function encodeNotificationCursor(createdAt, id) {
  return Buffer.from(
    JSON.stringify({ createdAt: new Date(createdAt).toISOString(), id: String(id) }),
    'utf8',
  ).toString('base64url');
}

export function decodeNotificationCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return null;

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
  } catch {
    throw errors.invalidCursor();
  }

  if (!parsed || typeof parsed !== 'object' || !isUuid(parsed.id)) {
    throw errors.invalidCursor();
  }

  const createdAt = new Date(parsed.createdAt);
  if (Number.isNaN(createdAt.getTime())) {
    throw errors.invalidCursor();
  }

  return { createdAt, id: parsed.id };
}
