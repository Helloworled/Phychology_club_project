# API list

The REST API contract is defined in [openapi.yaml](./openapi.yaml) (OpenAPI 3.1). That file is the source of truth for endpoints, request and response schemas, query parameters, authentication, status codes, error codes, conventions, and behavioral notes.

## Quick reference

- **Base URL:** `https://api.<APP_DOMAIN>/v1`; health check is `GET /health` at the server root.
- **Auth:** cookie-based (`access_token`, `refresh_token`); see the Cookie authentication section in the `info.description` of `openapi.yaml`.
- **Errors:** `{ "error": { "code", "message", "details?" } }`; codes and meanings are documented in `openapi.yaml`.
- **Pagination:** `?cursor=<opaque>&limit=<n>` returning `{ "items": [...], "nextCursor": "..." }`.

## Working with the spec

- **Backend:** implement routes against `openapi.yaml`; keep request validation and behavior consistent with the schemas and descriptions.
- **Frontend:** consume `openapi.yaml` for types, validation limits, and mock servers (for example Prism or MSW handlers).
- **Contract changes:** edit `openapi.yaml` first in a PR reviewed by both teams; update code afterward.

## Validation

Validate the spec with Redocly from the backend directory (or with any OpenAPI 3.1 validator):

```bash
cd backend
pnpm dlx --package=@redocly/cli redocly lint ../plan/openapi.yaml
```
