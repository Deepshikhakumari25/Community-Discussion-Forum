# Gather — Community Discussion Forum

Gather is a pnpm-workspace monorepo for a community discussion product. It contains a responsive Next.js web client, a NestJS REST API backed by PostgreSQL/Prisma, and a separate Socket.IO service for authenticated, persisted room chat.

> **Implementation status:** the core forum, authentication, moderation, notifications, chat, role administration, optional Meilisearch, daily digest scheduling, private S3-compatible upload flow, webhook delivery, password recovery, and safe Markdown rendering are implemented. The additive migration is applied locally. Jest passed 9 suites / 25 tests, and one real-app Playwright workflow passed registration, login, forum mutations, search/index synchronization, notifications, public and direct chat persistence, and moderation denial. Meilisearch reconciliation indexed five existing posts and matched a real post. SMTP is not configured and MinIO image retrieval failed, so email and object transfer are not verified. See the testing notes for details.

## What this project is for

Online communities often have to split conversations between forum software and chat. Gather is intended to give smaller communities a single place for durable discussions and immediate conversations, while emphasizing readable threads, thoughtful moderation, and member privacy.

## Implemented features

- Email/password registration and login, bcrypt password hashes, short-lived JWT access tokens, hashed refresh-token storage, and single-use refresh-token rotation.
- Public, paginated post feed, PostgreSQL text filtering, categories, tags, post detail, create/edit/soft-delete, threaded comments, one vote per member/post, and bookmarks.
- Public channels and two-member private DM creation by username.
- Authenticated Socket.IO connections, Redis adapter support, presence, typing events, membership-checked room join/history/send, PostgreSQL message persistence, and DM notification records.
- Notification history, unread counts, mark-one/read-all actions, reply/mention notices, duplicate-report protection, moderator report queue, and approve/reject decisions.
- Admin user listing and role changes, including protection against self-role changes and demoting the last active administrator; system announcements create in-app notifications.
- A one-time CLI bootstrap promotes an existing active user to the first administrator only when no active administrator exists.
- Optional Meilisearch post indexing/search with PostgreSQL fallback, plus a BullMQ worker for timezone-aware 9 AM daily digests.
- Admin-triggered Meilisearch reconciliation/backfill; the operation only changes the search index, not PostgreSQL rows.
- Authenticated uploads with MIME sniffing, size limits, generated object keys, private S3-compatible storage, and short-lived owner/moderator signed download URLs.
- Owner-scoped webhook subscriptions with encrypted secrets, HTTPS/public-address validation, DNS pinning at delivery, HMAC signatures, persisted delivery history, and BullMQ retries.
- Rate-limited account recovery endpoints and token-fragment reset UI. Delivery requires SMTP configuration.
- GFM Markdown rendering with raw HTML disabled and unsafe link schemes rejected.
- Profile settings/public profile views, responsive landing, registration, login, feed/search, post create/edit/detail, bookmarks, notifications, moderator queue, and chat screens connected to the API.
- PWA manifest and service worker with a tiny public offline fallback only; API and socket responses are not cached.
- Prisma models for users, refresh tokens, categories/tags, posts/comments/votes, rooms/members/messages, notifications, reports, bookmarks, and webhooks.
- Dockerfiles and Compose definitions for PostgreSQL, Redis, Meilisearch, MinIO, API, web, and WebSocket services.

## Technology

| Area | Stack |
|---|---|
| Web | Next.js 14 App Router, React, TypeScript, Tailwind CSS |
| API | NestJS, TypeScript, DTO validation, Helmet, rate limiting |
| Data | PostgreSQL 16, Prisma |
| Real time | Socket.IO, Redis adapter |
| Search / object storage | Meilisearch post indexing/search and reconciliation; MinIO-compatible private uploads with signed URLs |
| Workspace | pnpm 9 |
| Tests | Jest service and HTTP-boundary tests; Playwright real-runtime suite added, execution depends on browser/runtime availability |

## Repository layout

```text
apps/
  api/                 NestJS API, Prisma schema/seed, digest/webhook workers, and tests
  web/                 Next.js application, recovery UI, and safe Markdown renderer
  ws/                  Socket.IO server with Redis adapter
packages/
  shared/              Shared types and generated Prisma client export
infra/
  docker-compose.yml   Local supporting services and app containers
docs/
  ARCHITECTURE.md
  API_DOCUMENTATION.md
  DATABASE_DESIGN.md
  TESTING.md
e2e/                   Playwright browser workflows
screenshots/           Captured pages from the running local application
```

## Prerequisites

- Node.js 20.11 or newer (Node 22 LTS recommended)
- pnpm 9 (`corepack enable` or `corepack pnpm`)
- Docker Desktop with Compose v2 for containerized PostgreSQL/Redis
- PostgreSQL 16 and Redis 7 if not using Compose

The verified environment used Node.js 22 and pnpm 9. PostgreSQL, Redis, and Meilisearch were run with Docker Compose; migrations and seed data were applied to the configured local database. Do not point development or tests at a production database.

## Local development

From the repository root in PowerShell:

```powershell
corepack enable
corepack prepare pnpm@9.15.4 --activate
Copy-Item .env.example .env
# Replace JWT_ACCESS_SECRET and JWT_REFRESH_SECRET with different random values
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

Start each application in a separate PowerShell terminal from the repository root:

```powershell
pnpm --filter @forum/api dev
pnpm --filter @forum/web dev
pnpm --filter @forum/ws dev
```

Or start API and frontend together with `pnpm dev`, then start chat with `pnpm dev:ws`. The API listens on `http://localhost:4000` under `/api`; the web client runs on `http://localhost:3000`; the WebSocket server listens on port `4100`. Set `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `WEB_ORIGIN`, and `REDIS_URL` in `.env`. Configure `MINIO_ENDPOINT`, optional `MINIO_PORT` (9000 for local MinIO), `MINIO_BUCKET`, `MINIO_ACCESS_KEY`, and `MINIO_SECRET_KEY` to enable uploads; the API uses private objects and returns 5-minute signed URLs. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `EMAIL_FROM`, and optional SMTP credentials to send recovery mail. Set a stable `WEBHOOK_ENCRYPTION_KEY` (at least 32 characters) to encrypt webhook secrets independently of JWT rotation; otherwise the refresh secret is used as a fallback. The WebSocket service uses the same database and access-token secret as the API.

The API and WebSocket services resolve `.env` three directories above their source/build directory, which points to the monorepo root in both watch mode (`src`) and compiled mode (`dist`). For Docker, required secrets are supplied as container environment variables and take precedence over `.env`.
If you change `POSTGRES_PASSWORD` in `.env`, update the password in `DATABASE_URL` to the same value so the local Prisma CLI connects to the Compose database.

After registering the intended first administrator, initialize the role once with `pnpm admin:bootstrap existing-user@example.test`. The command only promotes an existing active account and refuses to run when an active administrator already exists; it does not create users or print credentials.

For development, choose two distinct randomly generated secrets of at least 32 characters. Example generation command (PowerShell):

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

Never use `.env.example` values in a deployed environment.

### Selective Docker startup (16 GB RAM)

To keep resource use low, start only data dependencies and the API first:

```powershell
docker compose --env-file .env -f infra/docker-compose.yml up -d postgres redis
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm --filter @forum/api dev
```

Then start only the interface(s) you need:

```powershell
pnpm --filter @forum/web dev
# Optional, in another terminal:
pnpm --filter @forum/ws dev
```

Optional heavier services are profile-gated:

```powershell
docker compose --env-file .env -f infra/docker-compose.yml --profile search up -d meilisearch
docker compose --env-file .env -f infra/docker-compose.yml --profile storage up -d minio
```

The API uses Meilisearch when available and falls back to PostgreSQL search. New/updated posts are indexed; run `pnpm search:reconcile` to backfill existing active posts and remove stale index documents. This command does not change PostgreSQL records. MinIO is optional; the local storage image pull failed in this environment, so actual upload/download was not verified.

To run the application containers instead of local Node processes, first create `.env`, set both JWT secrets and `POSTGRES_PASSWORD`, then start only the required services:

```powershell
docker compose --env-file .env -f infra/docker-compose.yml up -d postgres redis
pnpm db:generate
pnpm db:migrate
pnpm db:seed
docker compose --env-file .env -f infra/docker-compose.yml up -d --build api web ws worker
```

Compose configuration was validated. PostgreSQL and Redis were started and confirmed healthy; Meilisearch was also started for search verification. Application containers have not been built or run as a Compose stack in this verification.

## API overview

All routes are prefixed with `/api`. Post feed/detail and categories are public. Other routes require `Authorization: Bearer <accessToken>`.

- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- `GET /posts?q=&category=&tag=&page=`, `GET /posts/:id`
- `POST /posts`, `PATCH /posts/:id`, `DELETE /posts/:id`
- `POST /posts/:id/comments`, `POST /posts/:id/votes/UP|DOWN`, `DELETE /posts/:id/votes`
- `POST /posts/:id/bookmark`, `GET /bookmarks`, `GET /categories`
- `GET /users/me`, `PATCH /users/me`, `GET /users/:username`
- `GET /admin/users`, `PATCH /admin/users/:id/role`, `POST /admin/announcements` (administrator only)
- `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`
- `POST /posts/:id/flags`, `POST /comments/:id/flags`, `GET /moderation/flags`, `PATCH /moderation/flags/:id`
- `GET /rooms`, `POST /rooms/:id/join`, `GET /rooms/:id/messages`, `POST /rooms/direct`
- `POST /auth/forgot-password`, `POST /auth/reset-password`
- `POST /uploads` (multipart field `file`), `GET /uploads/:id/url`
- `POST /webhooks`, `GET /webhooks`, `GET /webhooks/:id/deliveries`, `DELETE /webhooks/:id`
- `POST /admin/search/reconcile` (administrator only)

See [API documentation](docs/API_DOCUMENTATION.md) for request shapes and real-time events.

## Screenshots

These are captures from the running application, not mockups. Forum, search, chat, bookmarks, notifications, and administration screens were loaded against the local API and database. The sample showcase post, chat messages, and test accounts remain in the local development database.

| Screen | Capture |
|---|---|
| Landing page | [landing.png](screenshots/landing.png) |
| Login and registration | [login.png](screenshots/login.png), [registration.png](screenshots/registration.png) |
| Forum feed and post creation | [feed.png](screenshots/feed.png), [post-creation.png](screenshots/post-creation.png) |
| Post details and search | [post-details.png](screenshots/post-details.png), [search-results.png](screenshots/search-results.png) |
| Bookmarks and profile | [bookmarks.png](screenshots/bookmarks.png), [profile.png](screenshots/profile.png) |
| Public chat and direct messages | [chat.png](screenshots/chat.png), [direct-messages.png](screenshots/direct-messages.png) |
| Notifications and moderation | [notifications.png](screenshots/notifications.png), [moderation.png](screenshots/moderation.png) |
| Administration | [admin-dashboard.png](screenshots/admin-dashboard.png) |

## Database and migrations

The Prisma schema is in `apps/api/prisma/schema.prisma`. It includes foreign keys, delete behavior, timestamps, unique vote/bookmark/membership constraints, query indexes, and the `DailyDigest` idempotency model. The initial migration and additive daily-digest migration are checked in under `apps/api/prisma/migrations/`; both have been applied to the local PostgreSQL database without resetting it. Prisma Client generation and seed execution passed.

Seed data creates `General`, `Technology`, and `Ideas` categories and a public `general-chat` room. It does not create a hard-coded user.

## Tests

```powershell
pnpm --filter @forum/api test
pnpm --filter @forum/api build
pnpm --filter @forum/web build
pnpm --filter @forum/ws build
```

The latest Jest run passed **7 suites and 20 tests**, including Supertest controller-boundary checks and webhook signature tests. Frontend, API, and WebSocket builds, Prisma generation, migration status, and Compose validation passed. The API was started and its public feed returned HTTP 200 with five existing posts. Meilisearch reconciliation indexed five posts and matched an existing database post. The Playwright workflow is committed but was blocked on this machine because Chromium was initially absent; subsequent test status is recorded in [testing notes](docs/TESTING.md). MinIO image retrieval failed, and SMTP is not configured, so actual object transfer and email delivery are unverified.

## Security notes

- Secrets are loaded from environment variables; startup operations that issue tokens require 32-character secrets.
- Passwords use bcrypt; only hashes of refresh tokens are persisted.
- Validation uses DTO allowlists; Helmet, a configured CORS origin list, and API rate limiting are enabled.
- Socket identity is derived from the verified JWT, never a client-supplied user id. Room membership is checked before private room operations.
- Webhook secrets are encrypted at rest; configure a stable encryption key before production and re-encrypt/rotate if the key changes. Webhook payloads contain post/comment content but never private messages.
- `pnpm webhooks:encrypt-secrets` safely migrates any legacy plaintext webhook secrets in place; it is idempotent and reports only the number updated.
- The browser stores bearer tokens in `sessionStorage` in this initial client. For production, prefer an audited HttpOnly/SameSite cookie/BFF design and add CSRF protections as appropriate.

## Remaining work before production

1. Make the MinIO image available and verify a real upload, signed download, and unauthorized access rejection.
2. Configure SMTP and verify email delivery and the complete password-reset lifecycle.
3. Run the Playwright workflows with Chromium and all runtime services; add further tests for webhook delivery/retries, uploads, account recovery, and admin-only flows.
4. Verify an actual scheduled 9 AM digest firing in the intended timezone; startup registration alone is not proof of scheduled execution.
5. Add deployment hardening (non-root containers, production secret management, backups, observability, and resource limits).

## License

No license has been selected yet. Add one before distributing this project.
