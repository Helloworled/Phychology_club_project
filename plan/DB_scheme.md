# This file documents the various database schemes used in the project:

### Database scheme:

All timestamps are stored as `timestamptz` in UTC. IDs are UUIDv7. Stage 1 creates the regular-user authentication tables; admin and dev accounts are stage 2. The dev account has no `users` row and must not use persisted user-owned resources.

#### Authentication:

**Tables:**

##### 1. users:

| id            | creation_date         | username                                                                                              | email                                                                       | email_verified                   | password_hash                   | account_type                                             | extra_info                      |
| ------------- | --------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------- | ------------------------------- | -------------------------------------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null | string, required, 3-100 chars, letters/digits/`_`/`-`, global unique (case-insensitive), no `@` | string, required, max 254 chars, unique per account_type (case-insensitive) | boolean, not null, default false | string, required, Argon2id hash | enum (regular, admin); dev is config-only and not stored | jsonb, optional, about the user |
| global unique | allow duplicate       | global unique                                                                                         | composite unique with account_type                                          | allow duplicate                  | allow duplicate                 | allow duplicate                                          | allow duplicate                 |

- `username` is always present. If the client omits it at registration, the server generates a random unique username. The email is never used as the username.
- `email` is normalized to lowercase before storage and comparison. Login is blocked until `email_verified = true`.
- In stage 1, only `regular` accounts exist.

##### 2. refresh_tokens:

| id            | creation_date         | user_id                                          | expiration_date             | absolute_expiration_date            | token_hash                        | extra_info                        |
| ------------- | --------------------- | ------------------------------------------------ | --------------------------- | ----------------------------------- | --------------------------------- | --------------------------------- |
| uuidv7 PK     | timestamptz, not null | uuidv7, not null, FK users(id) ON DELETE CASCADE | timestamptz, sliding expiry | timestamptz, maximum session expiry | string, not null, globally unique | jsonb, optional, session metadata |
| global unique | allow duplicate       | allow duplicate                                  | allow duplicate             | allow duplicate                     | global unique                     | allow duplicate                   |

- Only the refresh-token hash is stored; the raw token is never stored.
- Refreshing extends `expiration_date` to `min(now + refresh TTL, absolute_expiration_date)` and never past the absolute expiry.
- Refresh tokens are not rotated.
- Logout deletes the row matching the presented token hash. Password reset deletes all rows for the account. A deletion request deletes all rows for the account immediately.
- The dev account has no refresh tokens.

##### 3. verification_codes:

| id            | creation_date         | user_id                                          | purpose                                   | expiration_date        | code_hash                                     | attempt_count                | extra_info                        |
| ------------- | --------------------- | ------------------------------------------------ | ----------------------------------------- | ---------------------- | --------------------------------------------- | ---------------------------- | --------------------------------- |
| uuidv7 PK     | timestamptz, not null | uuidv7, not null, FK users(id) ON DELETE CASCADE | enum (email_verification, password_reset) | timestamptz, short TTL | string, not null, max 255 chars (hashed code) | integer, not null, default 0 | jsonb, optional, request metadata |
| global unique | allow duplicate       | allow duplicate                                  | allow duplicate                           | allow duplicate        | allow duplicate                               | allow duplicate              | allow duplicate                   |

- `(user_id, purpose)` is unique, so at most one active code exists per user and purpose.
- Only a hash of the verification code is stored.
- A code expires after a short server-configured TTL, allows a limited number of failed attempts, and is deleted after use, expiry, or too many attempts.
- A pending-deletion account has no verification codes; all rows are deleted immediately when deletion is requested.

##### 4. account_deletions:

| id            | creation_date         | user_id                                                         | scheduled_deletion_date            | keep_posts                                                                    | extra_info                        |
| ------------- | --------------------- | --------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------- | --------------------------------- |
| uuidv7 PK     | timestamptz, not null | uuidv7, not null, global unique, FK users(id) ON DELETE CASCADE | timestamptz, 7 days after creation | boolean, not null; true retains posts, false deletes posts and their comments | jsonb, optional, request metadata |
| global unique | allow duplicate       | global unique                                                   | allow duplicate                    | allow duplicate                                                               | allow duplicate                   |

- A row exists only while a deletion request is pending. Its presence is the pending-deletion state. Only regular accounts use this flow; admin deletion is stage 2 and immediate.
- A pending deletion immediately stalls the account: the application deletes all refresh tokens and verification codes, rejects login, and rejects every authenticated endpoint with `ACCOUNT_PENDING_DELETION` except that re-requesting deletion returns `DELETION_ALREADY_REQUESTED`.
- The user cannot revert the request. In stage 2, an admin may delete the row before `scheduled_deletion_date` to restore the account.
- At `scheduled_deletion_date`, the account is permanently deleted and cannot be reverted.
- If `keep_posts = true`, the user’s posts are retained with `user_id = NULL` (orphaned); private orphaned posts are not exposed publicly. If `keep_posts = false`, the user’s posts and all comments on those posts are deleted. The user’s own comments on other users’ posts are always deleted when the account is deleted.

#### Post:

**Tables:**

##### 1. posts:

| id            | creation_date         | user_id                                           | title                                | category                            | body                                                                                  | type                   | extra_info                       |
| ------------- | --------------------- | ------------------------------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------- | ---------------------- | -------------------------------- |
| uuidv7 PK     | timestamptz, not null | uuidv7, nullable, FK users(id) ON DELETE SET NULL | string, required, max 250 characters | enum (floating_bottle, tree_hollow) | string, required, max 25000 characters (database limit; application enforces 10-1000) | enum (private, public) | jsonb, optional, about this post |
| global unique | allow duplicate       | allow duplicate                                   | allow duplicate                      | allow duplicate                     | allow duplicate                                                                       | allow duplicate        | allow duplicate                  |

- `user_id` is nullable so retained posts can be orphaned when their owner account is deleted.
- Private orphaned posts remain stored but are not returned by public endpoints or regular-user endpoints.
- If the owner account is deleted with `keep_posts = false`, the application deletes the post; comments cascade.

##### 2. comments:

| id            | creation_date         | user_id                                          | post_id                                          | body                                   | extra_info                          |
| ------------- | --------------------- | ------------------------------------------------ | ------------------------------------------------ | -------------------------------------- | ----------------------------------- |
| uuidv7 PK     | timestamptz, not null | uuidv7, not null, FK users(id) ON DELETE CASCADE | uuidv7, not null, FK posts(id) ON DELETE CASCADE | string, required, max 25000 characters | jsonb, optional, about this comment |
| global unique | allow duplicate       | allow duplicate                                  | allow duplicate                                  | allow duplicate                        | allow duplicate                     |

- `body` is required.
- Comments are flat; replying to another comment is not supported.
- Comments authored by a deleted account are deleted. Comments by other users on a retained post remain.
- For floating-bottle posts, the stored `user_id` is used for permission checks but the author is never exposed in API responses.

##### 3. tags:

| id            | creation_date         | name                                                           | extra_info                      |
| ------------- | --------------------- | -------------------------------------------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null | string, required, max 50 characters, unique (case-insensitive) | jsonb, optional, about this tag |
| global unique | allow duplicate       | global unique                                                  | allow duplicate                 |

##### 4. post_tags:

| post_id                                          | tag_id                                          |
| ------------------------------------------------ | ----------------------------------------------- |
| uuidv7, not null, FK posts(id) ON DELETE CASCADE | uuidv7, not null, FK tags(id) ON DELETE CASCADE |
| composite primary key / unique (post_id, tag_id) | allow duplicate                                 |

A post can have at most 15 tags; this limit is enforced by the application layer.

#### Notification:

**Tables:**

##### 1. notifications:

| id            | creation_date                        | user_id                                          | type                                          | title                           | body                             | priority                                 | read_at                          | deleted_at                              | extra_info                     |
| ------------- | ------------------------------------ | ------------------------------------------------ | --------------------------------------------- | ------------------------------- | -------------------------------- | ---------------------------------------- | -------------------------------- | --------------------------------------- | ------------------------------ |
| uuidv7 PK     | timestamptz, not null, default now() | uuidv7, not null, FK users(id) ON DELETE CASCADE | enum (error, warning, message, admin_message) | string, optional, max 200 chars | string, required, max 5000 chars | enum (high, medium, low), default medium | timestamptz, nullable, read time | timestamptz, nullable, soft-delete time | jsonb, optional, internal only |
| global unique | allow duplicate                      | allow duplicate                                  | allow duplicate                               | allow duplicate                 | allow duplicate                 | allow duplicate                          | allow duplicate                  | allow duplicate                         | allow duplicate                |

- `user_id` references `users(id)` and cascades on user deletion.
- `read_at = NULL` means unread. Marking a notification read sets `read_at`; marking it unread clears `read_at`.
- `deleted_at = NULL` means active. Deleting a notification sets `deleted_at`; this is a soft delete.
- A soft-deleted notification cannot be restored by the user.
- After a fixed retention period, a worker permanently deletes rows whose `deleted_at` is older than the retention threshold.
- User-facing lists and unread counts exclude rows with `deleted_at IS NOT NULL`.
- `extra_info` is reserved for future internal use and is never exposed through the API.
- `admin_message` notifications belong to the stage 2 admin design.

#### Required constraints and indexes:

- `users`: unique index on `lower(username)`; unique index on `(lower(email), account_type)`.
- `refresh_tokens`: unique index on `token_hash`; index on `user_id`; index on `expiration_date` for cleanup.
- `verification_codes`: unique index on `(user_id, purpose)`; index on `expiration_date` for cleanup.
- `account_deletions`: unique index on `user_id`; index on `scheduled_deletion_date` for the deletion worker.
- `posts`: index on `user_id`.
- `comments`: index on `post_id` and `user_id`.
- `post_tags`: composite primary key on `(post_id, tag_id)`.
- `notifications`: index on `(user_id, creation_date DESC, id DESC) WHERE deleted_at IS NULL`; index on `(user_id, read_at, creation_date DESC) WHERE deleted_at IS NULL`; index on `(deleted_at) WHERE deleted_at IS NOT NULL` for the purge worker.

#### Notes:

- A scheduled worker processes `account_deletions` rows at or after `scheduled_deletion_date`. It must be idempotent and transactional: if `keep_posts = false`, delete the user’s posts and all comments on them first; then delete the user (which orphans retained posts); then remove the deletion row.
- Notification storage is defined above. Audit storage is not defined yet.
- A notification purge worker permanently deletes soft-deleted notifications after the configured retention period; it must be idempotent and indexed by `deleted_at`.
