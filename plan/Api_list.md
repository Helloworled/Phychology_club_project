# API list

This file documents the REST API used in the project.

## Conventions

- Base URL: `https://api.<APP_DOMAIN>/v1`
- The API version path (`/v1`) is independent of the project version (`vX.X.X`).
- The service also exposes `GET /health` at the server root, outside `/v1`. It requires no authentication and returns `{ "status": "ok" }`.
- The API URL and the app URL are different. Configure CORS with credentials enabled and an explicit allowed origin for the app.
- For cookie authentication, the app and API must be same-site; subdomains are acceptable. If they are on different registrable domains, use a same-origin reverse proxy or `SameSite=None` with CSRF tokens.
- Request and response bodies use JSON (`Content-Type: application/json`).
- IDs are UUIDv7 strings. Timestamps are RFC 3339 UTC strings.
- Paths use lowercase nouns and kebab-case. HTTP methods express the action.
- Authentication uses cookies; see [Cookie authentication](#cookie-authentication).
- Endpoints are either `Auth: none` (public) or `Auth: required`. There is no optional-auth mode. Public endpoints ignore authentication cookies and behave identically for anonymous and logged-in users. Owner-only views are under `/users/me`.
- Every `Auth: required` endpoint rejects an account with a pending deletion request with `403 ACCOUNT_PENDING_DELETION`, even if a short-lived access token is still valid. The sole exception is `POST /users/me/deletion-request`, which returns `409 DELETION_ALREADY_REQUESTED` when a request already exists.
- Pagination uses `?cursor=<opaque>&limit=<n>` and returns `{ "items": [...], "nextCursor": "..." }`. Default limit is 20, maximum is 100.

### Cookie authentication

The API does not use an `Authorization` header. Normal account sessions transport both tokens as cookies; the dev account uses only `access_token` and has no refresh token.

| Cookie            | Flags                              | Path         | Lifetime                                                                       | Purpose                                      |
| ----------------- | ---------------------------------- | ------------ | ------------------------------------------------------------------------------ | -------------------------------------------- |
| `access_token`  | `HttpOnly; SameSite=Lax`; `Secure` when enabled | `/v1`      | Session cookie; the JWT `exp` is short-lived                                 | JWT that authenticates API requests          |
| `refresh_token` | `HttpOnly; SameSite=Lax`; `Secure` when enabled | `/v1/auth` | Persistent; sliding expiry, extended on each refresh up to an absolute maximum | Opaque token used only by refresh and logout |

- The frontend sends requests with credentials, for example `fetch(url, { credentials: "include" })`.
- CORS must allow credentials from the exact app origin. Wildcard origins are not allowed with credentials.
- `POST /auth/login`, `POST /auth/login/select`, and `POST /auth/refresh` set the cookies with `Set-Cookie`; `POST /auth/logout` clears them.
- The access token is never returned in a response body. The refresh token is never exposed to JavaScript. Only a hash of the refresh token is stored in the database.
- A dev-account login is access-token-only: it sets `access_token` and clears `refresh_token`; no refresh-token row is stored. `POST /auth/refresh` therefore cannot refresh a dev session.
- Refresh tokens are **not rotated**. Each successful refresh keeps the same token value and extends its sliding expiration to `min(now + refresh TTL, absolute session expiry)`. The server updates the database row and re-sets the `refresh_token` cookie with the new `Max-Age`.
- Because the refresh token is not rotated, concurrent refresh requests do not invalidate each other; coalescing them is still recommended to avoid redundant work.
- The access token is a short-lived JWT signed by the server with a configurable key. It contains `sub`, `accountType`, `iat`, and `exp`. Its TTL is server-configured and should be 5-15 minutes. The refresh token is an opaque random value with a sliding TTL and an absolute maximum session age.
- When an endpoint requires authentication and the access token is missing or expired, the API returns `401 UNAUTHORIZED`. The client calls `POST /auth/refresh` once and retries the original request. If refresh fails, protected pages redirect to login; public pages continue as anonymous.
- On app start, call `POST /auth/refresh` once. A `204` restores the access cookie; then call `GET /users/me` to load the current user. A `401` means the visitor is anonymous.
- Public endpoints never authenticate the request; do not rely on a cookie being honored by a public endpoint.
- Because the app uses cookies for sessions, all public state-changing requests require CSRF protection: `SameSite=Lax` plus an `Origin` check against an explicit allowlist on `POST`, `PATCH`, and `DELETE`, including login and logout. Internal endpoints under `/internal` are exempt because they are service-to-service only. Requests with a missing, `null`, or foreign `Origin` are rejected with `403 CSRF_REJECTED`. A CSRF token is optional but recommended.
- Most per-endpoint error lists below omit `403 CSRF_REJECTED` for brevity; every public `POST`, `PATCH`, and `DELETE` can return it. Internal endpoints are exempt.
- Auth responses and responses containing user data must send `Cache-Control: no-store`.
- Rate limits are server-configured per endpoint and client IP. Rate limiting is applied to the auth, community-blog, notification, internal, and admin routes; the user profile and deletion-request routes are not rate-limited. `429 RATE_LIMITED` responses include `Retry-After`. Community-blog daily quota responses also use `429` and include `Retry-After`.
- Logout deletes the current refresh token. Password reset deletes all refresh tokens for the account. A deletion request deletes all refresh tokens and verification codes immediately. Access tokens are not individually revoked; keep their TTL very short, and reject accounts pending deletion through the account-status check on required-auth endpoints.

### Error format

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message.",
    "details": [
      { "field": "email", "issue": "Invalid email address." }
    ]
  }
}
```

`details` is optional and may be an array of field errors or an object with error-specific data. `code` is stable and should be used by the frontend.

### Shared objects

**User**

```json
{
  "id": "0192f...",
  "username": "example",
  "email": "user@example.com",
  "emailVerified": true,
  "accountType": "regular",
  "createdAt": "2026-12-06T00:00:00Z"
}
```

`accountType` is `regular`, `admin`, or `dev`. The dev account is config-only and can log in by email when enabled; its sessions are access-token-only. `email` is returned only to the account owner and admins. `emailVerified` is `false` in the registration response and `true` after verification/login.

**DeletionRequest**

```json
{
  "requestedAt": "2026-12-06T00:00:00Z",
  "scheduledDeletionAt": "2026-12-13T00:00:00Z",
  "keepPosts": true
}
```

**Notification**

```json
{
  "id": "0192f...",
  "type": "message",
  "title": "Notification title",
  "body": "Notification body",
  "priority": "medium",
  "isRead": false,
  "createdAt": "2026-12-06T00:00:00Z"
}
```

- `type` is `error`, `warning`, `message`, or `admin_message`.
- `priority` is `high`, `medium`, or `low`.
- `isRead` is derived from `read_at`.
- `readAt`, `deletedAt`, and `extra_info` are not exposed.
- `title` is optional, maximum 200 characters; `body` is required, maximum 5000 characters.

**Tag**

```json
{
  "id": "0192f...",
  "name": "anxiety"
}
```

**TreeHollowPost**

```json
{
  "id": "0192f...",
  "title": "A title",
  "body": "Markdown source text",
  "visibility": "public",
  "tags": [
    { "id": "0192f...", "name": "anxiety" }
  ],
  "authorNickname": "example",
  "createdAt": "2026-12-06T00:00:00Z",
  "updatedAt": "2026-12-06T00:00:00Z"
}
```

- `title` may be null; a null title is not displayed.
- `visibility` is `public` or `private`. Private posts are returned only from `/users/me` endpoints.
- `authorNickname` is the author's account nickname (the account `username`). It is null when the author account was deleted. Public tree-hollow responses never expose email, user ID, or account type.

**TreeHollowComment**

```json
{
  "id": "0192f...",
  "postId": "0192f...",
  "parentCommentId": null,
  "reactionLabel": "understand_you",
  "body": "Markdown source text",
  "authorNickname": "example",
  "isDeleted": false,
  "createdAt": "2026-12-06T00:00:00Z",
  "updatedAt": "2026-12-06T00:00:00Z",
  "replies": []
}
```

- `reactionLabel` is `shared_experience`, `understand_you`, `different_perspective`, `have_a_question`, or null. It is allowed only on top-level comments.
- Replies are nested in `replies`, recursively, with no maximum depth.
- A deleted comment with non-deleted descendants has `isDeleted: true`, `body: null`, `authorNickname: null`, `reactionLabel: null`, and its `replies`. A deleted leaf is omitted from responses.

**Bottle**

```json
{
  "id": "0192f...",
  "body": "Markdown source text",
  "tags": [
    { "id": "0192f...", "name": "stress" }
  ],
  "openUntil": "2026-12-13T00:00:00Z",
  "isClosed": false,
  "isFull": false,
  "commentCount": 3,
  "isOwn": false,
  "hasCommented": false,
  "editsRemaining": null,
  "createdAt": "2026-12-06T00:00:00Z",
  "updatedAt": "2026-12-06T00:00:00Z"
}
```

- No author identity is ever exposed.
- `isClosed` is derived from `openUntil`. `isFull` is true when `commentCount >= 150`.
- `commentCount` is the number of active (non-deleted) comments.
- `hasCommented` is true when the caller has ever commented on the bottle, including a soft-deleted comment.
- `editsRemaining` is exposed only to the author; it is `3 - edit_count`.

**BottleComment**

```json
{
  "id": "0192f...",
  "bottleId": "0192f...",
  "body": "text",
  "isOwn": false,
  "createdAt": "2026-12-06T00:00:00Z",
  "updatedAt": "2026-12-06T00:00:00Z"
}
```

- No author identity is exposed. `isOwn` marks the caller's own comment.

**ReportReason**

```json
{
  "code": "personal_attack",
  "displayName": "Personal attack",
  "description": "Insults, harassment, or targeted abuse."
}
```

**Report**

```json
{
  "id": "0192f...",
  "targetType": "tree_hollow_post",
  "targetId": "0192f...",
  "reason": { "code": "personal_attack", "displayName": "Personal attack" },
  "details": "Optional free text.",
  "status": "open",
  "createdAt": "2026-12-06T00:00:00Z"
}
```

- `targetType` is `tree_hollow_post`, `tree_hollow_comment`, `bottle`, or `bottle_comment`.
- `status` is `open`, `dismissed`, or `resolved`.
- Reporter identity is never exposed.

**AdminReport**

```json
{
  "id": "0192f...",
  "targetType": "bottle",
  "targetId": "0192f...",
  "target": { "id": "0192f...", "body": "..." },
  "targetAuthorId": "0192f...",
  "reason": { "code": "advertising", "displayName": "Advertising" },
  "details": "Optional free text.",
  "status": "open",
  "resolution": null,
  "handledAt": null,
  "createdAt": "2026-12-06T00:00:00Z"
}
```

- `target` is the corresponding content object, or null if the target is no longer available. `targetAuthorId` is admin-only and is null for orphaned content.
- `resolution` is `dismissed`, `content_deleted`, `author_banned`, or null while open.
- Reporter identity is never exposed.

**UserBlock**

```json
{
  "username": "example",
  "blockedAt": "2026-12-06T00:00:00Z"
}
```

**AccountBan**

```json
{
  "id": "0192f...",
  "userId": "0192f...",
  "reason": "Repeated harassment.",
  "expiresAt": null,
  "revokedAt": null,
  "createdAt": "2026-12-06T00:00:00Z"
}
```

- `expiresAt` is null for a permanent ban. `revokedAt` is null while the ban is not revoked.

## Authentication

### POST /auth/register

- **Auth:** none
- **Body:**

```json
{
  "email": "user@example.com",
  "password": "password",
  "username": "custom_user"
}
```

- `email` is required, normalized to lowercase, and must be unique among `regular` accounts (case-insensitive).
- `username` is optional, globally unique (case-insensitive), 3-100 characters, may contain only letters, digits, `_`, and `-`, and must not contain `@`. If omitted, the server generates a random URL-safe username and guarantees uniqueness. The email is never used as the username.
- `password` must be 12-128 characters (server-configured policy) and is stored as an Argon2id hash.
- The server always assigns `accountType = "regular"`.
- Registration sends an email verification code. The account cannot log in until the email is verified with `POST /auth/email-verification/confirm`.
- Registration does not create a session; the client calls `POST /auth/login` after successful verification.
- **Success:** `201 Created` with `{ "user": User }`
- **Errors:** `409 USERNAME_TAKEN`, `409 EMAIL_TAKEN`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### POST /auth/email-verification/request

- **Auth:** none
- **Body:**

```json
{
  "email": "user@example.com"
}
```

- Sends a verification code when an active, unverified account exists. If the account is missing, already verified, or pending deletion, no code is sent, but the response is the same.
- Always returns the same response to avoid revealing account state.
- Replaces any existing email-verification code for the account. Per-account and per-IP resend cooldowns and rate limits apply.
- **Success:** `202 Accepted`
- **Errors:** `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### POST /auth/email-verification/confirm

- **Auth:** none
- **Body:**

```json
{
  "email": "user@example.com",
  "code": "123456"
}
```

- Marks the account’s email as verified and deletes the code after success.
- The code is deleted after the maximum number of failed attempts or on expiry.
- **Success:** `204 No Content`
- **Errors:** `400 INVALID_OR_EXPIRED_CODE`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### POST /auth/login

- **Auth:** none
- **Body:**

```json
{
  "account": "user@example.com or username",
  "password": "password"
}
```

- If `account` contains `@`, it is treated as an email; otherwise it is treated as a username. Usernames cannot contain `@`, so this is unambiguous.
- Email is unique per stored account type, so at most one regular and one admin account can match; the enabled dev account can also match. If exactly one account matches the credentials, the server sets the authentication cookies and returns the user.
- An account with a pending deletion request cannot log in: `403 ACCOUNT_PENDING_DELETION`.
- An account with an unverified email cannot log in: `403 EMAIL_NOT_VERIFIED`.
- If multiple account types match the credentials, the response is `409 ACCOUNT_SELECTION_REQUIRED` with a short-lived `selectionToken` and the available account types.
- Dev login is supported by email when the dev account is enabled. The dev account is matched by its configured email and password (or password hash); login by its configured username is not supported.
- When enabled and its credentials match, the dev account is included as a login candidate and participates in account-type selection.
- **Success:** `200 OK` with `{ "user": User }`. The server sets the authentication cookies. A dev-account login sets only `access_token` and clears `refresh_token`.
- **Errors:** `401 INVALID_CREDENTIALS`, `403 ACCOUNT_PENDING_DELETION`, `403 EMAIL_NOT_VERIFIED`, `409 ACCOUNT_SELECTION_REQUIRED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

Selection response:

```json
{
  "error": {
    "code": "ACCOUNT_SELECTION_REQUIRED",
    "message": "Multiple accounts match these credentials.",
    "details": {
      "selectionToken": "opaque-token",
      "accounts": [
        { "accountType": "regular" },
        { "accountType": "admin" }
      ]
    }
  }
}
```

### POST /auth/login/select

- **Auth:** none
- **Body:**

```json
{
  "selectionToken": "opaque-token",
  "accountType": "regular"
}
```

- Completes login after `ACCOUNT_SELECTION_REQUIRED`.
- `accountType` must be one of the account types returned by the login response. Supported account types are `regular`, `admin`, and `dev` (when the dev account is enabled and was offered).
- **Success:** `200 OK` with `{ "user": User }`. The server sets the authentication cookies. Selecting the dev account sets only `access_token` and clears `refresh_token`.
- **Errors:** `401 INVALID_SELECTION_TOKEN`, `403 FORBIDDEN`, `403 ACCOUNT_PENDING_DELETION`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### POST /auth/refresh

- **Auth:** `refresh_token` cookie
- **Body:** none
- **Purpose:** Issues a new access token and extends the refresh token’s sliding expiry, up to the absolute session expiry. The refresh token value is not rotated.
- The server verifies the refresh-token hash, rejects tokens at or past their absolute expiry, updates the expiration to `min(now + refresh TTL, absolute expiration)`, sets a new `access_token` cookie, and re-sets the `refresh_token` cookie with the extended `Max-Age`.
- Refresh tokens are deleted immediately when the account requests deletion, so a pending or deleted account cannot refresh.
- On `401 INVALID_REFRESH_TOKEN`, the server clears the stale cookies and the client treats the visitor as anonymous or redirects to login.
- **Success:** `204 No Content` with the new cookies.
- **Errors:** `401 INVALID_REFRESH_TOKEN`, `403 CSRF_REJECTED`, `429 RATE_LIMITED`

### POST /auth/logout

- **Auth:** `refresh_token` cookie
- **Body:** none
- **Purpose:** Deletes the current refresh-token row and clears the `access_token` and `refresh_token` cookies. Returns `204` even when no valid refresh token is present, so the endpoint is idempotent.
- **Success:** `204 No Content`
- **Errors:** `403 CSRF_REJECTED`, `429 RATE_LIMITED`

### POST /auth/password-reset/request

- **Auth:** none
- **Body:**

```json
{
  "email": "user@example.com"
}
```

- `email` identifies a regular account. Admin accounts cannot use the password-reset API.
- There is no account-type selection or selection-token flow for password reset.
- Sends a verification code to the email when an active, verified regular account exists. If the account is pending deletion or unverified, no code is sent, but the response is the same.
- Always returns the same response to avoid revealing whether an email exists.
- Only one password-reset code can exist per user; a new request replaces the previous code. Codes are stored only as a hash, expire after a short server-configured TTL, allow a limited number of attempts, and are deleted after use or expiry.
- Per-account resend cooldowns and per-IP rate limits apply.
- **Success:** `202 Accepted`
- **Errors:** `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### POST /auth/password-reset/confirm

- **Auth:** none
- **Body:**

```json
{
  "email": "user@example.com",
  "code": "123456",
  "newPassword": "new-password"
}
```

- Only regular accounts can use this endpoint; admin password reset is not supported.
- `email` identifies the account, `code` is the verification code, and `newPassword` is the new password. `newPassword` follows the same 12-128 character policy as registration.
- The code is deleted immediately after successful use or after the maximum number of failed attempts.
- All existing refresh tokens for the account are deleted, and the current `access_token` and `refresh_token` cookies are cleared after a successful reset. Outstanding access tokens remain valid until their short `exp`; this is accepted.
- A pending-deletion or unverified account has no reset code, so confirmation fails with `INVALID_OR_EXPIRED_CODE`.
- **Success:** `204 No Content`
- **Errors:** `400 INVALID_OR_EXPIRED_CODE`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

## User control

### GET /users/me

- **Auth:** required
- **Body:** none
- **Purpose:** Returns the current user. For the dev account, returns a synthetic user object derived from server configuration.
- **Success:** `200 OK` with `User`
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_PENDING_DELETION`

### POST /users/me/deletion-request

- **Auth:** required
- **Body:**

```json
{
  "keepPosts": true
}
```

- This endpoint is for regular accounts only. An admin must be deleted by another admin and cannot use this self-service flow.
- A banned account cannot request account deletion and receives `403 ACCOUNT_BANNED`.
- `keepPosts = true` retains the user’s tree-hollow posts and bottles with no author; other users’ comments on those posts and bottles remain, while the user’s own comments are deleted. Private orphaned tree-hollow posts remain stored but are not exposed by any endpoint.
- `keepPosts = false` deletes the user’s tree-hollow posts and bottles and all comments on them.
- The user’s own comments on other users’ posts and bottles are always deleted, regardless of `keepPosts`.
- The request immediately stalls the account: all refresh tokens and verification codes are deleted, and login plus every other authenticated endpoint returns `403 ACCOUNT_PENDING_DELETION`. Re-requesting deletion returns `409 DELETION_ALREADY_REQUESTED`. The user cannot use or modify the account while deletion is pending.
- The account is permanently deleted 7 days after the deletion request. The user cannot revert the request.
- An admin may revert a pending request before the scheduled deletion time.
- **Success:** `201 Created` with `DeletionRequest`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `409 DELETION_ALREADY_REQUESTED`, `422 VALIDATION_ERROR`

## Community blog

The community blog contains two independent subsystems: **tree hollow** and **floating bottle**. They share tags, reports, user blocks, and account bans.

- Tree-hollow posts and comments are public reads. Creating, editing, deleting, reporting, and blocking require login.
- Every floating-bottle endpoint requires login.
- All post, bottle, and comment bodies are Markdown source text. Binary uploads, images, audio, video, and embedded media are not supported.
- Creating or editing posts, bottles, and comments is rejected for a banned account with `403 ACCOUNT_BANNED`. Deleting one's own content, reporting, blocking, and bottle pickup remain allowed.
- The dev account cannot create or own blog content, comments, reports, blocks, or bottle pickups and receives `403 FORBIDDEN`. It may use admin maintenance endpoints; admin actions performed by the dev account store no acting user.
- Owner-only views are under `/users/me`.
- Public tree-hollow endpoints ignore authentication cookies. Use the personalized feed for block filtering.
- Rate limits apply to creation, editing, reporting, blocking, pickup, and admin actions. Daily quotas return `429` with `Retry-After`.
- Responses containing private, owner, report, block, or admin data must send `Cache-Control: no-store`.

### Tags

#### GET /tags

- **Auth:** none
- **Query:** `q`, `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists shared tags alphabetically. `q` is a case-insensitive substring match on the tag name.
- **Success:** `200 OK` with `{ "items": [Tag], "nextCursor": "..." }`
- **Errors:** `422 VALIDATION_ERROR`

### Tree hollow

#### GET /tree-hollow/posts

- **Auth:** none
- **Query:** `q`, `tag` (repeatable), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists public tree-hollow posts newest first. `q` searches title and body case-insensitively. Multiple `tag` parameters use AND semantics. Private and soft-deleted posts are excluded.
- This public endpoint ignores authentication cookies and therefore does not apply the caller's user blocks. Use `GET /users/me/tree-hollow/feed` for block filtering.
- **Success:** `200 OK` with `{ "items": [TreeHollowPost], "nextCursor": "..." }`
- **Errors:** `422 VALIDATION_ERROR`

#### GET /tree-hollow/posts/{postId}

- **Auth:** none
- **Body:** none
- **Purpose:** Returns one public, active tree-hollow post.
- A private or soft-deleted post returns `404 TREE_HOLLOW_POST_NOT_FOUND`.
- **Success:** `200 OK` with `TreeHollowPost`
- **Errors:** `404 TREE_HOLLOW_POST_NOT_FOUND`

#### GET /tree-hollow/posts/{postId}/comments

- **Auth:** none
- **Query:** `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists top-level comments with all nested replies, oldest first. A top-level deleted comment with non-deleted descendants is returned as an `isDeleted` placeholder; a deleted leaf is omitted.
- A private or soft-deleted post returns `404 TREE_HOLLOW_POST_NOT_FOUND`.
- **Success:** `200 OK` with `{ "items": [TreeHollowComment], "nextCursor": "..." }`
- **Errors:** `404 TREE_HOLLOW_POST_NOT_FOUND`, `422 VALIDATION_ERROR`

#### POST /tree-hollow/posts

- **Auth:** required
- **Body:**

```json
{
  "title": "Optional title",
  "body": "Markdown source text",
  "visibility": "public",
  "tags": ["anxiety", "stress"]
}
```

- `title` is optional and, when present, must be 1-250 characters. A null or omitted title is not displayed.
- `body` is required and must be 10-1000 characters.
- `visibility` is `public` or `private` and defaults to `public`.
- `tags` is optional, contains 0-15 tag names, and may reuse existing tags or create new ones. Tag names are trimmed, case-insensitive, 1-50 characters, and duplicate names are rejected.
- A banned account returns `403 ACCOUNT_BANNED`. The dev account returns `403 FORBIDDEN`.
- **Success:** `201 Created` with `TreeHollowPost`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

#### PATCH /tree-hollow/posts/{postId}

- **Auth:** required, owner of the post
- **Body:** any subset of `title`, `body`, `visibility`, `tags`
- At least one editable field must be present. When `tags` is present, it replaces the post's tag set.
- **Purpose:** Edits an active post with no time limit.
- Changing `visibility` to `private` hides the post and its comments from other users. Existing comments remain stored and become author-only.
- A non-owner, missing, or soft-deleted post returns `404 TREE_HOLLOW_POST_NOT_FOUND`.
- A banned account returns `403 ACCOUNT_BANNED`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `404 TREE_HOLLOW_POST_NOT_FOUND`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

#### DELETE /tree-hollow/posts/{postId}

- **Auth:** required, owner of the post
- **Body:** none
- **Purpose:** Soft-deletes the post and hides it and its comments. Idempotent for the owner.
- Deleting a post by a banned account is allowed.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `404 TREE_HOLLOW_POST_NOT_FOUND`

#### POST /tree-hollow/posts/{postId}/comments

- **Auth:** required
- **Body:**

```json
{
  "body": "Markdown source text",
  "parentCommentId": null,
  "reactionLabel": "understand_you"
}
```

- `body` is required and must be 1-1000 characters.
- `parentCommentId` is optional. It must belong to the same post and must not be soft-deleted. A missing, deleted, or other-post parent returns `404 TREE_HOLLOW_COMMENT_NOT_FOUND`.
- `reactionLabel` is optional and allowed only when `parentCommentId` is absent. It is one of `shared_experience`, `understand_you`, `different_perspective`, or `have_a_question`. A label on a reply returns `422 VALIDATION_ERROR`.
- A public post can be commented on by any authenticated, non-banned user. A private post can be commented on only by its author.
- A banned account returns `403 ACCOUNT_BANNED`. The dev account returns `403 FORBIDDEN`.
- **Success:** `201 Created` with `TreeHollowComment`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `404 TREE_HOLLOW_POST_NOT_FOUND`, `404 TREE_HOLLOW_COMMENT_NOT_FOUND`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

#### PATCH /tree-hollow/comments/{commentId}

- **Auth:** required, owner of the comment
- **Body:** any subset of `body`, `reactionLabel`
- At least one editable field must be present.
- **Purpose:** Edits an active comment with no time limit.
- `reactionLabel` is allowed only on top-level comments. A reply must keep a null label.
- A non-owner, missing, or soft-deleted comment returns `404 TREE_HOLLOW_COMMENT_NOT_FOUND`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `404 TREE_HOLLOW_COMMENT_NOT_FOUND`, `422 VALIDATION_ERROR`

#### DELETE /tree-hollow/comments/{commentId}

- **Auth:** required, owner of the comment
- **Body:** none
- **Purpose:** Soft-deletes the comment. If it has non-deleted descendants, it becomes a "comment deleted" placeholder; otherwise it is omitted. Idempotent for the owner.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `404 TREE_HOLLOW_COMMENT_NOT_FOUND`

### Personalized tree-hollow views

#### GET /users/me/tree-hollow/feed

- **Auth:** required
- **Query:** `q`, `tag` (repeatable), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Same as `GET /tree-hollow/posts`, but excludes posts authored by users the caller has blocked.
- **Success:** `200 OK` with `{ "items": [TreeHollowPost], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

#### GET /users/me/tree-hollow/posts

- **Auth:** required
- **Query:** `visibility` (`public` or `private`), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists the caller's active tree-hollow posts, including private posts, newest first.
- **Success:** `200 OK` with `{ "items": [TreeHollowPost], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

#### GET /users/me/tree-hollow/posts/{postId}

- **Auth:** required, owner of the post
- **Body:** none
- **Purpose:** Returns the caller's active post, including a private post.
- A non-owner, missing, or soft-deleted post returns `404 TREE_HOLLOW_POST_NOT_FOUND`.
- **Success:** `200 OK` with `TreeHollowPost`
- **Errors:** `401 UNAUTHORIZED`, `404 TREE_HOLLOW_POST_NOT_FOUND`

#### GET /users/me/tree-hollow/posts/{postId}/comments

- **Auth:** required, owner of the post
- **Query:** `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Returns the nested comment list for the caller's own post. This is the owner-facing way to read comments on a private post.
- A non-owner, missing, or soft-deleted post returns `404 TREE_HOLLOW_POST_NOT_FOUND`.
- **Success:** `200 OK` with `{ "items": [TreeHollowComment], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `404 TREE_HOLLOW_POST_NOT_FOUND`, `422 VALIDATION_ERROR`

### Floating bottle

#### POST /bottles

- **Auth:** required
- **Body:**

```json
{
  "body": "Markdown source text",
  "tags": ["stress", "late-night"],
  "openFor": "7d"
}
```

- `body` is required and must be 10-1000 characters.
- `tags` is optional, contains 0-15 tag names, uses the shared tag namespace, and duplicate names are rejected.
- `openFor` is `1d`, `7d`, `30d`, or `90d` and defaults to `7d`.
- A user may create at most 3 bottles per day. A fourth request returns `429 BOTTLE_CREATION_LIMIT_REACHED` with `Retry-After`.
- A banned account returns `403 ACCOUNT_BANNED`. The dev account returns `403 FORBIDDEN`.
- **Success:** `201 Created` with `Bottle`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `422 VALIDATION_ERROR`, `429 BOTTLE_CREATION_LIMIT_REACHED`, `429 RATE_LIMITED`

#### POST /bottles/pick

- **Auth:** required
- **Body:**

```json
{
  "filter": "all"
}
```

- `filter` is `all`, `not_commented`, or `commented` and defaults to `all`.
- Returns a random active, non-closed bottle that is not authored by the caller and not authored by a blocked user.
- Full bottles have a lower pickup weight. A full-bottle pickup does not consume the daily pickup quota; `countedTowardLimit` is false for a full bottle.
- A user may make at most 20 counted pickups per day. A further request returns `429 BOTTLE_PICKUP_LIMIT_REACHED` with `Retry-After`.
- If no candidate exists, returns `204 No Content`.
- The response never exposes the bottle author.
- **Success:** `200 OK` with `{ "bottle": Bottle, "countedTowardLimit": true, "remainingPickups": 19 }`, or `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `422 VALIDATION_ERROR`, `429 BOTTLE_PICKUP_LIMIT_REACHED`, `429 RATE_LIMITED`

#### GET /bottles/{bottleId}

- **Auth:** required
- **Body:** none
- **Purpose:** Returns one bottle visible to the caller.
- A caller may view a bottle when they are its author, they have picked it, or they have commented on it. After the bottle closes, only the author and users who have commented on it may view it.
- **Success:** `200 OK` with `Bottle`
- **Errors:** `401 UNAUTHORIZED`, `404 BOTTLE_NOT_FOUND`

#### PATCH /bottles/{bottleId}

- **Auth:** required, owner of the bottle
- **Body:** any subset of `body`, `tags`, `openFor`
- At least one editable field must be present. When `tags` is present, it replaces the bottle's tag set.
- **Purpose:** Edits the bottle. Each successful edit counts toward the limit, including a change to `openFor`.
- The author may edit a bottle at most 3 times. A fourth edit returns `409 BOTTLE_EDIT_LIMIT_REACHED`.
- Changing `openFor` sets a new `openUntil` from the current time.
- A non-owner, missing, or soft-deleted bottle returns `404 BOTTLE_NOT_FOUND`.
- A banned account returns `403 ACCOUNT_BANNED`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `404 BOTTLE_NOT_FOUND`, `409 BOTTLE_EDIT_LIMIT_REACHED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

#### DELETE /bottles/{bottleId}

- **Auth:** required, owner of the bottle
- **Body:** none
- **Purpose:** Soft-deletes the bottle and hides it and its comments. Idempotent for the owner.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `404 BOTTLE_NOT_FOUND`

#### GET /bottles/{bottleId}/comments

- **Auth:** required
- **Query:** `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists the bottle's comments in chronological order. The access rules are the same as `GET /bottles/{bottleId}`.
- Comments are flat. No author identity is exposed; `isOwn` marks the caller's own comment.
- **Success:** `200 OK` with `{ "items": [BottleComment], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `404 BOTTLE_NOT_FOUND`, `422 VALIDATION_ERROR`

#### POST /bottles/{bottleId}/comments

- **Auth:** required
- **Body:**

```json
{
  "body": "text"
}
```

- `body` is required and must be 1-1000 characters.
- The caller must be able to view the bottle under the rules for `GET /bottles/{bottleId}`.
- A user may comment at most once per bottle, ever. A soft-deleted comment still counts, so the same user cannot comment again.
- The bottle must be open and have fewer than 150 active comments.
- A closed bottle returns `409 BOTTLE_CLOSED`. A full bottle returns `409 BOTTLE_COMMENT_LIMIT_REACHED`. An existing comment by the caller returns `409 BOTTLE_ALREADY_COMMENTED`.
- A banned account returns `403 ACCOUNT_BANNED`.
- **Success:** `201 Created` with `BottleComment`
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_BANNED`, `404 BOTTLE_NOT_FOUND`, `409 BOTTLE_CLOSED`, `409 BOTTLE_COMMENT_LIMIT_REACHED`, `409 BOTTLE_ALREADY_COMMENTED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

#### PATCH /bottles/comments/{commentId}

- **Auth:** required, owner of the comment
- **Body:**

```json
{
  "body": "updated text"
}
```

- Edits the caller's bottle comment with no time limit, including after the bottle closes.
- A non-owner, missing, or soft-deleted comment returns `404 BOTTLE_COMMENT_NOT_FOUND`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_BANNED`, `404 BOTTLE_COMMENT_NOT_FOUND`, `422 VALIDATION_ERROR`

#### DELETE /bottles/comments/{commentId}

- **Auth:** required, owner of the comment
- **Body:** none
- **Purpose:** Soft-deletes the comment and decrements the bottle's active comment count. Idempotent for the owner.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `404 BOTTLE_COMMENT_NOT_FOUND`

### Personalized bottle views

#### GET /users/me/bottles

- **Auth:** required
- **Query:** `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists the caller's active bottles, including closed bottles, newest first.
- **Success:** `200 OK` with `{ "items": [Bottle], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

#### GET /users/me/bottles/commented

- **Auth:** required
- **Query:** `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists active bottles the caller has commented on. Closed bottles are included; soft-deleted bottles are excluded.
- **Success:** `200 OK` with `{ "items": [Bottle], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

### Reports

#### GET /report-reasons

- **Auth:** none
- **Body:** none
- **Purpose:** Returns active report reasons sorted for display.
- **Success:** `200 OK` with `{ "items": [ReportReason] }`
- **Errors:** none specific

#### POST /reports

- **Auth:** required
- **Body:**

```json
{
  "targetType": "tree_hollow_post",
  "targetId": "0192f...",
  "reasonCode": "personal_attack",
  "details": "Optional free text."
}
```

- `targetType` is `tree_hollow_post`, `tree_hollow_comment`, `bottle`, or `bottle_comment`.
- `targetId` identifies the target. The target must be active and visible to the caller under the relevant subsystem rules.
- `reasonCode` must identify an active report reason.
- `details` is optional and limited to 2000 characters.
- A user cannot report their own content. A duplicate report by the same user for the same target returns `409 ALREADY_REPORTED`.
- A banned account may still report content.
- Reported content stays visible until an admin resolves the report.
- **Success:** `201 Created` with `Report`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 CANNOT_REPORT_SELF`, `404 TARGET_NOT_FOUND`, `409 ALREADY_REPORTED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### User blocks

#### GET /users/me/blocks

- **Auth:** required
- **Query:** `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists the usernames the caller has blocked.
- **Success:** `200 OK` with `{ "items": [UserBlock], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

#### POST /users/me/blocks

- **Auth:** required
- **Body:**

```json
{
  "username": "example"
}
```

- Blocks a user by username. Usernames are globally unique.
- The target must exist and must not be the caller.
- Blocking is idempotent. Blocking an already blocked user returns the existing block.
- A block is only a viewer-side filter. It does not restrict the blocked user.
- **Success:** `201 Created` with `UserBlock` when newly created, or `200 OK` with the existing `UserBlock`.
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 CANNOT_BLOCK_SELF`, `404 USER_NOT_FOUND`, `422 VALIDATION_ERROR`

#### DELETE /users/me/blocks/{username}

- **Auth:** required
- **Body:** none
- **Purpose:** Removes a block. Idempotent: removing a block that does not exist returns `204`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

## Notifications

Notifications are persisted user-owned resources. The dev account cannot use these endpoints and receives `403 FORBIDDEN`.

### GET /notifications

- **Auth:** required
- **Query:** `unreadOnly` (boolean, default `false`), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists active notifications for the current user, newest first.
- **Success:** `200 OK` with `{ "items": [Notification], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `422 VALIDATION_ERROR`

### GET /notifications/unread-count

- **Auth:** required
- **Body:** none
- **Purpose:** Returns the count of active, unread notifications for the current user.
- **Success:** `200 OK` with `{ "count": 3 }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`

### GET /notifications/{notificationId}

- **Auth:** required, owner of the notification
- **Body:** none
- **Purpose:** Returns one active notification owned by the current user.
- **Success:** `200 OK` with `Notification`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOTIFICATION_NOT_FOUND`

### PATCH /notifications/{notificationId}

- **Auth:** required, owner of the notification
- **Body:**

```json
{
  "isRead": true
}
```

- Sets `read_at` when `isRead` is `true`; clears `read_at` when `isRead` is `false`.
- Only active notifications owned by the current user can be updated.
- Non-owner, missing, or soft-deleted notifications return `404 NOTIFICATION_NOT_FOUND`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOTIFICATION_NOT_FOUND`, `422 VALIDATION_ERROR`

### POST /notifications/read-all

- **Auth:** required
- **Body:** none
- **Purpose:** Marks all active, unread notifications for the current user as read. Idempotent.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`

### DELETE /notifications/{notificationId}

- **Auth:** required, owner of the notification
- **Body:** none
- **Purpose:** Soft-deletes the notification by setting `deleted_at`. The user cannot restore it. Deleting an already soft-deleted notification returns `204`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOTIFICATION_NOT_FOUND`

### POST /internal/notifications

- **Auth:** internal service-to-service only; not exposed through the public API, public CORS, or user cookies. CSRF protection does not apply to this endpoint.
- **Body:**

```json
{
  "userId": "0192f...",
  "type": "message",
  "title": "Notification title",
  "body": "Notification body",
  "priority": "medium"
}
```

- `type` must be `error`, `warning`, or `message`; `admin_message` is not allowed here.
- `priority` defaults to `medium`; `title` is optional; `body` is required.
- Rejects missing, deleted, or pending-deletion recipients.
- **Success:** `201 Created` with `Notification`
- **Errors:** `403 ACCOUNT_PENDING_DELETION`, `404 USER_NOT_FOUND`, `422 VALIDATION_ERROR`

Admin notification endpoints are listed in [Admin](#admin).

## Admin

Admin routes require an admin account. The config-only dev account is also granted admin-level access for maintenance tasks. The dev account does not appear in user listings because it has no `users` row.

### GET /admin/users

- **Auth:** required, admin
- **Query:** `q`, `accountType`, `cursor`, `limit`
- **Purpose:** Lists users for administration.
- **Success:** `200 OK` with `{ "items": [User], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `422 VALIDATION_ERROR`

### POST /admin/users

- **Auth:** required, admin
- **Body:**

```json
{
  "email": "admin@example.com",
  "password": "password",
  "username": "custom_user"
}
```

- Creates an admin account. The server sets `accountType = "admin"`.
- Email must be unique among `admin` accounts; username must be globally unique and follow the same policy as registration. If omitted, the server generates a random username.
- **Success:** `201 Created` with `User`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 USERNAME_TAKEN`, `409 EMAIL_TAKEN`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### GET /admin/users/{userId}/deletion-request

- **Auth:** required, admin
- **Body:** none
- **Purpose:** Returns a regular user's pending deletion request.
- **Success:** `200 OK` with `DeletionRequest`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NO_DELETION_REQUEST`, `404 USER_NOT_FOUND`

### DELETE /admin/users/{userId}/deletion-request

- **Auth:** required, admin
- **Body:** none
- **Purpose:** Reverts a pending deletion request before the scheduled deletion time. The account becomes active again; the user must log in again because refresh tokens were deleted.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NO_DELETION_REQUEST`, `404 USER_NOT_FOUND`, `409 DELETION_NOT_REVERSIBLE`

### DELETE /admin/users/{userId}

- **Auth:** required, admin
- **Body:** none
- **Purpose:** Deletes another admin account.
- An admin cannot delete their own account through this endpoint or through the self-service deletion flow.
- Regular-user accounts use their own deletion-request flow; an admin may revert a pending request.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 CANNOT_DELETE_SELF`, `404 USER_NOT_FOUND`

### POST /admin/users/{userId}/notifications

- **Auth:** required, admin
- **Body:**

```json
{
  "title": "Notification title",
  "body": "Notification body",
  "priority": "medium"
}
```

- Creates an admin notification for one user.
- The server forces `type = "admin_message"` and sets `read_at` and `deleted_at` to `NULL`.
- `type`, `read_at`, `deleted_at`, and `creation_date` cannot be set by the client.
- `priority` defaults to `medium`; `title` is optional; `body` is required.
- The target must be an existing regular or admin account. A missing user or the dev account returns `404 USER_NOT_FOUND`.
- A pending-deletion account returns `403 ACCOUNT_PENDING_DELETION`.
- The notification content cannot be edited after creation.
- **Success:** `201 Created` with `Notification`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 ACCOUNT_PENDING_DELETION`, `404 USER_NOT_FOUND`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### GET /admin/users/{userId}/notifications

- **Auth:** required, admin
- **Query:** `unreadOnly` (boolean, default `false`), `type`, `priority`, `includeDeleted` (boolean, default `false`), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists notifications for the target user, newest first.
- Soft-deleted notifications are excluded unless `includeDeleted=true`.
- A missing user or the dev account returns `404 USER_NOT_FOUND`.
- Pending-deletion users may be viewed by admins but cannot receive new notifications.
- **Success:** `200 OK` with `{ "items": [Notification], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `422 VALIDATION_ERROR`

### GET /admin/notifications/{notificationId}

- **Auth:** required, admin
- **Query:** `includeDeleted` (boolean, default `false`)
- **Purpose:** Returns a notification. With `includeDeleted=true`, a soft-deleted notification is also returned.
- **Success:** `200 OK` with `Notification`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOTIFICATION_NOT_FOUND`, `422 VALIDATION_ERROR`

### PATCH /admin/notifications/{notificationId}

- **Auth:** required, admin
- **Body:**

```json
{
  "isRead": true
}
```

- Marks the notification read or unread for its owner.
- Only active notifications can be updated; a soft-deleted notification returns `404 NOTIFICATION_NOT_FOUND`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOTIFICATION_NOT_FOUND`, `422 VALIDATION_ERROR`

### DELETE /admin/notifications/{notificationId}

- **Auth:** required, admin
- **Body:** none
- **Purpose:** Soft-deletes any notification. The user cannot restore it. Deleting an already soft-deleted notification returns `204`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOTIFICATION_NOT_FOUND`

### GET /admin/reports

- **Auth:** required, admin
- **Query:** `status` (`open`, `dismissed`, `resolved`), `targetType` (`tree_hollow_post`, `tree_hollow_comment`, `bottle`, `bottle_comment`), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists reports newest first. Reporter identity is never exposed.
- **Success:** `200 OK` with `{ "items": [AdminReport], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `422 VALIDATION_ERROR`

### GET /admin/reports/{reportId}

- **Auth:** required, admin
- **Body:** none
- **Purpose:** Returns one report with its target content and target author ID.
- `targetAuthorId` is admin-only and is null when the content is orphaned or its author was deleted.
- Reporter identity is never exposed.
- **Success:** `200 OK` with `AdminReport`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 REPORT_NOT_FOUND`

### PATCH /admin/reports/{reportId}

- **Auth:** required, admin
- **Body:**

```json
{
  "action": "ban_author",
  "banExpiresAt": "2026-12-20T00:00:00Z",
  "banReason": "Repeated harassment."
}
```

- `action` is one of:
  - `dismiss`: marks the report `dismissed` with resolution `dismissed`.
  - `delete_content`: soft-deletes the reported content, marks the report `resolved` with resolution `content_deleted`. It applies the same soft-delete rules as the corresponding user `DELETE` endpoint.
  - `ban_author`: bans the target author, marks the report `resolved` with resolution `author_banned`. `banExpiresAt` is optional; null or omitted means a permanent ban. `banReason` is optional.
- Only open reports can be handled. An already handled report returns `409 REPORT_ALREADY_HANDLED`.
- `ban_author` on content without an author returns `409 TARGET_HAS_NO_AUTHOR`. `ban_author` on an already actively banned author returns `409 ALREADY_BANNED`. An action that would ban the acting admin returns `403 CANNOT_BAN_SELF`.
- The admin may also use the account-ban endpoints independently.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 CANNOT_BAN_SELF`, `404 REPORT_NOT_FOUND`, `409 REPORT_ALREADY_HANDLED`, `409 TARGET_HAS_NO_AUTHOR`, `409 ALREADY_BANNED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### GET /admin/users/{userId}/bans

- **Auth:** required, admin
- **Query:** `activeOnly` (boolean, default `false`), `cursor`, `limit` (default `20`, maximum `100`)
- **Purpose:** Lists account bans for the target user, newest first.
- **Success:** `200 OK` with `{ "items": [AccountBan], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `422 VALIDATION_ERROR`

### POST /admin/users/{userId}/bans

- **Auth:** required, admin
- **Body:**

```json
{
  "reason": "Repeated harassment.",
  "expiresAt": "2026-12-20T00:00:00Z"
}
```

- Creates an account ban. `expiresAt` is optional; null or omitted means a permanent ban.
- The target must be an existing regular or admin account. The dev account has no `users` row and returns `404 USER_NOT_FOUND`.
- At most one active ban may exist per user. An active ban already exists returns `409 ALREADY_BANNED`.
- An admin cannot ban their own account: `403 CANNOT_BAN_SELF`.
- A ban blocks creating/editing blog content and requesting account deletion. It allows login, reading, deleting one's own content, and reporting.
- **Success:** `201 Created` with `AccountBan`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 CANNOT_BAN_SELF`, `404 USER_NOT_FOUND`, `409 ALREADY_BANNED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

### DELETE /admin/users/{userId}/bans/{banId}

- **Auth:** required, admin
- **Body:** none
- **Purpose:** Revokes a ban by setting `revoked_at`. Idempotent when the ban is already revoked.
- A ban that does not belong to the target user returns `404 ACCOUNT_BAN_NOT_FOUND`.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `404 ACCOUNT_BAN_NOT_FOUND`

## Error codes

| HTTP status | Code                           | Meaning                                                        |
| ----------- | ------------------------------ | -------------------------------------------------------------- |
| 400         | `INVALID_OR_EXPIRED_CODE`    | Verification code is invalid, expired, or already used.        |
| 401         | `UNAUTHORIZED`               | Missing, expired, or invalid `access_token` cookie.          |
| 401         | `INVALID_CREDENTIALS`        | Login account or password is incorrect.                        |
| 401         | `INVALID_REFRESH_TOKEN`      | Refresh token is missing, expired, or revoked.                 |
| 401         | `INVALID_SELECTION_TOKEN`    | Login selection token is invalid or expired.                   |
| 403         | `FORBIDDEN`                  | Authenticated but not allowed to perform the action.           |
| 403         | `ACCOUNT_PENDING_DELETION`   | The account has a pending deletion request and cannot be used. |
| 403         | `EMAIL_NOT_VERIFIED`         | Login attempted before the account email was verified.         |
| 403         | `CSRF_REJECTED`              | CSRF validation failed on a public state-changing request.     |
| 403         | `CANNOT_DELETE_SELF`         | Admin attempted to delete their own account.                   |
| 403         | `ACCOUNT_BANNED`             | The account is banned from creating or editing blog content.   |
| 403         | `CANNOT_BLOCK_SELF`          | User attempted to block their own account.                     |
| 403         | `CANNOT_BAN_SELF`            | Admin attempted to ban their own account.                      |
| 403         | `CANNOT_REPORT_SELF`         | User attempted to report their own content.                    |
| 404         | `NOT_FOUND`                  | No route or resource matches the request.                      |
| 404         | `NOTIFICATION_NOT_FOUND`     | Notification does not exist or is not visible to the caller.   |
| 404         | `NO_DELETION_REQUEST`        | No pending deletion request exists.                            |
| 404         | `USER_NOT_FOUND`             | User does not exist.                                           |
| 404         | `TREE_HOLLOW_POST_NOT_FOUND` | Tree-hollow post does not exist or is not visible to the caller. |
| 404         | `TREE_HOLLOW_COMMENT_NOT_FOUND` | Tree-hollow comment or parent comment does not exist or is not visible. |
| 404         | `BOTTLE_NOT_FOUND`           | Bottle does not exist or is not visible to the caller.         |
| 404         | `BOTTLE_COMMENT_NOT_FOUND`   | Bottle comment does not exist or is not visible to the caller. |
| 404         | `REPORT_NOT_FOUND`           | Report does not exist.                                         |
| 404         | `ACCOUNT_BAN_NOT_FOUND`      | Account ban does not exist for the target user.                |
| 404         | `TARGET_NOT_FOUND`           | Reported target does not exist or is not visible to the caller. |
| 409         | `USERNAME_TAKEN`             | Username is already in use.                                    |
| 409         | `EMAIL_TAKEN`                | Email is already in use for the target account type.           |
| 409         | `ACCOUNT_SELECTION_REQUIRED` | Multiple accounts match the login credentials.                 |
| 409         | `DELETION_ALREADY_REQUESTED` | A deletion request is already pending.                         |
| 409         | `DELETION_NOT_REVERSIBLE`    | The scheduled deletion time has passed.                        |
| 409         | `ALREADY_REPORTED`           | The user already reported this target.                         |
| 409         | `REPORT_ALREADY_HANDLED`     | The report has already been dismissed or resolved.             |
| 409         | `ALREADY_BANNED`             | The target account already has an active ban.                  |
| 409         | `BOTTLE_EDIT_LIMIT_REACHED`  | The bottle has already been edited three times.                |
| 409         | `BOTTLE_ALREADY_COMMENTED`   | The user already commented on this bottle.                     |
| 409         | `BOTTLE_COMMENT_LIMIT_REACHED` | The bottle already has 150 active comments.                  |
| 409         | `BOTTLE_CLOSED`              | The bottle is closed and cannot receive new comments.          |
| 409         | `TARGET_HAS_NO_AUTHOR`       | The reported content has no author to ban.                     |
| 413         | `PAYLOAD_TOO_LARGE`          | Request body exceeds the configured size limit.                |
| 422         | `VALIDATION_ERROR`           | Request body or query parameters are invalid.                  |
| 429         | `RATE_LIMITED`               | Too many requests.                                             |
| 429         | `BOTTLE_CREATION_LIMIT_REACHED` | The user reached the daily limit of 3 bottle creations.      |
| 429         | `BOTTLE_PICKUP_LIMIT_REACHED` | The user reached the daily limit of 20 counted bottle pickups. |
| 500         | `INTERNAL_ERROR`             | Unexpected server error.                                       |

## Notes and assumptions

- Authentication supports regular, admin, and the config-only dev account. The dev account can log in by email when enabled, participates in account selection, uses access-token-only sessions, and has admin-level access for maintenance tasks.
- There is no optional-auth mode. Public endpoints ignore authentication cookies.
- Account deletion stalls the account immediately: refresh tokens and verification codes are deleted, login is blocked, and all authenticated endpoints return `403 ACCOUNT_PENDING_DELETION` except that re-requesting deletion returns `409 DELETION_ALREADY_REQUESTED`. Access tokens are not individually revoked and may remain valid until their short `exp`; account-status checks still reject them.
- The user’s own comments are always deleted when the account is deleted. With `keepPosts = false`, the user’s tree-hollow posts and bottles and all comments on them are deleted. With `keepPosts = true`, tree-hollow posts and bottles are orphaned and other users’ comments remain.
- Deleting an admin account follows the admin account rules; content handling and token cleanup are not specified.
- The dev account is config-based, disabled by default, and has no `users` row or refresh tokens. When enabled, it logs in by email using `DEV_ACCOUNT_EMAIL` plus `DEV_ACCOUNT_PASSWORD` or `DEV_ACCOUNT_PASSWORD_HASH`; login by its configured username is not supported. It is granted admin-level access but must not use persisted user-owned resources.
- The first admin bootstrap mechanism is a deployment requirement.
- Refresh tokens are not rotated. They use a sliding TTL plus an absolute maximum session age. Only a hash is stored; logout, password reset, and account deletion delete the relevant refresh-token rows.
- No refresh-token family or reuse detection is implemented.
- Email verification is required before login. The randomized username avoids exposing the email publicly. Email-verification and password-reset codes are stored hashed, expire quickly, and allow limited attempts. Password reset is available only for regular accounts.
- Notifications use soft delete. User lists, unread counts, and user single-get exclude soft-deleted notifications; admins may include them with `includeDeleted=true`. Soft-deleted notifications are purged after the configured retention period and cannot be restored by users.
- Notification creation is internal and system-only. Admins may create `admin_message` notifications; users cannot send notifications to other users.
- The community blog is split into the independent tree-hollow and floating-bottle subsystems. They share tags, reports, user blocks, and account bans.
- Tree-hollow posts and comments are public reads. The public author display is the account nickname (the account `username`); email, user ID, and account type are never exposed. Private posts are owner-only and are read through `/users/me` endpoints.
- Public tree-hollow endpoints ignore authentication cookies, so the caller's user blocks apply only to `GET /users/me/tree-hollow/feed`. Blocks are viewer-side filters and never restrict the blocked user.
- Tree-hollow comments nest with no maximum depth. Reaction labels are allowed only on top-level comments, one per comment, and the body is always required. A deleted comment with non-deleted descendants is returned as a placeholder.
- Floating-bottle endpoints require login and never expose the author. Each user may comment once per bottle, including after a soft delete. A bottle accepts at most 150 active comments and has a 3-edit limit. Users may create 3 bottles and make 20 counted pickups per day; full-bottle pickups do not consume the pickup quota. Closed bottles reject pickup and new comments, while the author and prior commenters may still view them.
- Blog posts, comments, bottles, and bottle comments use soft deletion. Users may edit their own content with no time limit, except the floating-bottle 3-edit cap.
- Reports are manual and separate from the future AI moderation queue. Reporter identity is never exposed. Reported content stays visible until an admin dismisses the report, deletes the content, or bans the author.
- Account bans are admin sanctions with an optional expiry; null expiry is permanent. A ban blocks creating or editing blog content and requesting account deletion, but allows login, reading, deleting one's own content, and reporting.
- The dev account cannot create or own blog content, comments, reports, blocks, or bottle pickups. Admin actions performed by the dev account store no acting user.
- Community-blog notifications are not emitted in v1.
- The community blog has no likes, favorites, view counts, visitor logs, heat rankings, or private messaging.
- AI moderation and AI-generated bottle themes are future features and are not part of v1.
- Community-blog daily quotas reset at 00:00 in the configured daily-quota timezone, which defaults to `Asia/Shanghai`.
- AI assisted chat endpoints are not defined because the feature is not planned to be implemented.
- Audit and logging endpoints are not implemented.
