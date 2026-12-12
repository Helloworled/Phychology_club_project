# This file documents the function "authentication" in the project:

### Authentication:

1. Normal account authentication uses a short-lived access JWT plus an opaque, server-stored refresh token. Both are transported in HttpOnly cookies. Only revocable tokens can be invalidated immediately; access tokens rely on a very short expiry. The dev account is the exception and uses access-token-only sessions.
2. Users log in with an account identifier (email or username) and password. Logging in with an emailed one-time code is not supported.
3. Users register with email, password, and optional username. Usernames are globally unique and must not contain `@`; if omitted, the server generates a random username. Email is never used as the username. Registration always creates a regular account. Registration sends an email verification code; the account cannot log in until the email is verified.
4. Forgot password is handled by an emailed verification code and password reset. Password reset is available only for regular accounts; admin accounts cannot use the password-reset API.
5. Account deletion:
   1. A regular user can request deletion and chooses whether their posts are retained (`keepPosts = true`) or deleted (`keepPosts = false`). The account is scheduled for permanent deletion 7 days after the request.
   2. A pending deletion immediately stalls the account. All refresh tokens and verification codes for the account are deleted. Login is blocked, and every authenticated endpoint returns `ACCOUNT_PENDING_DELETION` except that re-requesting deletion returns `DELETION_ALREADY_REQUESTED`; the account cannot otherwise be used or modified. A short-lived access token may remain cryptographically valid, but authorization checks reject it while the deletion is pending.
   3. A user cannot revert a deletion request. An admin can revert a pending request before the scheduled deletion time.
   4. At the scheduled time the account is permanently deleted and cannot be reverted.
   5. If `keepPosts = true`, the user's posts are retained with `author = null` (orphaned). Private orphaned posts remain stored but are not exposed by any implemented endpoint. If `keepPosts = false`, the user's posts and all comments on those posts are deleted. The user's own comments on other users' posts are always deleted when the account is deleted, regardless of `keepPosts`.
6. Account types:
   1. Accounts created through registration are regular users.
   2. Admin accounts cannot be created through registration. They can only be created or deleted by other admins; an admin cannot delete their own account and cannot use the self-service deletion flow.
   3. There is exactly one dev account, controlled by a dedicated server config file. It is disabled by default, has no `users` row, and is intended for maintenance and deployment. When enabled, it can log in by email using its configured password or password hash; login by its configured username is not supported. It uses access-token-only sessions, has admin-level access for maintenance, and must not use persisted user-owned resources.
   4. Login selects the matching account. If multiple account types (including the enabled dev account) share the same email and password, the login flow offers account-type selection.
7. If a user accesses a page that requires login, they are redirected to the login page and returned to the original same-origin relative URL after login. External return URLs are rejected.
8. Users can log out. Logout deletes the current refresh token and clears both authentication cookies.
9. Email verification and password reset codes are single-use, time-limited, attempt-limited, and stored only as hashes. A pending-deletion account cannot request or use them.
