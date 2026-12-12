-- Internal notification storage.
-- Enumerated columns are implemented as text with CHECK constraints, matching
-- the existing schema style. Soft-deleted rows are retained for the purge
-- worker and are hidden from user-facing queries by the application.

CREATE TABLE IF NOT EXISTS notifications (
  id              uuid PRIMARY KEY,
  creation_date   timestamptz NOT NULL DEFAULT now(),
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type            text NOT NULL
                  CHECK (type IN ('error', 'warning', 'message', 'admin_message')),
  title           text CHECK (title IS NULL OR char_length(title) <= 200),
  body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  priority        text NOT NULL DEFAULT 'medium'
                  CHECK (priority IN ('high', 'medium', 'low')),
  read_at         timestamptz,
  deleted_at      timestamptz,
  extra_info      jsonb
);

-- Newest-first user listing of active notifications.
CREATE INDEX IF NOT EXISTS notifications_user_creation_active_idx
  ON notifications (user_id, creation_date DESC, id DESC)
  WHERE deleted_at IS NULL;

-- Unread-only listing and counting.
CREATE INDEX IF NOT EXISTS notifications_user_read_creation_active_idx
  ON notifications (user_id, read_at, creation_date DESC)
  WHERE deleted_at IS NULL;

-- Purge worker lookup of soft-deleted rows.
CREATE INDEX IF NOT EXISTS notifications_deleted_at_idx
  ON notifications (deleted_at)
  WHERE deleted_at IS NOT NULL;
