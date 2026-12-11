-- Initial schema for the Psychology club project.
-- Enumerated columns are implemented as text with CHECK constraints so the
-- values are enforced without requiring separate PostgreSQL enum types.

-- ---------------------------------------------------------------------------
-- Authentication tables (stage 1)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id              uuid PRIMARY KEY,
  creation_date   timestamptz NOT NULL DEFAULT now(),
  username        text NOT NULL,
  email           text NOT NULL,
  email_verified  boolean NOT NULL DEFAULT false,
  password_hash   text NOT NULL,
  account_type    text NOT NULL DEFAULT 'regular'
                  CHECK (account_type IN ('regular', 'admin')),
  extra_info      jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_unique
  ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_account_type_unique
  ON users (lower(email), account_type);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id                        uuid PRIMARY KEY,
  creation_date             timestamptz NOT NULL DEFAULT now(),
  user_id                   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expiration_date           timestamptz NOT NULL,
  absolute_expiration_date  timestamptz NOT NULL,
  token_hash                text NOT NULL,
  extra_info                jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS refresh_tokens_token_hash_unique
  ON refresh_tokens (token_hash);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_idx
  ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_expiration_date_idx
  ON refresh_tokens (expiration_date);

CREATE TABLE IF NOT EXISTS verification_codes (
  id              uuid PRIMARY KEY,
  creation_date   timestamptz NOT NULL DEFAULT now(),
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose         text NOT NULL
                  CHECK (purpose IN ('email_verification', 'password_reset')),
  expiration_date timestamptz NOT NULL,
  code_hash       text NOT NULL,
  attempt_count   integer NOT NULL DEFAULT 0,
  extra_info      jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS verification_codes_user_purpose_unique
  ON verification_codes (user_id, purpose);
CREATE INDEX IF NOT EXISTS verification_codes_expiration_date_idx
  ON verification_codes (expiration_date);

CREATE TABLE IF NOT EXISTS account_deletions (
  id                       uuid PRIMARY KEY,
  creation_date            timestamptz NOT NULL DEFAULT now(),
  user_id                  uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  scheduled_deletion_date  timestamptz NOT NULL,
  keep_posts               boolean NOT NULL,
  extra_info               jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS account_deletions_user_id_unique
  ON account_deletions (user_id);
CREATE INDEX IF NOT EXISTS account_deletions_scheduled_date_idx
  ON account_deletions (scheduled_deletion_date);

-- ---------------------------------------------------------------------------
-- Community blog tables
-- Created with the auth schema so the account-deletion worker has the correct
-- foreign-key behavior for retained/orphaned posts and comments.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS posts (
  id              uuid PRIMARY KEY,
  creation_date   timestamptz NOT NULL DEFAULT now(),
  user_id         uuid REFERENCES users (id) ON DELETE SET NULL,
  title           text NOT NULL CHECK (char_length(title) <= 250),
  category        text NOT NULL
                  CHECK (category IN ('floating_bottle', 'tree_hollow')),
  body            text NOT NULL CHECK (char_length(body) <= 25000),
  type            text NOT NULL
                  CHECK (type IN ('private', 'public')),
  extra_info      jsonb
);

CREATE INDEX IF NOT EXISTS posts_user_id_idx ON posts (user_id);

CREATE TABLE IF NOT EXISTS comments (
  id              uuid PRIMARY KEY,
  creation_date   timestamptz NOT NULL DEFAULT now(),
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  post_id         uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  body            text NOT NULL CHECK (char_length(body) <= 25000),
  extra_info      jsonb
);

CREATE INDEX IF NOT EXISTS comments_post_id_idx ON comments (post_id);
CREATE INDEX IF NOT EXISTS comments_user_id_idx ON comments (user_id);

CREATE TABLE IF NOT EXISTS tags (
  id              uuid PRIMARY KEY,
  creation_date   timestamptz NOT NULL DEFAULT now(),
  name            text NOT NULL CHECK (char_length(name) <= 50),
  extra_info      jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS tags_name_lower_unique
  ON tags (lower(name));

CREATE TABLE IF NOT EXISTS post_tags (
  post_id  uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  tag_id   uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);
