# Psychology Club — Frontend

Vue 3 + TypeScript + Vite single-page app for the Psychology Club backend. It covers
authentication, Tree Hollow, Floating Bottles, notifications, profile/blocks, reports, and
administration.

## Requirements

- Node.js `^22.18 || >=24.12`
- [pnpm](https://pnpm.io/) (the repository uses pnpm)
- The backend running at `http://127.0.0.1:3000`
- PostgreSQL (for the backend)

## Setup

```bash
cd frontend
pnpm install
cp .env.example .env
```

`.env`:

```dotenv
VITE_API_BASE_URL=/v1
```

The default `/v1` is a same-origin path served by the Vite dev proxy. Requests go to the
frontend origin, and Vite forwards them to the backend:

| Path      | Target                  |
| --------- | ----------------------- |
| `/v1/*`   | `http://127.0.0.1:3000` |
| `/health` | `http://127.0.0.1:3000` |

### Critical: origin alignment (CSRF)

Vite binds to `127.0.0.1:5173`. The backend's CSRF guard checks the browser `Origin` header
against an exact allowlist. `http://127.0.0.1:5173` and `http://localhost:5173` are different
origins.

In `backend/.env`, allow the dev origin:

```dotenv
APP_ORIGIN=http://localhost:5173
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Without this, every `POST`, `PATCH`, and `DELETE` returns `403 CSRF_REJECTED`. Do not hard-code
the app origin in the frontend.

Start the backend first, then:

```bash
pnpm dev
```

Open `http://127.0.0.1:5173`.

## Scripts

| Script               | Purpose                                             |
| -------------------- | --------------------------------------------------- |
| `pnpm dev`           | Vite dev server with `/v1` proxy                    |
| `pnpm type-check`    | `vue-tsc` type checking                             |
| `pnpm lint`          | oxlint + ESLint                                     |
| `pnpm test:unit`     | Vitest unit tests                                   |
| `pnpm test:e2e`      | Playwright tests (starts the dev server)            |
| `pnpm build`         | Type-check and production build                     |
| `pnpm preview`       | Preview the production build                        |
| `pnpm format`        | Prettier for `src/`                                 |

## Testing

```bash
pnpm exec playwright install chromium   # one-time browser download
pnpm test:unit -- --run                 # Vitest, single run
pnpm test:e2e                           # Playwright (starts Vite automatically)
```

- Unit tests cover the API client (refresh single-flight, error parsing, retry-after),
  the auth store bootstrap order, router guards, return-URL validation, Markdown
  sanitization, the editor fallback, and comment recursion.
- Playwright specs exercise the real Milkdown editor (typing, bold, serialization into the
  create payload), login redirect, and account-type selection. API calls are mocked in the
  browser, so these tests do not need the backend running.
- Manual end-to-end checks against the real backend still require the origin alignment
  described above.

## Authentication model

- Sessions are cookie-based (`access_token`, `refresh_token`, both `HttpOnly`). Frontend code
  never sees tokens.
- **Bootstrap order is load-bearing:** call `GET /users/me` first; only on `401` call
  `POST /auth/refresh` and retry. A failed refresh clears cookies, so refreshing first would log
  out valid dev-account sessions.
- The API client (`src/api/client.ts`) performs a single-flight refresh and retries a request
  exactly once. Auth endpoints never trigger a refresh.
- Post-login redirects accept only internal relative paths (`src/utils/returnUrl.ts`).

## Markdown

- Authoring uses Milkdown (lazy-loaded). Every post, bottle, and comment body is stored as
  Markdown source.
- Character limits are computed on the serialized Markdown, matching the backend's raw-source
  limits.
- Read-only rendering uses `marked` + `DOMPurify`; raw HTML and images are not rendered.
- If the rich editor cannot load, the editor falls back to a plain Markdown textarea.

## Project layout

```
src/
  api/          fetch client, typed endpoint modules, error mapping
  stores/       auth session + notification badge
  router/       routes and guards
  layouts/      AppShell, AuthLayout, AdminLayout
  views/        route-level pages (auth, treeHollow, bottles, admin, settings)
  components/   shared UI, comments, cards, dialogs
  components/editor/  Milkdown editor + sanitized Markdown renderer helpers
  composables/  useCursorList, useSubmit, useDocumentTitle
  utils/        markdown, return URL validation, formatting
  assets/       Tailwind entry + design tokens
```

## Production

Prefer serving the SPA and proxying `/v1` to the API under one origin. This keeps cookies
first-party and avoids cross-site cookie rules. If the API is on a subdomain, CORS must echo the
exact app origin with credentials. Never store tokens in `localStorage` or `sessionStorage`.

## Notes

- Lists use opaque cursor pagination (`items` + `nextCursor`); there are no numeric pages.
- The dev account is maintenance-only: notifications, blocks, pickups, reports, and content
  creation are rejected by the backend. The notifications nav item is hidden for `dev`.
- AI-assisted chat is intentionally not implemented (no backend endpoints).
