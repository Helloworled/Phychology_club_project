-- Community blog: split tree-hollow and floating-bottle subsystems.
-- The previous shared posts/comments/post_tags tables are replaced.

DROP TABLE IF EXISTS post_tags;
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS posts;

-- Case-insensitive substring search over tree-hollow title/body.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------------
-- Shared blog services
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS report_reasons (
  id            uuid PRIMARY KEY,
  creation_date timestamptz NOT NULL DEFAULT now(),
  code          text NOT NULL,
  display_name  text NOT NULL CHECK (char_length(display_name) <= 100),
  description   text CHECK (description IS NULL OR char_length(description) <= 500),
  is_active     boolean NOT NULL DEFAULT true,
  sort_order    integer NOT NULL DEFAULT 0,
  extra_info    jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS report_reasons_code_unique
  ON report_reasons (code);
CREATE INDEX IF NOT EXISTS report_reasons_active_sort_idx
  ON report_reasons (is_active, sort_order);

INSERT INTO report_reasons (id, code, display_name, description, sort_order)
VALUES
  ('00000000-0000-7000-8000-000000000101', 'personal_attack', 'Personal attack', 'Insults, harassment, or targeted abuse.', 10),
  ('00000000-0000-7000-8000-000000000102', 'privacy_leak', 'Privacy leak', 'Reveals private information without consent.', 20),
  ('00000000-0000-7000-8000-000000000103', 'rumor', 'Rumor', 'Unverified or misleading claims.', 30),
  ('00000000-0000-7000-8000-000000000104', 'self_harm_incitement', 'Self-harm incitement', 'Encourages self-harm or suicide.', 40),
  ('00000000-0000-7000-8000-000000000105', 'advertising', 'Advertising', 'Spam or unsolicited promotion.', 50),
  ('00000000-0000-7000-8000-000000000106', 'harassment', 'Harassment', 'Repeated unwanted contact or intimidation.', 60),
  ('00000000-0000-7000-8000-000000000107', 'malicious_argument', 'Malicious argument', 'Bad-faith arguing or provocation.', 70),
  ('00000000-0000-7000-8000-000000000108', 'other', 'Other', 'Other community-guideline violation.', 80)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS reports (
  id            uuid PRIMARY KEY,
  creation_date timestamptz NOT NULL DEFAULT now(),
  reporter_id   uuid REFERENCES users (id) ON DELETE SET NULL,
  target_type   text NOT NULL
                CHECK (target_type IN ('tree_hollow_post', 'tree_hollow_comment', 'bottle', 'bottle_comment')),
  target_id     uuid NOT NULL,
  reason_id     uuid NOT NULL REFERENCES report_reasons (id) ON DELETE RESTRICT,
  details       text CHECK (details IS NULL OR char_length(details) <= 2000),
  status        text NOT NULL DEFAULT 'open'
                CHECK (status IN ('open', 'dismissed', 'resolved')),
  resolution    text
                CHECK (resolution IS NULL OR resolution IN ('dismissed', 'content_deleted', 'author_banned')),
  handled_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  handled_at    timestamptz,
  extra_info    jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS reports_reporter_target_unique
  ON reports (reporter_id, target_type, target_id)
  WHERE reporter_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_status_creation_idx
  ON reports (status, creation_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS reports_target_idx
  ON reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS reports_reporter_idx
  ON reports (reporter_id);

CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  blocked_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  creation_date timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx
  ON user_blocks (blocked_id);

CREATE TABLE IF NOT EXISTS account_bans (
  id            uuid PRIMARY KEY,
  creation_date timestamptz NOT NULL DEFAULT now(),
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason        text CHECK (reason IS NULL OR char_length(reason) <= 500),
  created_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  expires_at    timestamptz,
  revoked_at    timestamptz,
  revoked_by    uuid REFERENCES users (id) ON DELETE SET NULL,
  extra_info    jsonb,
  CHECK (expires_at IS NULL OR expires_at > creation_date)
);

CREATE INDEX IF NOT EXISTS account_bans_active_user_idx
  ON account_bans (user_id)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS account_bans_active_expiry_idx
  ON account_bans (expires_at)
  WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Tree hollow
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS tree_hollow_posts (
  id                 uuid PRIMARY KEY,
  creation_date      timestamptz NOT NULL DEFAULT now(),
  last_modified_date timestamptz NOT NULL DEFAULT now(),
  user_id            uuid REFERENCES users (id) ON DELETE SET NULL,
  title              text CHECK (title IS NULL OR char_length(title) <= 250),
  body               text NOT NULL CHECK (char_length(body) <= 25000),
  visibility         text NOT NULL DEFAULT 'public'
                     CHECK (visibility IN ('public', 'private')),
  deleted_at         timestamptz,
  extra_info         jsonb
);

CREATE INDEX IF NOT EXISTS tree_hollow_posts_public_feed_idx
  ON tree_hollow_posts (creation_date DESC, id DESC)
  WHERE deleted_at IS NULL AND visibility = 'public';
CREATE INDEX IF NOT EXISTS tree_hollow_posts_user_idx
  ON tree_hollow_posts (user_id, creation_date DESC, id DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS tree_hollow_posts_title_trgm_idx
  ON tree_hollow_posts USING gin (title gin_trgm_ops)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS tree_hollow_posts_body_trgm_idx
  ON tree_hollow_posts USING gin (body gin_trgm_ops)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS tree_hollow_comments (
  id                 uuid PRIMARY KEY,
  creation_date      timestamptz NOT NULL DEFAULT now(),
  last_modified_date timestamptz NOT NULL DEFAULT now(),
  user_id            uuid REFERENCES users (id) ON DELETE SET NULL,
  post_id            uuid NOT NULL REFERENCES tree_hollow_posts (id) ON DELETE CASCADE,
  parent_comment_id  uuid REFERENCES tree_hollow_comments (id) ON DELETE CASCADE,
  reaction_label     text
                     CHECK (reaction_label IS NULL OR reaction_label IN
                       ('shared_experience', 'understand_you', 'different_perspective', 'have_a_question')),
  body               text NOT NULL CHECK (char_length(body) <= 25000),
  deleted_at         timestamptz,
  extra_info         jsonb,
  CHECK (parent_comment_id IS NULL OR reaction_label IS NULL)
);

CREATE INDEX IF NOT EXISTS tree_hollow_comments_post_idx
  ON tree_hollow_comments (post_id, creation_date, id);
CREATE INDEX IF NOT EXISTS tree_hollow_comments_parent_idx
  ON tree_hollow_comments (parent_comment_id);
CREATE INDEX IF NOT EXISTS tree_hollow_comments_user_idx
  ON tree_hollow_comments (user_id);

CREATE TABLE IF NOT EXISTS tree_hollow_post_tags (
  post_id uuid NOT NULL REFERENCES tree_hollow_posts (id) ON DELETE CASCADE,
  tag_id  uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

CREATE INDEX IF NOT EXISTS tree_hollow_post_tags_tag_idx
  ON tree_hollow_post_tags (tag_id);

-- ---------------------------------------------------------------------------
-- Floating bottle
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bottles (
  id                   uuid PRIMARY KEY,
  creation_date        timestamptz NOT NULL DEFAULT now(),
  last_modified_date   timestamptz NOT NULL DEFAULT now(),
  user_id              uuid REFERENCES users (id) ON DELETE SET NULL,
  body                 text NOT NULL CHECK (char_length(body) <= 25000),
  open_until           timestamptz NOT NULL,
  edit_count           integer NOT NULL DEFAULT 0 CHECK (edit_count BETWEEN 0 AND 3),
  active_comment_count integer NOT NULL DEFAULT 0 CHECK (active_comment_count >= 0),
  deleted_at           timestamptz,
  extra_info           jsonb,
  CHECK (open_until > creation_date)
);

CREATE INDEX IF NOT EXISTS bottles_user_idx
  ON bottles (user_id, creation_date DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS bottles_open_until_idx
  ON bottles (open_until)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS bottles_active_comments_idx
  ON bottles (active_comment_count);

CREATE TABLE IF NOT EXISTS bottle_comments (
  id                 uuid PRIMARY KEY,
  creation_date      timestamptz NOT NULL DEFAULT now(),
  last_modified_date timestamptz NOT NULL DEFAULT now(),
  user_id            uuid REFERENCES users (id) ON DELETE SET NULL,
  bottle_id          uuid NOT NULL REFERENCES bottles (id) ON DELETE CASCADE,
  body               text NOT NULL CHECK (char_length(body) <= 25000),
  deleted_at         timestamptz,
  extra_info         jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS bottle_comments_bottle_user_unique
  ON bottle_comments (bottle_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bottle_comments_bottle_active_idx
  ON bottle_comments (bottle_id, creation_date, id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS bottle_comments_user_idx
  ON bottle_comments (user_id);

CREATE TABLE IF NOT EXISTS bottle_tags (
  bottle_id uuid NOT NULL REFERENCES bottles (id) ON DELETE CASCADE,
  tag_id    uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (bottle_id, tag_id)
);

CREATE INDEX IF NOT EXISTS bottle_tags_tag_idx
  ON bottle_tags (tag_id);

CREATE TABLE IF NOT EXISTS bottle_pickups (
  id                  uuid PRIMARY KEY,
  creation_date       timestamptz NOT NULL DEFAULT now(),
  user_id             uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  bottle_id           uuid NOT NULL REFERENCES bottles (id) ON DELETE CASCADE,
  counted_toward_limit boolean NOT NULL DEFAULT true,
  extra_info          jsonb
);

CREATE INDEX IF NOT EXISTS bottle_pickups_user_creation_idx
  ON bottle_pickups (user_id, creation_date DESC);
CREATE INDEX IF NOT EXISTS bottle_pickups_bottle_idx
  ON bottle_pickups (bottle_id);
