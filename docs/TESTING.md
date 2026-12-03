# Testing

## Automated coverage

The API Jest suite currently has nine suites and 25 passing tests. The original 15 tests remain passing. Added tests cover password-reset token single-use and refresh-token revocation, upload size/content validation, auth/recovery and webhook DTO HTTP behavior, and webhook signature, encryption, and private-address checks. The HTTP tests use Nest controllers with service doubles; they are not full database integration tests.

Most recent verified checks in this workspace:

- `pnpm --filter @forum/api test -- --runInBand` — passed, **7 suites / 20 tests**.
- Frontend, API, and WebSocket production builds — passed.
- Prisma Client generation and `pnpm db:status` — passed; all three migrations are applied.
- `docker compose --env-file .env -f infra/docker-compose.yml config --quiet` — passed.
- `pnpm search:reconcile` — indexed five active database posts, removed zero stale documents, and matched a real post title.
- API runtime smoke test — public feed returned HTTP 200 and five existing posts.
- Playwright — passed **1 browser workflow** against production-mode web/API/WebSocket processes and real PostgreSQL-backed records.
- Redis scheduler inspection — persisted digest schedule is `0 9 * * *` in `UTC`; the scheduler firing at its scheduled time was not observed.
- A no-op webhook delivery job completed through the running BullMQ worker. This verifies queue consumption, not delivery to an external webhook endpoint.

The Playwright suite passed **1 real-app workflow** covering registration, login, feed navigation, post creation/edit/delete, Markdown XSS/link checks, comment persistence, voting, bookmarking, search/index synchronization, notifications, persisted public chat and direct messages, and member denial from moderation. External-service-dependent upload/email and live webhook delivery/retry remain unverified.

## Database and runtime verification

PostgreSQL and Redis were started with Compose and reported healthy; PostgreSQL readiness and Redis `PING` were verified. Meilisearch is healthy and actual reconciliation/search ran. The initial, digest, and recovery/upload/webhook migrations are applied additively without resetting the database. Prisma Client generation and migration status passed.

Ad hoc live checks (not Jest tests) exercised registration/login, forum create/comment/reply/vote/bookmark flows, search, reply/mention notifications, Socket.IO token rejection and authorized public/DM operations, persisted messages, typing, logout, refresh-token rotation/reuse rejection, and member denial from moderator routes. Administrator listing/role assignment/announcement/self-change protection passed four live checks. The CLI bootstrap promoted an existing user when no administrator existed and refused a second bootstrap; the temporary role was restored afterward. A manually queued digest job completed for 10 users, wrote 10 idempotency records, and created two digest notifications. Meilisearch indexing and API search were verified for a newly created post.

The API, frontend production server, and WebSocket server were started locally. The API feed returned five existing posts. The Playwright workflow used real browser pages and application endpoints against the configured PostgreSQL/Redis/Meilisearch services. It created uniquely named test accounts, a post, comments, notifications, and chat messages; these test records remain in the local database. The existing 14 non-empty screenshots are preserved in `screenshots/`.

These live checks wrote test users, posts, messages, and notifications to the configured local database. No test records were deleted; accounts temporarily promoted for admin verification/screenshots were restored to the MEMBER role. Do not treat this local test data as production data.

MinIO could not be started: the configured Docker Hub image returned `pull access denied`, and the equivalent Quay image request returned `401 UNAUTHORIZED`. SMTP is not configured, so actual password-recovery mail cannot be verified.

## Commands

```powershell
pnpm --filter @forum/api test
pnpm test
pnpm build
pnpm --filter @forum/api build
pnpm --filter @forum/web build
pnpm --filter @forum/ws build
pnpm db:generate
pnpm db:status
pnpm search:reconcile
docker compose --env-file .env -f infra/docker-compose.yml config --quiet
pnpm test:e2e
```

Database-backed tests should use a disposable PostgreSQL instance and a dedicated `DATABASE_URL`; never point tests at a production database. Run the existing migrations on that disposable database before integration tests. Do not run `prisma migrate reset` against a database containing data that must be preserved.

For Playwright, install a Chromium browser with `pnpm exec playwright install chromium`, start PostgreSQL/Redis/Meilisearch, API, WebSocket, and production web services, then set `E2E_API_URL` and `E2E_BASE_URL`. The E2E workflows create uniquely named test accounts, posts, comments, notifications, and chat messages in the configured database; use a disposable test database when available.

## Required follow-up coverage

- Add database-backed Supertest coverage using an isolated test database for registration/login/refresh reuse, authorization, post/comment/vote/bookmark flows, room membership, notifications, upload content verification, webhook delivery/retries, and account reset.
- Run and extend the Playwright workflows after Chromium/runtime prerequisites are available.
- Add automated Socket.IO tests for invalid JWTs, private-room denial, persisted messages, rate limiting, and Redis adapter behavior across multiple instances.
- Add repeatable migration/seed smoke tests using disposable services and automate Compose health checks.
