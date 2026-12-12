# This file documents the various database schemes used in the project:

### Database scheme:

All timestamps are stored as `timestamptz` in UTC. IDs are UUIDv7. The schema stores regular and admin accounts; the dev account has no `users` row and must not use persisted user-owned resources.

#### Authentication:

**Tables:**

##### 1. users:

| id            | creation_date         | username                                                                                              | email                                                                       | email_verified                   | password_hash                   | account_type                                             | extra_info                      |
| ------------- | --------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------- | ------------------------------- | -------------------------------------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null | string, required, 3-100 chars, letters/digits/`_`/`-`, global unique (case-insensitive), no `@` | string, required, max 254 chars, unique per account_type (case-insensitive) | boolean, not null, default false | string, required, Argon2id hash | enum (regular, admin); dev is config-only and not stored | jsonb, optional, about the user |
| global unique | allow duplicate       | global unique                                                                                         | composite unique with account_type                                          | allow duplicate                  | allow duplicate                 | allow duplicate                                          | allow duplicate                 |

- `username` is always present. If the client omits it at registration, the server generates a random unique username. The email is never used as the username.
- `email` is normalized to lowercase before storage and comparison. Login is blocked until `email_verified = true`.
- Stored account types are `regular` and `admin`; `dev` is config-only.

##### 2. refresh_tokens:

| id            | creation_date         | user_id                                          | expiration_date             | absolute_expiration_date            | token_hash                        | extra_info                        |
| ------------- | --------------------- | ------------------------------------------------ | --------------------------- | ----------------------------------- | --------------------------------- | --------------------------------- |
| uuidv7 PK     | timestamptz, not null | uuidv7, not null, FK users(id) ON DELETE CASCADE | timestamptz, sliding expiry | timestamptz, maximum session expiry | string, not null, globally unique | jsonb, optional, session metadata |
| global unique | allow duplicate       | allow duplicate                                  | allow duplicate             | allow duplicate                     | global unique                     | allow duplicate                   |

- Only the refresh-token hash is stored; the raw token is never stored.
- Refreshing extends `expiration_date` to `min(now + refresh TTL, absolute_expiration_date)` and never past the absolute expiry.
- Refresh tokens are not rotated.
- Logout deletes the row matching the presented token hash. Password reset deletes all rows for the account. A deletion request deletes all rows for the account immediately.
- The dev account is config-only, has no `users` row, and logs in with an access-token-only session; it has no refresh tokens.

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
| uuidv7 PK     | timestamptz, not null | uuidv7, not null, global unique, FK users(id) ON DELETE CASCADE | timestamptz, 7 days after request creation | boolean, not null; true retains posts, false deletes posts and their comments | jsonb, optional, request metadata |
| global unique | allow duplicate       | global unique                                                   | allow duplicate                    | allow duplicate                                                               | allow duplicate                   |

- A row exists only while a deletion request is pending. Its presence is the pending-deletion state. Only regular accounts use this flow; admin deletion is immediate.
- A pending deletion immediately stalls the account: the application deletes all refresh tokens and verification codes, rejects login, and rejects every authenticated endpoint with `ACCOUNT_PENDING_DELETION` except that re-requesting deletion returns `DELETION_ALREADY_REQUESTED`.
- The user cannot revert the request. An admin may delete the row before `scheduled_deletion_date` to restore the account.
- At `scheduled_deletion_date`, the account is permanently deleted and cannot be reverted.
- If `keep_posts = true`, the user’s posts are retained with `user_id = NULL` (orphaned); private orphaned posts are not exposed publicly. If `keep_posts = false`, the user’s posts and all comments on those posts are deleted. The user’s own comments on other users’ posts are always deleted when the account is deleted.

#### Community blog:

The community blog is split into two independent subsystems: **tree hollow** and **floating bottle**. They do not share post or comment tables. The previous shared `posts`, `comments`, and `post_tags` tables are removed. Tags, reports, user blocks, and account bans are shared services.

#### Shared blog services:

##### 1. tags:

| id            | creation_date         | name                                                           | extra_info                      |
| ------------- | --------------------- | -------------------------------------------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null | string, required, max 50 characters, unique (case-insensitive) | jsonb, optional, about this tag |
| global unique | allow duplicate       | global unique                                                  | allow duplicate                 |

- Tags are shared by tree-hollow posts and floating-bottle themes.
- Users may reuse existing tags or create new ones. A post or bottle may carry at most 15 tags (application-enforced).
- Tags are not deleted when their last association is removed. Regular users cannot rename or delete global tags.

##### 2. report_reasons:

| id            | creation_date                  | code                                  | display_name                    | description                     | is_active                          | sort_order                    | extra_info                      |
| ------------- | ------------------------------ | ------------------------------------- | ------------------------------- | ------------------------------- | ---------------------------------- | ----------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | string, required, max 50 chars, unique | string, required, max 100 chars | string, optional, max 500 chars | boolean, not null, default true    | integer, not null, default 0  | jsonb, optional                 |
| global unique | allow duplicate                | global unique                         | allow duplicate                 | allow duplicate                 | allow duplicate                    | allow duplicate               | allow duplicate                 |

- Lookup table seeded with at least: `personal_attack`, `privacy_leak`, `rumor`, `self_harm_incitement`, `advertising`, `harassment`, `malicious_argument`, `other`.
- Inactive reasons cannot be selected for new reports.
- `other` may require free-text details in the application layer.
- Codes are stable; display names may be updated.

##### 3. reports:

| id            | creation_date                  | reporter_id                                          | target_type                                                                                  | target_id       | reason_id                                                       | details                            | status                                         | resolution                                                | handled_by                                          | handled_at             | extra_info                      |
| ------------- | ------------------------------ | ---------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------- | ---------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | uuidv7, nullable, FK users(id) ON DELETE SET NULL | enum (tree_hollow_post, tree_hollow_comment, bottle, bottle_comment), not null | uuidv7, not null | uuidv7, not null, FK report_reasons(id) ON DELETE RESTRICT | string, optional, max 2000 chars | enum (open, dismissed, resolved), not null, default open | enum (dismissed, content_deleted, author_banned), nullable | uuidv7, nullable, FK users(id) ON DELETE SET NULL | timestamptz, nullable | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                                      | allow duplicate                                                                              | allow duplicate | allow duplicate                                                  | allow duplicate                    | allow duplicate                                | allow duplicate                                           | allow duplicate                                     | allow duplicate        | allow duplicate                 |

- `target_type` + `target_id` are polymorphic and intentionally have no FK. The application validates that the target exists and is not owned by the reporter.
- A user may have at most one report per target, enforced by a partial unique index.
- Reported content stays visible until an admin resolves the report.
- `status = open` means unresolved. `dismissed` means no action. `resolved` means content was deleted/hidden or the author was banned.
- `resolution` is null while open. If both content deletion and banning occur, the application records the primary action and may store details in `extra_info`.
- `handled_by` and `handled_at` are set when the report is dismissed or resolved.
- If a target is hard-deleted, the application deletes its reports. Soft-deleted targets keep their reports.
- If the reporter account is deleted, `reporter_id` becomes null and the report remains.

##### 4. user_blocks:

| blocker_id                                          | blocked_id                                          | creation_date                  |
| --------------------------------------------------- | --------------------------------------------------- | ------------------------------ |
| uuidv7, not null, FK users(id) ON DELETE CASCADE    | uuidv7, not null, FK users(id) ON DELETE CASCADE    | timestamptz, not null, default now() |
| composite primary key / unique (blocker_id, blocked_id) | allow duplicate                                  | allow duplicate                |

- A user block is a viewer-side feed filter. It does not restrict the blocked user.
- Tree-hollow lists/search and floating-bottle random pickup exclude content authored by blocked users.
- Blocks do not hide comments and do not block direct access by ID or URL.
- `blocker_id <> blocked_id`; self-blocks are rejected.
- The pair is unique.

##### 5. account_bans:

| id            | creation_date                  | user_id                                          | reason                          | created_by                                          | expires_at          | revoked_at          | revoked_by                                          | extra_info                      |
| ------------- | ------------------------------ | ------------------------------------------------ | ------------------------------- | --------------------------------------------------- | ------------------- | ------------------- | --------------------------------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | uuidv7, not null, FK users(id) ON DELETE CASCADE | string, optional, max 500 chars | uuidv7, nullable, FK users(id) ON DELETE SET NULL | timestamptz, nullable | timestamptz, nullable | uuidv7, nullable, FK users(id) ON DELETE SET NULL | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                                  | allow duplicate                 | allow duplicate                                     | allow duplicate     | allow duplicate     | allow duplicate                                     | allow duplicate                 |

- A ban is active when `revoked_at IS NULL` and (`expires_at IS NULL` or `expires_at > now()`).
- A null `expires_at` means permanent.
- Only admins create or revoke bans.
- At most one active ban per user is enforced by the application.
- A ban blocks creating/editing blog content and requesting account deletion. It allows login, reading, deleting one's own content, and reporting.
- A ban does not automatically hide or delete the banned user's content.
- `created_by` and `revoked_by` are null only for system actions or when the acting admin account is deleted.

#### Tree hollow:

##### 1. tree_hollow_posts:

| id            | creation_date                  | last_modified_date             | user_id                                          | title                           | body                                   | visibility                              | deleted_at          | extra_info                      |
| ------------- | ------------------------------ | ------------------------------ | ------------------------------------------------ | ------------------------------- | -------------------------------------- | --------------------------------------- | ------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | timestamptz, not null, default now() | uuidv7, nullable, FK users(id) ON DELETE SET NULL | string, nullable, max 250 chars | string, required, max 25000 chars      | enum (public, private), not null, default public | timestamptz, nullable | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                | allow duplicate                                  | allow duplicate                 | allow duplicate                        | allow duplicate                         | allow duplicate     | allow duplicate                 |

- The application enforces title 1-250 characters when present and body 10-1000 characters; the larger DB limit leaves room for policy changes.
- A null title is not displayed.
- Private posts are visible only to the author and are excluded from lists, search, and tag filters. Other users cannot comment on them; the author may comment on their own private post.
- `user_id = NULL` marks an orphaned post retained by `keepPosts = true`. Private orphaned posts are never exposed.
- Soft deletion uses `deleted_at`.
- The public API exposes the author's account nickname as a pseudonym, never email, account ID, or account type.

##### 2. tree_hollow_comments:

| id            | creation_date                  | last_modified_date             | user_id                                          | post_id                                          | parent_comment_id                                          | reaction_label                                                                                          | body                                   | deleted_at          | extra_info                      |
| ------------- | ------------------------------ | ------------------------------ | ------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | timestamptz, not null, default now() | uuidv7, nullable, FK users(id) ON DELETE SET NULL | uuidv7, not null, FK tree_hollow_posts(id) ON DELETE CASCADE | uuidv7, nullable, FK tree_hollow_comments(id) ON DELETE CASCADE | enum (shared_experience, understand_you, different_perspective, have_a_question), nullable | string, required, max 25000 chars | timestamptz, nullable | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                | allow duplicate                                  | allow duplicate                                  | allow duplicate                                            | allow duplicate                                                                                         | allow duplicate                        | allow duplicate     | allow duplicate                 |

- The application enforces body 1-1000 characters.
- `parent_comment_id` creates nested replies with no maximum depth. The application rejects cycles and parents from another post.
- `reaction_label` is allowed only on top-level comments (`parent_comment_id IS NULL`). A reply must have a null label.
- One label maximum per top-level comment. The label is optional; the body is always required.
- User-initiated deletion is soft: `deleted_at` is set. A deleted comment with non-deleted descendants is returned as a "comment deleted" placeholder; a deleted leaf is omitted.
- `user_id = NULL` marks a comment authored by a deleted account. The application soft-deletes such comments first and retains the row so reply trees survive.
- Comments are returned chronologically.

##### 3. tree_hollow_post_tags:

| post_id                                          | tag_id                                          |
| ------------------------------------------------ | ----------------------------------------------- |
| uuidv7, not null, FK tree_hollow_posts(id) ON DELETE CASCADE | uuidv7, not null, FK tags(id) ON DELETE CASCADE |
| composite primary key / unique (post_id, tag_id) | allow duplicate                                 |

- At most 15 tags per post, application-enforced.
- An index on `tag_id` supports tag filters.

#### Floating bottle:

##### 1. bottles:

| id            | creation_date                  | last_modified_date             | user_id                                          | body                                   | open_until          | edit_count                    | active_comment_count              | deleted_at          | extra_info                      |
| ------------- | ------------------------------ | ------------------------------ | ------------------------------------------------ | -------------------------------------- | ------------------- | ----------------------------- | --------------------------------- | ------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | timestamptz, not null, default now() | uuidv7, nullable, FK users(id) ON DELETE SET NULL | string, required, max 25000 chars      | timestamptz, not null | integer, not null, default 0 | integer, not null, default 0      | timestamptz, nullable | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                | allow duplicate                                  | allow duplicate                        | allow duplicate     | allow duplicate               | allow duplicate                   | allow duplicate     | allow duplicate                 |

- Bottles have no title, no visibility, and no category. They are always anonymous to other users.
- The application enforces body 10-1000 characters.
- `open_until` is chosen by the creator from 1 day, 1 week, 1 month, or 3 months; default 1 week.
- The 3-per-day creation quota is computed from `bottles.creation_date` for the user, including soft-deleted bottles.
- `edit_count` is incremented on each successful edit, including changes to body, tags, or `open_until`. The application rejects a fourth edit (`0 <= edit_count <= 3`).
- `active_comment_count` is a denormalized count of non-deleted comments. It is maintained transactionally and used for the 150-comment cap and full-bottle pickup weighting.
- A bottle is full when `active_comment_count >= 150`.
- `user_id = NULL` marks an orphaned bottle retained by `keepPosts = true`; it remains anonymous.
- Soft deletion uses `deleted_at`.

##### 2. bottle_comments:

| id            | creation_date                  | last_modified_date             | user_id                                          | bottle_id                                          | body                                   | deleted_at          | extra_info                      |
| ------------- | ------------------------------ | ------------------------------ | ------------------------------------------------ | -------------------------------------------------- | -------------------------------------- | ------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | timestamptz, not null, default now() | uuidv7, nullable, FK users(id) ON DELETE SET NULL | uuidv7, not null, FK bottles(id) ON DELETE CASCADE | string, required, max 25000 chars      | timestamptz, nullable | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                | allow duplicate                                  | allow duplicate                                    | allow duplicate                        | allow duplicate     | allow duplicate                 |

- The application enforces body 1-1000 characters.
- Bottle comments are flat. There is no parent comment and no reaction label.
- Each user may have at most one comment per bottle, ever. The partial unique index on `(bottle_id, user_id)` where `user_id IS NOT NULL` enforces this. A soft-deleted comment still blocks the same user from commenting again.
- Soft-deleting a comment decrements `bottles.active_comment_count` and frees a comment slot for other users, but does not allow the original author to comment again.
- `user_id = NULL` marks a comment authored by a deleted account. The application soft-deletes such comments first and retains the row; the author is never exposed.
- Comments are returned chronologically.

##### 3. bottle_tags:

| bottle_id                                          | tag_id                                          |
| -------------------------------------------------- | ----------------------------------------------- |
| uuidv7, not null, FK bottles(id) ON DELETE CASCADE | uuidv7, not null, FK tags(id) ON DELETE CASCADE |
| composite primary key / unique (bottle_id, tag_id) | allow duplicate                                 |

- At most 15 tags/themes per bottle, application-enforced.
- Themes are ordinary shared tags. v1 random pickup does not filter by theme.

##### 4. bottle_pickups:

| id            | creation_date                  | user_id                                          | bottle_id                                          | counted_toward_limit                | extra_info                      |
| ------------- | ------------------------------ | ------------------------------------------------ | -------------------------------------------------- | ----------------------------------- | ------------------------------- |
| uuidv7 PK     | timestamptz, not null, default now() | uuidv7, not null, FK users(id) ON DELETE CASCADE | uuidv7, not null, FK bottles(id) ON DELETE CASCADE | boolean, not null, default true     | jsonb, optional                 |
| global unique | allow duplicate                | allow duplicate                                  | allow duplicate                                    | allow duplicate                     | allow duplicate                 |

- One row is written for every successful random pickup.
- `counted_toward_limit = false` is used when the picked bottle is full; such a pickup does not consume the daily quota.
- The daily quota counts rows for the user with `counted_toward_limit = true` whose `creation_date` falls within the current day in the configured daily-quota timezone (default `Asia/Shanghai`).
- The table does not forbid picking the same bottle again. The pickup filter uses `bottle_comments` to determine already-commented bottles.
- Rows cascade when the user or bottle is deleted.

#### Notification:

**Tables:**

##### 1. notifications:

| id            | creation_date                        | user_id                                          | type                                          | title                           | body                             | priority                                 | read_at                          | deleted_at                              | extra_info                     |
| ------------- | ------------------------------------ | ------------------------------------------------ | --------------------------------------------- | ------------------------------- | -------------------------------- | ---------------------------------------- | -------------------------------- | --------------------------------------- | ------------------------------ |
| uuidv7 PK     | timestamptz, not null, default now() | uuidv7, not null, FK users(id) ON DELETE CASCADE | enum (error, warning, message, admin_message) | string, optional, max 200 chars | string, required, max 5000 chars | enum (high, medium, low), default medium | timestamptz, nullable, read time | timestamptz, nullable, soft-delete time | jsonb, optional, internal only |
| global unique | allow duplicate                      | allow duplicate                                  | allow duplicate                               | allow duplicate                 | allow duplicate                  | allow duplicate                          | allow duplicate                  | allow duplicate                         | allow duplicate                |

- `user_id` references `users(id)` and cascades on user deletion.
- `read_at = NULL` means unread. Marking a notification read sets `read_at`; marking it unread clears `read_at`.
- `deleted_at = NULL` means active. Deleting a notification sets `deleted_at`; this is a soft delete.
- A soft-deleted notification cannot be restored by the user.
- After a fixed retention period, a worker permanently deletes rows whose `deleted_at` is older than the retention threshold.
- User-facing lists and unread counts exclude rows with `deleted_at IS NOT NULL`.
- `extra_info` is reserved for future internal use and is never exposed through the API.
- `admin_message` notifications are created by admins.

#### Required constraints and indexes:

- `users`: unique index on `lower(username)`; unique index on `(lower(email), account_type)`.
- `refresh_tokens`: unique index on `token_hash`; index on `user_id`; index on `expiration_date` for cleanup.
- `verification_codes`: unique index on `(user_id, purpose)`; index on `expiration_date` for cleanup.
- `account_deletions`: unique index on `user_id`; index on `scheduled_deletion_date` for the deletion worker.
- `tags`: unique index on `lower(name)`.
- `report_reasons`: unique index on `code`; index on `(is_active, sort_order)`.
- `reports`: partial unique index on `(reporter_id, target_type, target_id) WHERE reporter_id IS NOT NULL`; index on `(status, creation_date DESC, id DESC)`; index on `(target_type, target_id)`; index on `reporter_id`.
- `user_blocks`: composite primary key on `(blocker_id, blocked_id)`; `CHECK (blocker_id <> blocked_id)`; index on `blocked_id`.
- `account_bans`: `CHECK (expires_at IS NULL OR expires_at > creation_date)`; index on `(user_id) WHERE revoked_at IS NULL`; index on `(expires_at) WHERE revoked_at IS NULL`.
- `tree_hollow_posts`: index on `(creation_date DESC, id DESC) WHERE deleted_at IS NULL AND visibility = 'public'`; index on `(user_id, creation_date DESC, id DESC) WHERE deleted_at IS NULL`; GIN trigram index for title/body keyword search (requires the `pg_trgm` extension).
- `tree_hollow_comments`: `CHECK (parent_comment_id IS NULL OR reaction_label IS NULL)`; index on `(post_id, creation_date, id)`; index on `parent_comment_id`; index on `user_id`.
- `tree_hollow_post_tags`: composite primary key on `(post_id, tag_id)`; index on `tag_id`.
- `bottles`: `CHECK (edit_count BETWEEN 0 AND 3)`; `CHECK (active_comment_count >= 0)`; `CHECK (open_until > creation_date)`; index on `(user_id, creation_date DESC) WHERE deleted_at IS NULL`; index on `(open_until) WHERE deleted_at IS NULL`; index on `active_comment_count`.
- `bottle_comments`: partial unique index on `(bottle_id, user_id) WHERE user_id IS NOT NULL`; index on `(bottle_id, creation_date, id) WHERE deleted_at IS NULL`; index on `user_id`.
- `bottle_tags`: composite primary key on `(bottle_id, tag_id)`; index on `tag_id`.
- `bottle_pickups`: index on `(user_id, creation_date DESC)`; index on `bottle_id`.
- `notifications`: index on `(user_id, creation_date DESC, id DESC) WHERE deleted_at IS NULL`; index on `(user_id, read_at, creation_date DESC) WHERE deleted_at IS NULL`; index on `(deleted_at) WHERE deleted_at IS NOT NULL` for the purge worker.

#### Notes:

- The account-deletion worker processes `account_deletions` rows at or after `scheduled_deletion_date`. It must be idempotent and transactional.
- For `keep_posts = false`, the worker deletes the user's tree-hollow posts and bottles first; their comments cascade.
- For `keep_posts = true`, the user's tree-hollow posts and bottles are retained; deleting the user sets `user_id = NULL` on those rows.
- Regardless of `keep_posts`, the worker soft-deletes all tree-hollow comments and bottle comments authored by the account (sets `deleted_at`) before deleting the user row. This removes them from user-facing endpoints while preserving reply trees and report evidence. The subsequent user deletion sets their `user_id = NULL`.
- When the worker soft-deletes a bottle comment, it decrements the parent bottle's `active_comment_count`.
- A null `user_id` on a comment is treated as a deleted author by the application. A null `user_id` on a tree-hollow post or bottle is a retained orphaned post.
- Reports authored by the deleted user remain with `reporter_id = NULL`. Reports handled by the deleted user remain with `handled_by = NULL`. Reports targeting content that is hard-deleted are removed by the application; reports targeting soft-deleted content remain.
- User blocks and bans referencing the deleted user cascade. Bans created or revoked by the user keep the row with null actor IDs.
- Private orphaned tree-hollow posts remain stored but are never exposed through a user-facing endpoint.
- The old shared `posts`, `comments`, and `post_tags` tables are removed; new code must use the split tree-hollow and floating-bottle tables.
- The dev account has no `users` row and cannot be referenced by these foreign keys or own blog resources.
- All community-blog field minimums and maximums described in `Function.community_blog.md` are enforced by the application layer. Database columns intentionally allow larger values except where a check is explicitly noted.
- The tree-hollow keyword search requires the `pg_trgm` extension for case-insensitive substring matching over title and body.
- Notification storage is defined above. Audit storage is not defined yet.
- A notification purge worker permanently deletes soft-deleted notifications after the configured retention period; it must be idempotent and indexed by `deleted_at`.
