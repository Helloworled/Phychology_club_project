# Frontend implementation plan (temporary)

## 1. Goal

Build a fully functional Vue 3 frontend for the existing backend, with:

- Working routing and router guards, including session bootstrap, refresh, and login redirects.
- A clean, content-first UI with a coherent palette and tasteful motion. Color, subtle gradients/shadows, and short animations are allowed when they improve hierarchy or feedback; avoid noisy or distracting effects.
- Milkdown-based WYSIWYG Markdown editing for every user-authored body, backed by the same Markdown source the API stores.
- Every backend feature reachable through the UI: authentication, tree hollow, floating bottle, notifications, profile/settings/blocks, reports, and admin.
- Efficient delivery using well-maintained Vue 3 libraries (see 3.4). Prefer established packages over hand-rolling complex UI behavior.
- No AI chat UI. `Function.ai_assisted_chat.md` says the feature is not planned, and the API has no endpoints for it.

The backend is the source of truth. Do not change backend behavior unless a small CORS/origin configuration change is required for local development (see 3.2).

---

## 2. Current state

- `frontend/` is a fresh Vue 3 + TypeScript + Vite scaffold with Pinia and Vue Router.
- Existing views/components are placeholders (`HomeView`, `AboutView`, `HelloWorld`, etc.) and will be replaced.
- Backend endpoints are mounted under `/v1`, except `GET /health` at the root.
- Authentication is cookie-based (`access_token`, `refresh_token`), both `HttpOnly`. Frontend JavaScript never sees tokens.
- Public state-changing requests are protected by an `Origin` allowlist (CSRF), not a token.
- Lists use cursor pagination: `?cursor=&limit=` with `{ items, nextCursor }`.
- Errors use `{ error: { code, message, details? } }`; `code` is the stable contract.

---

## 3. Integration setup

### 3.1 API base and dev proxy

- Add `VITE_API_BASE_URL` to `frontend/.env.example`, default `/v1`.
- Add a Vite dev proxy so the browser talks to the frontend origin and Vite forwards `/v1` to the backend:
  - `/v1` -> `http://127.0.0.1:3000`
  - optionally `/health` -> `http://127.0.0.1:3000`
- Use native `fetch` with `credentials: 'include'`. Do not add Axios.
- Same-origin proxy keeps cookies and CSRF simple in development.

### 3.2 Origin alignment (required)

- `vite.config.ts` currently binds `127.0.0.1:5173`, while backend `APP_ORIGIN` defaults to `http://localhost:5173`.
- The CSRF guard checks the browser `Origin` header. `http://127.0.0.1:5173` and `http://localhost:5173` are different origins.
- In `backend/.env`, set:
  - `APP_ORIGIN=http://127.0.0.1:5173`
  - optionally `ALLOWED_ORIGINS=http://127.0.0.1:5173,http://localhost:5173`
- Document this in the frontend README. Do not hard-code the app origin in the frontend.

### 3.3 Production

- Preferred: serve the SPA and proxy `/v1` to the API under one origin. This keeps cookies first-party and avoids cross-site cookie rules.
- If the API stays on a subdomain, CORS must echo the exact app origin with credentials, and `SameSite=Lax` still works only for same-site subdomains.
- Never store tokens in `localStorage` or `sessionStorage`.

### 3.4 Libraries and tooling

Use maintained, Vue 3-compatible, tree-shakeable packages. Avoid overlapping UI kits; pick one component primitive library and build the rest from it.

| Area | Package | Purpose |
| --- | --- | --- |
| Editor | `@milkdown/kit`, `@milkdown/vue`, `@milkdown/theme-nord` | WYSIWYG Markdown editing |
| Markdown display | `marked`, `dompurify` | Render stored Markdown safely and cheaply |
| Styling | `tailwindcss`, `@tailwindcss/vite` | Utility-first styling with shared design tokens |
| Vue utilities | `@vueuse/core` | Debounce, visibility, clipboard, timers, focus |
| Accessible primitives | `reka-ui` | Dialogs, dropdowns, tabs, and popovers with focus management |
| Icons | `lucide-vue-next` | Small, consistent icon set |
| Toasts | `vue-sonner` | Non-blocking success/error feedback |
| Dates | `date-fns` | Relative and absolute timestamp formatting |
| Route progress | `nprogress` | Thin top loading bar during lazy route loads |
| List motion | `@formkit/auto-animate` | One-line add/remove transitions for lists |
| Validation | `zod` | Shared client-side form schemas and limits |

Install (exact versions resolved at implementation time):

```bash
npm install @milkdown/kit @milkdown/vue @milkdown/theme-nord marked dompurify \
  @vueuse/core reka-ui lucide-vue-next vue-sonner date-fns nprogress \
  @formkit/auto-animate zod
npm install -D tailwindcss @tailwindcss/vite @types/nprogress
```

Notes:

- Verify Milkdown and `reka-ui` versions against Vue 3.5 and Vite 8 before installing.
- Lazy-load Milkdown with `defineAsyncComponent` so the editor bundle does not load on read-only pages.
- Use `@vueuse/core` instead of custom event/timer code where it fits.
- Add `@types/nprogress` as a dev dependency; most other packages ship their own types.
- Do not add a second component library (Vuetify, Element Plus, PrimeVue, etc.).
- Keep Tailwind theme tokens in one place so color, spacing, and motion stay consistent.

### 3.5 Markdown WYSIWYG editor (Milkdown)

Milkdown is the chosen editor for every field whose backend value is Markdown source.

Apply to:

- Tree-hollow post body and comment body.
- Floating-bottle body and comment body.

Use a plain textarea only for short, non-Markdown fields such as report details, admin notification body, titles, tags, and usernames.

Editor component (`components/editor/MarkdownEditor.vue`):

- `v-model` is the serialized Markdown string; the parent sends it to the API unchanged.
- Props: `modelValue`, `minLength`, `maxLength`, `placeholder`, `disabled`, `autofocus`, `ariaLabel`.
- Emits: `update:modelValue` and `change`; debounce updates slightly and flush immediately on blur or submit.
- Features: CommonMark + GFM, toolbar (bold, italic, strikethrough, headings, bullet/ordered list, task list, blockquote, inline code, code block, table, link, horizontal rule), undo/redo, keyboard shortcuts, and an optional Markdown source toggle for power users.
- Disable image insertion and image paste. The backend does not support binary uploads or embedded media. Links are allowed; external resources are not embedded.
- Paste HTML as plain text, or sanitize it. Never allow raw HTML into stored Markdown.
- Character counter is computed from the serialized Markdown length, because the backend limits raw source characters. Block submit below the minimum or above the maximum, and show the remaining count.
- Provide a read-only mode for contexts that want editor-identical rendering. Normal read pages use `MarkdownBody.vue` for performance.
- Load the initial value once, then keep editor state local. Do not recreate the editor on each keystroke.
- Destroy the editor instance on unmount and when switching records.
- Map Milkdown theme CSS to the app's Tailwind tokens; ensure the editor matches the read view and dark mode.
- Toolbar buttons have accessible labels, are keyboard reachable, and show active state.
- Show editor loading and error states; fall back to a plain Markdown textarea if Milkdown fails to initialize.

Read-only rendering (`MarkdownBody.vue`):

- Render with `marked`, then sanitize with `DOMPurify` before `v-html`.
- Restrict allowed tags/attributes; force safe link attributes (`rel="noopener noreferrer"`, target handling).
- Never render raw HTML supplied by users.
- Keep visual styles aligned with the Milkdown editor.

---

## 4. Target file layout

```
frontend/src/
  api/
    client.ts          # fetch wrapper, error parsing, refresh-and-retry
    errors.ts          # ApiError, error-code helpers
    types.ts           # User, Post, Bottle, Notification, Admin, etc.
    auth.ts
    users.ts
    notifications.ts
    treeHollow.ts
    bottles.ts
    tags.ts
    reports.ts
    blocks.ts
    admin.ts
  stores/
    auth.ts
    notifications.ts
  router/
    index.ts
    guards.ts
  layouts/
    AppShell.vue
    AuthLayout.vue
    AdminLayout.vue
  views/
    HomeView.vue
    auth/LoginView.vue
    auth/RegisterView.vue
    auth/VerifyEmailView.vue
    auth/ForgotPasswordView.vue
    auth/ResetPasswordView.vue
    auth/AccountPendingView.vue
    treeHollow/TreeHollowListView.vue
    treeHollow/TreeHollowDetailView.vue
    treeHollow/TreeHollowEditorView.vue
    treeHollow/MyPostsView.vue
    bottles/BottleHubView.vue
    bottles/BottleDetailView.vue
    bottles/BottleEditorView.vue
    notifications/NotificationsView.vue
    settings/ProfileView.vue
    settings/BlocksView.vue
    admin/AdminHomeView.vue
    admin/AdminUsersView.vue
    admin/AdminUserDetailView.vue
    admin/AdminReportsView.vue
    admin/AdminReportDetailView.vue
    NotFoundView.vue
  components/
    AppNav.vue
    AppToaster.vue
    PaginationMore.vue
    MarkdownBody.vue
    TagInput.vue
    TagList.vue
    FormField.vue
    ErrorNotice.vue
    EmptyState.vue
    LoadingState.vue
    ConfirmDialog.vue
    ReportDialog.vue
    CommentNode.vue
    CommentComposer.vue
    BottleCard.vue
    PostCard.vue
    NotificationItem.vue
    UserBadge.vue
    editor/
      MarkdownEditor.vue
      milkdownConfig.ts
      editor.css
  directives/
    autoAnimate.ts
  composables/
    useCursorList.ts
    useSubmit.ts
    useDocumentTitle.ts
  utils/
    markdown.ts
    returnUrl.ts
    format.ts
  assets/
    theme.css          # Tailwind design tokens
    main.css           # Tailwind import and base styles
```

Delete unused scaffold components after the new shell is in place.

---

## 5. API layer

### 5.1 Client behavior (`api/client.ts`)

- Read base URL from `import.meta.env.VITE_API_BASE_URL ?? '/v1'`.
- Always send `credentials: 'include'`.
- Send `Content-Type: application/json` only when a body is present.
- Parse `204`/empty responses as `undefined`.
- On non-2xx, parse the standard error envelope and throw `ApiError` containing:
  - `status`, `code`, `message`, `details`, `retryAfter` (from `Retry-After` when present).
- Handle network failures with a generic user-facing error, not a crash.
- Provide helpers for query strings:
  - `limit`, `cursor`
  - repeatable `tag` via `URLSearchParams.append`
  - booleans as `true`/`false`

### 5.2 Refresh and retry

The access token is short-lived. Implement this centrally so pages do not repeat it:

1. For non-auth endpoints, if the response is `401 UNAUTHORIZED`:
   - Run one shared refresh promise (single-flight) so concurrent requests do not all refresh.
   - Call `POST /auth/refresh` with credentials.
   - On `204`, retry the original request once.
   - On failure, mark the session anonymous and let the router guard redirect.
2. Never refresh in response to `POST /auth/login`, `/auth/refresh`, or `/auth/logout`.
3. Never retry more than once per request.
4. Special handling: `403 ACCOUNT_PENDING_DELETION` clears local auth state and routes to the account-pending page.
5. Special handling: `403 EMAIL_NOT_VERIFIED` on login routes to the verification page.

### 5.3 Endpoint modules

Wrap every endpoint in a typed function. Keep request/response types in `api/types.ts` mirroring `plan/Api_list.md`.

- `auth.ts`: register, verification request/confirm, login, login select, refresh, logout, password reset request/confirm.
- `users.ts`: `me`, deletion request.
- `notifications.ts`: list, unread count, get, patch read, read-all, delete.
- `treeHollow.ts`: public list/detail/comments, create/patch/delete post, create/patch/delete comment, personalized feed, my posts, my post detail/comments.
- `bottles.ts`: create, pick, get, patch, delete, list/get comments, create/patch/delete comment, my bottles, commented bottles.
- `tags.ts`: list with `q`, cursor, limit.
- `reports.ts`: reasons, create report.
- `blocks.ts`: list, create, delete.
- `admin.ts`: users list/create, deletion request get/revert, delete admin, notifications create/list/get/patch/delete, reports list/get/patch, bans list/create/revoke.

---

## 6. Authentication and router guards

### 6.1 Auth store (`stores/auth.ts`)

State:

- `user: User | null`
- `status: 'unknown' | 'authenticated' | 'anonymous'`
- `bootstrapped: boolean`
- `pendingSelection: { selectionToken, accounts } | null`

Actions:

- `bootstrap()`: run once.
  - Fast path: call `GET /users/me`.
  - If `200`, authenticated. This also preserves dev-account sessions, which have no refresh token and cannot be refreshed.
  - If `401`, call `POST /auth/refresh`. On `204`, retry `GET /users/me`.
  - If refresh fails, set anonymous.
  - Reason for the fast path: `POST /auth/refresh` clears cookies on failure, so calling it first would log out a valid dev-account session.
- `login(account, password)`:
  - `200`: store user, authenticated.
  - `409 ACCOUNT_SELECTION_REQUIRED`: store `selectionToken` and `accounts`, return a distinct result so the login page can show an account-type selector.
  - other errors bubble up to the form.
- `selectAccount(accountType)`: call `/auth/login/select`, store user.
- `logout()`: call `/auth/logout`; always clear local state even if the request fails.
- `refresh()`: single-flight wrapper around `/auth/refresh`.
- `clearSession()`: used by guards and global error handling.
- `isAdmin`: true for `accountType === 'admin'` or `'dev'`.

Note: the dev account is access-token-only. It cannot use notification endpoints and must not create blog content. UI should show the error returned by the backend rather than hiding all controls, except that the notifications nav item can be hidden for `dev`.

### 6.2 Bootstrap timing

- In `main.ts`, await `auth.bootstrap()` once before mounting the app, or expose `ensureBootstrapped()` and await it in the first guard.
- This prevents a flash of "logged out" UI and prevents protected routes from redirecting before the session is restored.

### 6.3 Guards (`router/guards.ts`)

Route meta:

- `requiresAuth: true`
- `requiresAdmin: true`
- `guestOnly: true`
- `title?: string`

Guard logic:

1. Always await auth bootstrap if not done.
2. `guestOnly` route and authenticated: redirect to `/` (or a validated `redirect` query).
3. `requiresAuth` route and anonymous:
   - Redirect to `{ name: 'login', query: { redirect: to.fullPath } }`.
4. `requiresAdmin` and authenticated but not admin: redirect to home with a "not allowed" notice (or a 403 view).
5. Public routes never redirect an anonymous visitor.
6. Set `document.title` from meta.

### 6.4 Return URL safety (`utils/returnUrl.ts`)

- Accept only an internal relative path:
  - starts with `/`
  - does not start with `//` or `/\`
  - resolves within this app via `router.resolve`
- Ignore external URLs, protocols, and malformed values. Fall back to `/`.

### 6.5 Session expiry during use

- The API client refreshes once on `401` and retries.
- If refresh fails:
  - Public pages continue as anonymous.
  - Protected pages redirect to login, preserving the current path as `redirect`.
- Avoid redirect loops by never redirecting from the login page itself.

### 6.6 Account lifecycle states

- `ACCOUNT_PENDING_DELETION`: dedicated view explaining the account is scheduled for deletion and login is disabled. Clear local state.
- `EMAIL_NOT_VERIFIED` on login: route to verification view with the email pre-filled.
- Banned account (`ACCOUNT_BANNED` on writes): show an inline error on the editor; do not break reading or deletion of own content.
- Dev account: admin-level maintenance only. It cannot use notifications, blocks, picks, reports, or create content.

---

## 7. Routes

Access abbreviations: `public`, `auth`, `admin`.

| Path | Name | Access | Purpose |
| --- | --- | --- | --- |
| `/` | home | public | Landing page and links |
| `/about` | about | public | Project info |
| `/login` | login | guestOnly | Login + account-type selection |
| `/register` | register | guestOnly | Registration |
| `/verify-email` | verify-email | public | Email verification request/confirm |
| `/forgot-password` | forgot-password | public | Request reset code |
| `/reset-password` | reset-password | public | Confirm reset |
| `/account-pending` | account-pending | public | Pending-deletion explanation |
| `/tree-hollow` | tree-hollow | public | Feed/search/tag filter |
| `/tree-hollow/new` | tree-hollow-new | auth | Create post |
| `/tree-hollow/:postId` | tree-hollow-detail | public | Post + nested comments |
| `/tree-hollow/:postId/edit` | tree-hollow-edit | auth | Edit own post |
| `/me/posts` | my-posts | auth | Own public + private posts |
| `/me/posts/:postId` | my-post-detail | auth | Own private post and its comments |
| `/bottles` | bottles | auth | Pickup + my bottles + commented tabs |
| `/bottles/new` | bottle-new | auth | Create bottle |
| `/bottles/:bottleId` | bottle-detail | auth | Bottle and flat comments |
| `/bottles/:bottleId/edit` | bottle-edit | auth | Edit own bottle |
| `/notifications` | notifications | auth | Notification list |
| `/settings/profile` | profile | auth | Account info + deletion request |
| `/settings/blocks` | blocks | auth | Block management |
| `/admin` | admin-home | admin | Admin landing |
| `/admin/users` | admin-users | admin | User administration |
| `/admin/users/:userId` | admin-user-detail | admin | Notifications, bans, deletion request |
| `/admin/reports` | admin-reports | admin | Report queue |
| `/admin/reports/:reportId` | admin-report-detail | admin | Report detail and actions |
| `/:pathMatch(.*)*` | not-found | public | 404 |

Layouts:

- `AppShell`: public/authenticated header with nav, unread count, logout.
- `AuthLayout`: centered small card for auth forms.
- `AdminLayout`: secondary nav for admin sections.
- Nested routes under the shell keep the header consistent.

---

## 8. Pages and feature requirements

### 8.1 Home and About

- Content-first landing: project name, one-sentence description, links to Tree Hollow, Bottles (if authenticated, otherwise login), Login/Register.
- Optional subtle entrance motion and a restrained accent treatment; no autoplaying or looping decoration.

### 8.2 Login, register, verification, password reset

Login:

- Fields: account (email or username), password.
- Submit disabled while pending.
- Error mapping:
  - `INVALID_CREDENTIALS`: "Incorrect account or password."
  - `EMAIL_NOT_VERIFIED`: link to verification with email prefilled.
  - `ACCOUNT_PENDING_DELETION`: link to account-pending view.
  - `429`: show retry-after seconds.
- On `ACCOUNT_SELECTION_REQUIRED`, replace the form with a selector listing the returned account types (`regular`, `admin`, `dev`) and a confirm button. Keep the selection token in memory only.
- After success, navigate to the validated `redirect` query or `/`.

Register:

- Fields: email, password, optional username.
- Client-side hints for the 12–128 password policy and optional username rules (3–100, letters/digits/`_`/`-`, no `@`).
- `201`: show the verification screen with the email. Backend sends the code.
- Handle `USERNAME_TAKEN`, `EMAIL_TAKEN`, `VALIDATION_ERROR`.

Verify email:

- Fields: email, 6-digit code.
- Buttons: confirm, resend (`POST /auth/email-verification/request`).
- Respect resend cooldown and `429`.
- On `204`, redirect to login with the email prefilled.
- Invalid/expired code: inline message.

Forgot password:

- Email field, always show the same confirmation text after submit.

Reset password:

- Email, code, new password.
- On `204`, redirect to login with a success notice.

### 8.3 Tree Hollow

List (`/tree-hollow`):

- Search input `q` (debounced, or submit button to keep it simple).
- Tag filter using `/tags?q=`; multiple selected tags use AND semantics. Repeat `tag` in the query string.
- Feed source:
  - Anonymous: `GET /tree-hollow/posts`.
  - Authenticated: optionally `GET /users/me/tree-hollow/feed` so user blocks apply. Expose a small toggle "Apply my blocks"; default on when logged in.
- Cursor pagination with "Load more".
- Post cards show title (if non-null), excerpt, tags, author nickname ("Deleted author" when null), timestamps.
- Empty and error states.
- "New post" button for authenticated users.

Create/edit post:

- Fields: optional title (1–250), body (10–1000) using the Milkdown WYSIWYG editor (3.5), visibility (`public`/`private`), tags (0–15).
- The editor serializes to Markdown; the character counter uses that serialized string and matches the backend limit.
- Tag input supports selecting existing tags and creating new names; enforce 1–50 chars and no duplicates.
- On success go to the detail page (public) or my-posts page (private).
- Edit loads from `GET /users/me/tree-hollow/posts/{postId}` so private posts work. `PATCH` only changed fields.
- Delete with confirmation from the detail page.

Detail (`/tree-hollow/:postId`):

- Load post and comments. For a private own post, use the `/users/me/tree-hollow/...` endpoints.
- Render Markdown safely.
- Nested comments via recursive `CommentNode`, using `replies`.
- Top-level comments show reaction label. Replies never allow a reaction label.
- Reply composer per comment. One top-level composer for new comments. Both use the Milkdown WYSIWYG editor with the 1–1000 limit.
- Edit/delete own comments; delete own post. Comment editing also uses the WYSIWYG editor.
- Deleted placeholder comments render "Comment deleted" with no author/body but keep children.
- Report button on posts/comments not authored by the current user.
- Author nickname is the only identity shown.

My posts (`/me/posts`):

- List public and private posts with visibility filter.
- Open, edit, delete.
- Private post detail and comments use owner endpoints.

### 8.4 Floating Bottle

Hub (`/bottles`):

- Tabs: "Pick a bottle", "My bottles", "Commented".
- Pick tab:
  - Filter: `all`, `not_commented`, `commented`.
  - "Pick a bottle" button calls `POST /bottles/pick`.
  - `204`: empty state ("No bottle available right now").
  - `200`: show `BottleCard`; show `remainingPickups`; `countedTowardLimit` note when false (full bottle).
  - Handle `429 BOTTLE_PICKUP_LIMIT_REACHED` with retry-after.
- My bottles: `GET /users/me/bottles`.
- Commented: `GET /users/me/bottles/commented`.
- All lists use cursor pagination.
- "Create bottle" button.

Create/edit bottle:

- Body (10–1000) using the Milkdown WYSIWYG editor (3.5), tags (0–15 shared tags), `openFor` option `1d`, `7d` (default), `30d`, `90d`.
- Create: handle `429 BOTTLE_CREATION_LIMIT_REACHED`.
- Edit: `PATCH` any subset; show `editsRemaining`; handle `409 BOTTLE_EDIT_LIMIT_REACHED`.
- Note that every edit, including changing `openFor`, consumes an edit.

Detail (`/bottles/:bottleId`):

- Load bottle and flat comments.
- Show open/closed/full state, `commentCount`, tags, no author identity.
- Comment composer:
  - Uses the Milkdown WYSIWYG editor with the 1–1000 limit.
  - Allowed only when open and not full.
  - `hasCommented` disables the composer with "You already commented on this bottle."
  - Handle `BOTTLE_CLOSED`, `BOTTLE_FULL`, `BOTTLE_ALREADY_COMMENTED`.
- Own comment shows edit/delete controls (`isOwn`).
- Own bottle shows edit/delete controls. Delete hides it and its comments.
- Closed bottles remain viewable for the author and prior commenters.
- Report bottle/comment if not own.

### 8.5 Notifications

- List with `unreadOnly` toggle and cursor pagination.
- Item shows type, priority, title (optional), body, created time, read state.
- Actions: mark read/unread (`PATCH /notifications/{id}`), delete (soft), mark all read (`POST /notifications/read-all`).
- App nav shows unread count from `GET /notifications/unread-count`.
- Refresh the count after login, after read actions, and when the notifications view opens. Optional: a visibility-aware 60-second poll; keep it small and stop when the tab is hidden.
- Dev account: hide the notifications nav item; endpoints return `FORBIDDEN`.

### 8.6 Profile and settings

Profile:

- Show username, email (owner only), email verified, account type, created date.
- Logout button.
- Account deletion section (regular accounts only):
  - Choice: keep posts (`keepPosts: true`) or delete posts (`keepPosts: false`).
  - Strong confirmation dialog explaining the 7-day permanent deletion and immediate account stall.
  - On `201`, show the pending state and sign out. On `409`, show "Deletion already requested."
  - Admin accounts: hide the self-service deletion form.

Blocks:

- List blocked usernames and blocked time.
- Add block by username; handle `USER_NOT_FOUND`, `CANNOT_BLOCK_SELF`.
- Remove block.
- Cursor pagination.

### 8.7 Reports

`ReportDialog`:

- Fetch reasons from `GET /report-reasons` when opened.
- Select reason, optional details (max 2000, plain textarea; not Markdown).
- Submit `POST /reports` with `targetType` and `targetId`.
- Handle `ALREADY_REPORTED`, `CANNOT_REPORT_SELF`, `TARGET_NOT_FOUND`.
- Reporter identity is never shown anywhere.

### 8.8 Admin

Use plain tables, filters, and forms. No charts or dashboards.

Users:

- List with `q`, `accountType`, pagination.
- Create admin account.
- Delete another admin (confirm; handle `CANNOT_DELETE_SELF`).
- View a user's deletion request and revert it.

User detail:

- Send `admin_message` notification (title, body, priority).
- List the user's notifications with filters, include-deleted toggle, mark read, delete.
- List bans (active-only toggle), create ban with reason/optional expiry, revoke ban.

Reports:

- List with `status` and `targetType` filters.
- Detail shows target content, reason, details, target author ID when available.
- Actions:
  - `dismiss`
  - `delete_content`
  - `ban_author` with optional `banExpiresAt` and `banReason`
- Handle `REPORT_ALREADY_HANDLED`, `TARGET_HAS_NO_AUTHOR`, `ALREADY_BANNED`, `CANNOT_BAN_SELF`.
- Dev account actions are allowed but store no acting user.

Admin route access: `accountType` is `admin` or `dev`.

---

## 9. UI and design baseline

### 9.1 Styling stack

- Tailwind CSS v4 with `@tailwindcss/vite`. Configure design tokens once in `assets/theme.css` (`@theme`) and use utility classes in components.
- Use `reka-ui` for accessible dialogs, dropdowns, tabs, and popovers.
- Icons from `lucide-vue-next`; keep sizes and stroke consistent.
- Toasts via `vue-sonner` for success/error feedback after mutations.
- Typography: system font stack. No web fonts.
- Max content width around 960–1100px; forms narrower; single column on narrow screens.
- Tables scroll horizontally on small screens.

### 9.2 Color and visual hierarchy

- Coherent palette with one primary accent, neutral surfaces, and semantic success/warning/danger colors.
- Color may establish hierarchy, highlight navigation, mark status, and distinguish content types. Avoid random multi-color usage.
- Subtle gradients, shadows, and surface elevation are allowed when they clarify grouping or focus.
- Optional dark theme through the same tokens and `prefers-color-scheme`; verify contrast in both themes.
- Maintain WCAG AA contrast for text and controls.

### 9.3 Motion and feedback

- Short transitions (roughly 120–250ms) for hover, focus, expand/collapse, dialogs, and list add/remove.
- `@formkit/auto-animate` for feed, comment, and notification list transitions.
- `nprogress` for lazy route loading.
- Optional route/view transition with the View Transitions API, guarded by `prefers-reduced-motion`.
- Skeleton or subtle loading states for lists and editor initialization.
- No autoplaying, looping, or attention-seeking animation. Respect `prefers-reduced-motion` everywhere.
- Disabled buttons during submission; inline field errors; non-blocking toast for successful mutations.

### 9.4 Markdown presentation

- WYSIWYG editing with Milkdown (3.5).
- Read-only posts and comments render with `marked` + `DOMPurify`; never render raw user HTML.
- Keep editor and read-view typography, spacing, code blocks, quotes, and links visually consistent.
- Links open safely with `rel="noopener noreferrer"`; external resources are not embedded.

### 9.5 Interaction quality

- Every interactive element has a visible focus ring and a keyboard path.
- Dialogs trap focus and restore it on close (`reka-ui`).
- Show character counters for length-limited fields, including the serialized Markdown count.
- Show `Retry-After` seconds on `429` and disable retry until it elapses.
- Loading, empty, and error states on every data page.
- Content-first layout; decoration must never compete with reading.

---

## 10. State and data handling

- `auth` store: session and user only.
- `notifications` store: unread count and lightweight refresh action.
- Page data stays local to the view or composable. Do not create a global store per domain.
- `useCursorList`:
  - Holds `items`, `nextCursor`, `loading`, `error`.
  - `load(reset = false)` calls a provided fetcher with the current cursor.
  - Appends items; resets on filter changes.
- `useSubmit`:
  - Tracks pending/error state for forms.
  - Maps `ApiError` to a user message and optionally field details.
- Cancel or ignore stale search responses when the query changes.
- Markdown editors own their ProseMirror state; emit serialized Markdown to the parent on change and avoid recreating the editor on every update. Reset or replace the editor only when switching records.

---

## 11. Error handling rules

- Parse `error.code` first, fall back to `error.message`, then a generic message.
- Map validation details to fields when `details` is an array of `{ field, issue }`.
- `401`: handled by the API client refresh flow.
- `403 ACCOUNT_PENDING_DELETION`: clear session, route to `/account-pending`.
- `403 ACCOUNT_BANNED`: inline editor error.
- `403 FORBIDDEN`: generic "You are not allowed to do this."
- `403 CSRF_REJECTED`: developer-facing configuration error; show a generic failure and log the detail in development.
- `404` resource codes: friendly not-found state.
- `409` workflow codes: specific inline messages.
- `422`: field-level errors where possible.
- `429`: show retry-after; disable resubmission temporarily.
- `500`: generic error with a retry action.
- Do not display raw server stack traces or internal details.

---

## 12. Testing and verification

Commands from `frontend/`:

- `npm run type-check`
- `npm run lint`
- `npm run test:unit`
- `npm run test:e2e` (real Milkdown typing and serialization)
- `npm run build`

Unit tests:

- API client:
  - parses the error envelope
  - sends credentials
  - refreshes once on 401 and retries
  - coalesces concurrent refreshes
  - does not retry loops
  - maps `Retry-After`
- Auth store:
  - bootstrap fast path
  - refresh fallback
  - login success, selection-required, and error cases
  - logout clears state even when the request fails
- Router guards:
  - anonymous protected route redirects with a validated `redirect`
  - authenticated guest route redirects
  - admin guard
  - external `redirect` is rejected
- Query serialization:
  - repeated `tag`
  - booleans
  - cursor/limit
- Markdown:
  - sanitizes script/HTML
  - renders common GFM constructs safely
- Markdown editor:
  - serializes WYSIWYG input to Markdown
  - enforces min/max length on serialized source
  - emits the same string the API receives
  - falls back to a textarea when initialization fails
  - unit tests mock Milkdown; use Playwright for real typing and serialization
- Components:
  - login form pending state and error mapping
  - report dialog reason selection
  - comment tree recursion and deleted placeholder

Manual verification against the backend:

1. Start PostgreSQL and backend; run migrations and quota/rate settings as needed.
2. Start the frontend with the Vite proxy and matching origin.
3. Register -> verify -> login -> refresh page (session persists) -> logout.
4. Login with an account that triggers account-type selection.
5. Access a protected route while anonymous -> login -> return to the original relative URL.
6. Expire/clear the access token (or shorten TTL) -> next request refreshes transparently.
7. Tree hollow: search, tag AND filtering, create public/private post in the WYSIWYG editor (verify Markdown round-trip), nested replies, reaction label on top level, edit, delete, comment placeholder, report.
8. Bottles: create, pick, quota exhausting, full/closed states, one comment per bottle, edit limit, own/closed visibility.
9. Notifications: badge count, unread filter, mark read/unread, read-all, delete.
10. Blocks: add/remove, feed excludes blocked authors, pickup excludes blocked authors.
11. Deletion request: pending state, login blocked, admin revert.
12. Admin: users, reports actions, bans, admin notifications.
13. Mobile-width layout, keyboard navigation, dialog focus trapping, and toast feedback.
14. Reduced-motion mode disables non-essential transitions and the route progress animation.

---

## 13. Implementation phases

### Phase 1: Foundation

- Vite proxy and env typing.
- Tailwind v4, design tokens, base layout, `reka-ui`, icons, toasts, and route progress.
- `api/client.ts`, `ApiError`, shared types.
- Auth store, bootstrap, guards, return-URL utility.
- `AppShell`, `AuthLayout`, nav, 404.
- Login/register/verify/reset/account-pending pages.

Exit: session bootstrap, login redirect, guards, auth flows, and the design system work.

### Phase 2: Markdown editor foundation

- `MarkdownBody.vue` with `marked` + `DOMPurify`.
- `MarkdownEditor.vue` with Milkdown, toolbar, limits, character counter, fallback, and lazy loading.
- Editor theme aligned with app tokens and dark mode.
- Unit tests for serialization, limits, sanitization, and fallback.

Exit: any page can accept and render Markdown safely with a WYSIWYG editor.

### Phase 3: Tree Hollow

- Post list, search, tag filter, pagination.
- Post detail and recursive comments.
- Create/edit/delete post and comments using the WYSIWYG editor.
- My posts and private posts.
- Reports dialog.

Exit: full tree-hollow feature parity.

### Phase 4: Floating Bottle

- Hub tabs, pickup, quota states.
- Create/edit/delete bottles using the WYSIWYG editor.
- Detail, flat comments, ownership actions, closed/full states.
- My/commented lists.

Exit: full bottle feature parity.

### Phase 5: Notifications, profile, blocks

- Notifications list and unread badge.
- Profile and deletion request.
- Block management.
- Global error handling polish.

Exit: remaining user-facing backend features are reachable.

### Phase 6: Admin

- Admin users, user detail, notifications, bans.
- Reports queue and actions.
- Admin guards and layouts.

Exit: all admin endpoints are usable.

### Phase 7: Hardening

- Unit tests, type-check, lint, production build.
- Manual end-to-end pass.
- Remove scaffold files and dead code.
- README with setup, origin/proxy requirements, and scripts.

---

## 14. Acceptance criteria

- Anonymous users can read public tree-hollow content and reach login/register.
- Protected routes never render for anonymous users and redirect back correctly after login.
- Access-token expiry is transparent through a single refresh-and-retry, with no refresh storms.
- Dev-account sessions survive a page reload despite having no refresh token.
- Logout always clears local state.
- Every backend endpoint has a reachable UI path, including admin, reports, blocks, and deletion requests.
- All list pages paginate and all forms enforce documented limits client-side as a convenience, with server validation still authoritative.
- User Markdown is authored in the Milkdown WYSIWYG editor and serialized to the exact source sent to the API.
- All rendered Markdown is sanitized; raw HTML and image embeds are not allowed.
- The WYSIWYG editor falls back to a plain Markdown textarea if initialization fails.
- The UI is functional, readable, keyboard accessible, and visually coherent. Color and motion enhance hierarchy and feedback without distracting from content.
- `prefers-reduced-motion` is respected.
- `npm run type-check`, `npm run lint`, `npm run test:unit`, and `npm run build` pass.

---

## 15. Risks and edge cases

- **Origin mismatch**: the most likely local failure for POST/PATCH/DELETE is `403 CSRF_REJECTED` caused by `127.0.0.1` vs `localhost`. Fix via backend origin env and document it.
- **Refresh on failure clears cookies**: bootstrap must try `GET /users/me` first, otherwise a valid dev session is destroyed.
- **Concurrent 401s**: use one shared refresh promise and retry once.
- **Public endpoints ignore cookies**: use `/users/me/tree-hollow/feed` when block filtering is desired.
- **Private posts**: only owner endpoints can read them; do not use public detail URLs for private posts.
- **Comment placeholders**: deleted comments with descendants have null body/author and must still render children.
- **Cursor pagination**: never assume numeric pages; always follow `nextCursor` until null.
- **Quota and rate limits**: surface `Retry-After` and avoid retry loops.
- **Bottle edit limit**: show remaining edits and disable the form at zero.
- **One comment per bottle**: `hasCommented` stays true after soft deletion.
- **Closed/full bottles**: disable new comments; keep author/commenter read access.
- **Admin self-actions**: handle `CANNOT_DELETE_SELF` and `CANNOT_BAN_SELF`.
- **Dev account**: no notifications, blocks, picks, reports, or content creation; it is admin-only maintenance.
- **XSS**: sanitize all rendered Markdown, never use `v-html` without DOMPurify; sanitize or strip pasted HTML and disable image paste.
- **Editor bundle size**: Milkdown and ProseMirror are sizeable; lazy-load the editor and code-split editor routes.
- **Markdown round-trip**: Milkdown normalizes source (list markers, spacing, escaping). Count and validate characters on the serialized Markdown, not on the ProseMirror state.
- **Editor theme conflicts**: scope editor CSS and map it to app tokens; verify light/dark and read-view parity.
- **Paste behavior**: pasted rich HTML can inject markup; convert it to plain text or sanitize before insertion.
- **Editor lifecycle**: destroy and recreate on record switch, not on every keystroke; avoid leaks and stale content.
- **Motion accessibility**: keep every animation optional under `prefers-reduced-motion`; never use motion as the only feedback.
- **Cookies in production**: prefer same-origin proxying; cross-site cookies require `SameSite=None` and a CSRF strategy, which the backend docs only conditionally allow.

---

## 16. Out of scope

- AI-assisted chat UI (no backend endpoints, feature not planned).
- Binary image, audio, or video upload; embedded media. External images are not inserted into Markdown.
- Raw HTML authoring.
- Collaborative or multiplayer editing, in-editor comments/annotations, and AI-assisted writing.
- Heavy decorative theming, autoplaying animations, and charts.
- A user-facing theme picker; only light with an optional `prefers-color-scheme` dark variant.
- Offline support and service workers.
- Optimistic updates; simple refetch after mutations is sufficient for v1.
