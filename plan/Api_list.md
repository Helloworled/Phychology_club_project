# API list

This file documents the REST API used in the project.

## Stage 1 scope

Stage 1 implements regular-user authentication only. Admin and dev accounts, account selection, and admin-only endpoints are marked **[Stage 2]** and are not implemented in stage 1.

## Conventions

- Base URL: `https://api.<APP_DOMAIN>/v1`
- The API version path (`/v1`) is independent of the project version (`vX.X.X`).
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

The API does not use an `Authorization` header. Both tokens are transported as cookies:

| Cookie | Flags | Path | Lifetime | Purpose |
| ------ | ----- | ---- | -------- | ------- |
| `access_token` | `HttpOnly; Secure; SameSite=Lax` | `/v1` | Session cookie; the JWT `exp` is short-lived | JWT that authenticates API requests |
| `refresh_token` | `HttpOnly; Secure; SameSite=Lax` | `/v1/auth` | Persistent; sliding expiry, extended on each refresh up to an absolute maximum | Opaque token used only by refresh and logout |

- The frontend sends requests with credentials, for example `fetch(url, { credentials: "include" })`.
- CORS must allow credentials from the exact app origin. Wildcard origins are not allowed with credentials.
- `POST /auth/login` and `POST /auth/refresh` set the cookies with `Set-Cookie`; `POST /auth/login/select` does the same in stage 2. `POST /auth/logout` clears them.
- The access token is never returned in a response body. The refresh token is never exposed to JavaScript. Only a hash of the refresh token is stored in the database.
- Refresh tokens are **not rotated**. Each successful refresh keeps the same token value and extends its sliding expiration to `min(now + refresh TTL, absolute session expiry)`. The server updates the database row and re-sets the `refresh_token` cookie with the new `Max-Age`.
- Because the refresh token is not rotated, concurrent refresh requests do not invalidate each other; coalescing them is still recommended to avoid redundant work.
- The access token is a short-lived JWT signed by the server with a configurable key. It contains `sub`, `accountType`, `iat`, and `exp`. Its TTL is server-configured and should be 5-15 minutes. The refresh token is an opaque random value with a sliding TTL and an absolute maximum session age.
- When an endpoint requires authentication and the access token is missing or expired, the API returns `401 UNAUTHORIZED`. The client calls `POST /auth/refresh` once and retries the original request. If refresh fails, protected pages redirect to login; public pages continue as anonymous.
- On app start, call `POST /auth/refresh` once. A `204` restores the access cookie; then call `GET /users/me` to load the current user. A `401` means the visitor is anonymous.
- Public endpoints never authenticate the request. To access private posts or authenticated bottle state, use the `/users/me/...` endpoints; do not rely on a cookie being honored by a public endpoint.
- Because the app uses cookies for sessions, all state-changing requests require CSRF protection: `SameSite=Lax` plus an `Origin` check against an explicit allowlist on `POST`, `PATCH`, and `DELETE`, including login and logout. Requests with a missing, `null`, or foreign `Origin` are rejected with `403 CSRF_REJECTED`. A CSRF token is optional but recommended.
- Most per-endpoint error lists below omit `403 CSRF_REJECTED` for brevity; every `POST`, `PATCH`, and `DELETE` can return it.
- Auth responses and responses containing user data must send `Cache-Control: no-store`.
- Rate limits are server-configured per endpoint, account, and IP. `429 RATE_LIMITED` responses should include `Retry-After`.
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

`accountType` is `regular` in stage 1; `admin` and `dev` are stage 2. `email` is returned only to the account owner and, in stage 2, admins. `emailVerified` is `false` in the registration response and `true` after verification/login.

**Post**

```json
{
  "id": "0192f...",
  "category": "tree_hollow",
  "title": "Post title",
  "body": "Markdown body",
  "type": "public",
  "tags": [
    { "id": "0192f...", "name": "anxiety" }
  ],
  "author": { "id": "0192f...", "username": "example" },
  "commentCount": 0,
  "createdAt": "2026-12-06T00:00:00Z"
}
```

`category` is `tree_hollow` or `floating_bottle`. For `floating_bottle`, `author` is always `null`. `hasCommented` is an extra field returned only by `GET /users/me/bottles/random`; it is omitted everywhere else. `author` is also `null` for posts whose owner account was deleted (orphaned posts). Private orphaned posts are not exposed by public endpoints.

**Comment**

```json
{
  "id": "0192f...",
  "postId": "0192f...",
  "body": "Comment body",
  "author": { "id": "0192f...", "username": "example" },
  "createdAt": "2026-12-06T00:00:00Z"
}
```

For comments on `floating_bottle` posts, `author` is `null`. `body` is required. Comments authored by a deleted account are deleted, so there are no orphaned comments.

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
  "type": "system",
  "title": "Notification title",
  "body": "Notification body",
  "isRead": false,
  "createdAt": "2026-12-06T00:00:00Z"
}
```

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
- In stage 1, email is unique among regular accounts, so at most one account matches. If exactly one account matches the credentials, the server sets the authentication cookies and returns the user.
- An account with a pending deletion request cannot log in: `403 ACCOUNT_PENDING_DELETION`.
- An account with an unverified email cannot log in: `403 EMAIL_NOT_VERIFIED`.
- **[Stage 2]** If multiple account types match the credentials, the response is `409 ACCOUNT_SELECTION_REQUIRED` with a short-lived `selectionToken` and the available account types.
- **[Stage 2]** If the credentials match the dev account configuration, the dev account is returned according to the server configuration.
- **Success:** `200 OK` with `{ "user": User }`. The server sets the `access_token` and `refresh_token` cookies.
- **Errors:** `401 INVALID_CREDENTIALS`, `403 ACCOUNT_PENDING_DELETION`, `403 EMAIL_NOT_VERIFIED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`; `409 ACCOUNT_SELECTION_REQUIRED` in stage 2 only.

Stage 2 selection response:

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

### POST /auth/login/select [Stage 2]

- **Auth:** none
- **Body:**

```json
{
  "selectionToken": "opaque-token",
  "accountType": "regular"
}
```

- Completes login after `ACCOUNT_SELECTION_REQUIRED`.
- `accountType` must be one of the account types returned by the login response.
- **Success:** `200 OK` with `{ "user": User }`. The server sets the `access_token` and `refresh_token` cookies.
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

- In stage 1, `email` identifies a regular account, which is unique among regular accounts. [Stage 2] Multi-account emails must be disambiguated by account type or a selection token.
- Sends a verification code to the email when an active, verified account exists. If the account is pending deletion or unverified, no code is sent, but the response is the same.
- Always returns the same response to avoid revealing whether an email exists.
- Only one password-reset code can exist per user; a new request replaces the previous code. Codes are stored only as a hash, expire after a short server-configured TTL, allow a limited number of attempts, and are deleted after use or expiry.
- Per-account and per-IP resend cooldowns and rate limits apply.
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
- **Success:** `200 OK` with `User`
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_PENDING_DELETION`

### GET /users/me/posts

- **Auth:** required
- **Query:** `category`, `type`, `cursor`, `limit`
- **Purpose:** Lists all posts owned by the current user, including private posts and floating bottles.
- **Success:** `200 OK` with `{ "items": [Post], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_PENDING_DELETION`, `422 VALIDATION_ERROR`

### GET /users/me/posts/{postId}

- **Auth:** required, owner only
- **Body:** none
- **Purpose:** Returns one post owned by the current user, including private posts and floating bottles.
- **Success:** `200 OK` with `Post` (`author` is `null` for floating bottles)
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_PENDING_DELETION`, `404 POST_NOT_FOUND`

### GET /users/me/posts/{postId}/comments

- **Auth:** required, owner only
- **Query:** `cursor`, `limit`
- **Purpose:** Lists comments for a post owned by the current user, including private posts.
- **Success:** `200 OK` with `{ "items": [Comment], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_PENDING_DELETION`, `404 POST_NOT_FOUND`

### GET /users/me/bottles/random

- **Auth:** required
- **Query:** `commented`
- **Purpose:** Returns a random floating bottle with authenticated comment state.
- `commented` is `any` (default), `yes`, or `no`.
- The returned post has `author = null` and includes `hasCommented`.
- **Success:** `200 OK` with `Post`
- **Errors:** `401 UNAUTHORIZED`, `403 ACCOUNT_PENDING_DELETION`, `404 NO_BOTTLES_AVAILABLE`, `422 VALIDATION_ERROR`

### POST /users/me/deletion-request

- **Auth:** required
- **Body:**

```json
{
  "keepPosts": true
}
```

- This endpoint is for regular accounts only. In stage 2, an admin must be deleted by another admin and cannot use this self-service flow.
- `keepPosts = true` retains the user’s posts with `author = null`; comments on those posts by other users remain. Private orphaned posts are not exposed by public or regular-user endpoints.
- `keepPosts = false` deletes the user’s posts and all comments on those posts.
- The user’s own comments on other users’ posts are always deleted, regardless of `keepPosts`.
- The request immediately stalls the account: all refresh tokens and verification codes are deleted, and login plus every other authenticated endpoint returns `403 ACCOUNT_PENDING_DELETION`. Re-requesting deletion returns `409 DELETION_ALREADY_REQUESTED`. The user cannot use or modify the account while deletion is pending.
- The account is permanently deleted 7 days after creation. The user cannot revert the request.
- **[Stage 2]** An admin may revert a pending request before the scheduled deletion time.
- **Success:** `201 Created` with `DeletionRequest`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 DELETION_ALREADY_REQUESTED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`

## Community blog

### GET /posts

- **Auth:** none
- **Query:** `q`, `tag`, `sort`, `cursor`, `limit`
- **Purpose:** Lists public tree hollow posts.
- `q` searches the title and body.
- `tag` can be repeated to filter by multiple tag names.
- `sort` is `newest` (default) or `oldest`.
- Private posts and floating bottles are not included. Floating bottles use `GET /bottles/random`.
- **Success:** `200 OK` with `{ "items": [Post], "nextCursor": "..." }`
- **Errors:** `422 VALIDATION_ERROR`

### POST /posts

- **Auth:** required
- **Body:**

```json
{
  "title": "Post title",
  "body": "Markdown body",
  "type": "public",
  "tags": ["anxiety", "study"]
}
```

- Creates a tree hollow post. `category` is set to `tree_hollow` by the server.
- `title`: 1-250 characters.
- `body`: 10-1000 characters at the application layer (the database allows up to 25000).
- `type`: `public` or `private`.
- `tags`: 1-15 tag names, each 1-50 characters. Existing tags are reused; new tags are created automatically.
- `author`, `category`, and `createdAt` are set by the server and cannot be changed by the client.
- **Success:** `201 Created` with `Post`
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

### GET /posts/{postId}

- **Auth:** none
- **Body:** none
- **Purpose:** Returns one public post.
- Public tree hollow posts and floating bottles can be viewed by anyone with the ID.
- Private posts always return `404` from this public endpoint. Their owner uses `GET /users/me/posts/{postId}`.
- **Success:** `200 OK` with `Post`
- **Errors:** `404 POST_NOT_FOUND`

### PATCH /posts/{postId}

- **Auth:** required, owner only
- **Body:** optional fields `title`, `body`, `type`, `tags`
- **Purpose:** Updates editable fields of a post.
- `category`, `author`, and `createdAt` cannot be changed.
- Floating bottles always remain `type = "public"`.
- **Success:** `200 OK` with `Post`
- **Errors:** `401 UNAUTHORIZED`, `403 NOT_OWNER`, `404 POST_NOT_FOUND`, `422 VALIDATION_ERROR`

### DELETE /posts/{postId}

- **Auth:** required, owner; **[Stage 2]** admin
- **Body:** none
- **Purpose:** Deletes a post and its comments.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 NOT_OWNER`, `404 POST_NOT_FOUND`

### GET /posts/{postId}/comments

- **Auth:** none
- **Query:** `cursor`, `limit`
- **Purpose:** Lists comments for a public post.
- Private posts always return `404` from this public endpoint. Their owner uses `GET /users/me/posts/{postId}/comments`.
- **Success:** `200 OK` with `{ "items": [Comment], "nextCursor": "..." }`
- **Errors:** `404 POST_NOT_FOUND`

### POST /posts/{postId}/comments

- **Auth:** required
- **Body:**

```json
{
  "body": "Comment body"
}
```

- Creates a comment on the post. Comments are flat; replies to comments are not supported.
- `body` is required and has a database limit of 25000 characters; the application may enforce a smaller limit.
- For floating bottles, a user can comment only once per bottle.
- Comments on private posts are restricted to the owner.
- **Success:** `201 Created` with `Comment`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 POST_NOT_FOUND`, `409 ALREADY_COMMENTED`, `422 VALIDATION_ERROR`

### DELETE /comments/{commentId}

- **Auth:** required, owner; **[Stage 2]** admin
- **Body:** none
- **Purpose:** Deletes a comment.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `403 NOT_OWNER`, `404 COMMENT_NOT_FOUND`

### POST /bottles

- **Auth:** required
- **Body:**

```json
{
  "title": "Bottle title",
  "body": "Markdown body",
  "tags": ["anxiety"]
}
```

- Creates a floating bottle. `category` is set to `floating_bottle` and `type` is always `public`.
- The author is stored for permission checks but is never exposed in responses.
- Validation limits are the same as `POST /posts`.
- **Success:** `201 Created` with `Post` (`author` is `null`)
- **Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`

### GET /bottles/random

- **Auth:** none
- **Body:** none
- **Purpose:** Returns a random floating bottle.
- The returned post has `author = null` and does not include `hasCommented`. Use `GET /users/me/bottles/random` for comment filters and state.
- **Success:** `200 OK` with `Post`
- **Errors:** `404 NO_BOTTLES_AVAILABLE`

### GET /tags

- **Auth:** none
- **Query:** `q`, `cursor`, `limit`
- **Purpose:** Lists and searches tags for reuse and autocomplete.
- **Success:** `200 OK` with `{ "items": [{ "id": "0192f...", "name": "anxiety" }], "nextCursor": "..." }`
- **Errors:** `422 VALIDATION_ERROR`

## Notifications

### GET /notifications

- **Auth:** required
- **Query:** `unreadOnly`, `cursor`, `limit`
- **Purpose:** Lists the current user’s system notifications.
- **Success:** `200 OK` with `{ "items": [Notification], "nextCursor": "..." }`
- **Errors:** `401 UNAUTHORIZED`

### GET /notifications/unread-count

- **Auth:** required
- **Body:** none
- **Success:** `200 OK` with `{ "count": 3 }`
- **Errors:** `401 UNAUTHORIZED`

### PATCH /notifications/{notificationId}/read

- **Auth:** required, owner of the notification
- **Body:** none
- **Purpose:** Marks one notification as read.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`, `404 NOTIFICATION_NOT_FOUND`

### POST /notifications/read-all

- **Auth:** required
- **Body:** none
- **Purpose:** Marks all of the current user’s notifications as read.
- **Success:** `204 No Content`
- **Errors:** `401 UNAUTHORIZED`

Notification creation is internal and system-only. There is no user-facing endpoint for sending notifications to other users.

## Admin [Stage 2]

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

## Error codes

| HTTP status | Code | Meaning |
| ----------- | ---- | ------- |
| 400 | `INVALID_OR_EXPIRED_CODE` | Verification code is invalid, expired, or already used. |
| 401 | `UNAUTHORIZED` | Missing, expired, or invalid `access_token` cookie. |
| 401 | `INVALID_CREDENTIALS` | Login account or password is incorrect. |
| 401 | `INVALID_REFRESH_TOKEN` | Refresh token is missing, expired, or revoked. |
| 401 | `INVALID_SELECTION_TOKEN` | Login selection token is invalid or expired. |
| 403 | `FORBIDDEN` | Authenticated but not allowed to perform the action. |
| 403 | `ACCOUNT_PENDING_DELETION` | The account has a pending deletion request and cannot be used. |
| 403 | `EMAIL_NOT_VERIFIED` | Login attempted before the account email was verified. |
| 403 | `CSRF_REJECTED` | CSRF validation failed on a state-changing request. |
| 403 | `NOT_OWNER` | Request attempted to modify a resource owned by another user. |
| 403 | `CANNOT_DELETE_SELF` | Admin attempted to delete their own account. |
| 404 | `POST_NOT_FOUND` | Post does not exist or is not visible to the caller. |
| 404 | `COMMENT_NOT_FOUND` | Comment does not exist. |
| 404 | `NOTIFICATION_NOT_FOUND` | Notification does not exist. |
| 404 | `NO_DELETION_REQUEST` | No pending deletion request exists. |
| 404 | `NO_BOTTLES_AVAILABLE` | No floating bottle matches the filter. |
| 404 | `USER_NOT_FOUND` | User does not exist. |
| 409 | `USERNAME_TAKEN` | Username is already in use. |
| 409 | `EMAIL_TAKEN` | Email is already in use for the target account type. |
| 409 | `ACCOUNT_SELECTION_REQUIRED` | Multiple accounts match the login credentials. |
| 409 | `DELETION_ALREADY_REQUESTED` | A deletion request is already pending. |
| 409 | `DELETION_NOT_REVERSIBLE` | The scheduled deletion time has passed. |
| 409 | `ALREADY_COMMENTED` | User already commented on this floating bottle. |
| 422 | `VALIDATION_ERROR` | Request body or query parameters are invalid. |
| 429 | `RATE_LIMITED` | Too many requests. |
| 500 | `INTERNAL_ERROR` | Unexpected server error. |

## Notes and assumptions

- Stage 1 implements regular-user authentication. Admin and dev accounts, account selection, admin-only endpoints, and admin-only deletion reversion are stage 2.
- There is no optional-auth mode. Public endpoints ignore authentication cookies. Private posts and authenticated bottle state are exposed only through `/users/me/...` endpoints.
- Floating-bottle posts and their comments expose no author identity.
- Private posts are visible only through the owner’s `/users/me` endpoints and are excluded from public lists. Private posts retained after account deletion are not exposed by public or regular-user endpoints.
- Floating bottles are always public.
- Account deletion stalls the account immediately: refresh tokens and verification codes are deleted, login is blocked, and all authenticated endpoints return `403 ACCOUNT_PENDING_DELETION` except that re-requesting deletion returns `409 DELETION_ALREADY_REQUESTED`. Access tokens are not individually revoked and may remain valid until their short `exp`; account-status checks still reject them.
- The user’s own comments are always deleted when the account is deleted. With `keepPosts = false`, the user’s posts and all comments on those posts are deleted. With `keepPosts = true`, posts are orphaned and other users’ comments remain.
- Deleting an admin account is a stage 2 concern; its content handling and token cleanup are defined with the stage 2 admin design.
- The dev account is stage 2 and config-based with no `users` row. It must use access-token-only sessions and must not use persisted user-owned resources. Its synthetic identity and authorization rules are defined in stage 2.
- The first admin bootstrap mechanism is a stage 2 requirement.
- Refresh tokens are not rotated. They use a sliding TTL plus an absolute maximum session age. Only a hash is stored; logout, password reset, and account deletion delete the relevant refresh-token rows.
- No refresh-token family or reuse detection is implemented.
- Stage 1 requires email verification before login. The randomized username avoids exposing the email publicly. Email-verification and password-reset codes are stored hashed, expire quickly, and allow limited attempts.
- Tags are created implicitly when a post references a new tag name.
- Notification storage is not yet defined in `DB_scheme.md`; a notifications table is required before implementing the notification endpoints.
- AI assisted chat endpoints are not defined because the feature is not planned to be implemented.
- Audit and logging endpoints are not implemented.
