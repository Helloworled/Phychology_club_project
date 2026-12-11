# This file documents the function "authentication" in the project:

## Stage 1 scope

Stage 1 implements regular-user authentication only. Admin and dev accounts, multi-account selection, and admin-only operations are deferred to stage 2. Items marked **[Stage 2]** are not part of stage 1.

### Authentication:

1. [Stage 1] Authentication uses a short-lived access JWT plus an opaque, server-stored refresh token. Both are transported in HttpOnly cookies. Only revocable tokens can be invalidated immediately; access tokens rely on a very short expiry.
2. [Stage 1] Users log in with an account identifier (email or username) and password. Logging in with an emailed one-time code is not supported.
3. [Stage 1] Users register with email, password, and optional username. Usernames are globally unique and must not contain `@`; if omitted, the server generates a random username. Email is never used as the username. Registration always creates a regular account. Registration sends an email verification code; the account cannot log in until the email is verified.
4. [Stage 1] Forgot password is handled by an emailed verification code and password reset.
5. [Stage 1] Account deletion:
   1. A user can request deletion and chooses whether their posts are retained (`keepPosts = true`) or deleted (`keepPosts = false`). The account is scheduled for permanent deletion 7 days after the request.
   2. A pending deletion immediately stalls the account. All refresh tokens and verification codes for the account are deleted. Login is blocked, and every authenticated endpoint returns `ACCOUNT_PENDING_DELETION` except that re-requesting deletion returns `DELETION_ALREADY_REQUESTED`; the account cannot otherwise be used or modified. A short-lived access token may remain cryptographically valid, but authorization checks reject it while the deletion is pending.
   3. A user cannot revert a deletion request. [Stage 2] An admin can revert a pending request before the scheduled deletion time.
   4. At the scheduled time the account is permanently deleted and cannot be reverted.
   5. If `keepPosts = true`, the user's posts are retained with `author = null` (orphaned). Private orphaned posts are not exposed to public or regular-user endpoints. If `keepPosts = false`, the user's posts and all comments on those posts are deleted. The user's own comments on other users' posts are always deleted when the account is deleted, regardless of `keepPosts`.
6. Account types:
   1. [Stage 1] Accounts created through registration are regular users.
   2. [Stage 2] Admin accounts cannot be created through registration. They can only be created or deleted by other admins; an admin cannot delete their own account and cannot use the self-service deletion flow.
   3. [Stage 2] There is exactly one dev account, controlled by a dedicated server config file. It is intended for maintenance and deployment, is disabled through config after deployment, has no `users` row, and must use access-token-only sessions. Its synthetic identity and authorization rules are defined in stage 2.
   4. [Stage 1] Only regular accounts exist, so login selects the single matching regular account. [Stage 2] If multiple account types share the same email and password, the login flow offers account-type selection.
7. [Stage 1] If a user accesses a page that requires login, they are redirected to the login page and returned to the original same-origin relative URL after login. External return URLs are rejected.
8. [Stage 1] Users can log out. Logout deletes the current refresh token and clears both authentication cookies.
9. [Stage 1] Email verification and password reset codes are single-use, time-limited, attempt-limited, and stored only as hashes. A pending-deletion account cannot request or use them.
