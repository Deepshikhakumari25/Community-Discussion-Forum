# Architecture

## Current runtime

```text
Browser (Next.js)
  ├─ REST + bearer access token ──> NestJS API ──> PostgreSQL / Prisma
  └─ Socket.IO + bearer access token ──> WebSocket service
                                           ├─ PostgreSQL / Prisma
                                           └─ Redis Socket.IO adapter
```

The `apps/api` Nest application exposes JSON REST routes beneath `/api`. The global validation pipe strips/rejects undeclared DTO fields, Helmet sets HTTP security headers, CORS reads the configured `WEB_ORIGIN` allowlist, and the throttler applies a baseline API request limit. A global JWT guard protects routes unless explicitly marked public.

The API and WebSocket process share the Prisma schema and generated client through `packages/shared`. PostgreSQL is the source of truth for users, posts, comments, votes, memberships, messages, and notifications. Redis distributes socket events across WebSocket instances; it is not the durable message store.

The API stores reply/mention, direct-message, announcement, and digest notification records. Members can list their own notifications and mark one/all as read. Users can report posts/comments once per target; `ADMIN` and `MOD` accounts can inspect the queue and record approve/reject outcomes. Administrator endpoints list users, assign roles, and publish system announcements. Role changes use the active role read from PostgreSQL; self-role changes and demotion of the last active administrator are rejected. `pnpm admin:bootstrap <email>` promotes an existing active user only when no active administrator exists.

## Authentication

Passwords are hashed with bcrypt. Registration/login issue an access token and refresh token. The API stores only a SHA-256 digest of each refresh token and rotates tokens by atomically revoking the presented record before issuing a replacement. Access token claims contain the authenticated subject and role. Socket connections validate the access token and confirm the account is active before the socket is accepted.

The current web client uses session storage for tokens, rotates expired access tokens through the refresh endpoint, and revokes refresh tokens on logout. This is a starter tradeoff, not the preferred production session model. Password recovery stores only a digest of a random 30-minute token, consumes it once transactionally, and revokes refresh sessions. Recovery mail requires SMTP configuration. Profile endpoints allow owners to edit display name, bio, and an HTTPS avatar URL; complete account management is not implemented.

## Chat access control

The server derives identity from the JWT, validates `roomId` against the database, and checks membership before history, message, or typing operations. Public channels create membership on first successful join. Private rooms require an existing membership. A direct message is created using the recipient username, with the authenticated sender added server-side. Message content is stored in PostgreSQL before it is broadcast. DM notification records contain a generic message notice rather than private message contents.

## Search, jobs, files, and PWA

The API optionally indexes post documents in Meilisearch on create/update and removes them on delete. Search results are resolved through PostgreSQL, with PostgreSQL text search used when Meilisearch is unavailable or returns no matches. `pnpm search:reconcile` and the admin-only reconciliation endpoint backfill active posts and remove stale search documents without changing database records. A local reconciliation indexed five existing posts and matched an actual database post.

The API schedules a BullMQ daily digest at 9:00 AM in `DAILY_DIGEST_TIMEZONE`; a separate worker processes users and creates one in-app SYSTEM notification when they have unread non-system notifications from the previous day. The `DailyDigest` table provides per-user/date idempotency. The worker and scheduler use Redis. A queued job and its database writes were manually verified; an automatically timed 9 AM production execution was not.

Uploads use S3-compatible private objects, content signature detection, a 5 MiB limit, generated keys, ownership checks, and five-minute signed downloads. The storage service is profile-gated; the configured MinIO image could not be retrieved, so transfer remains unverified.

Webhook secrets are AES-GCM encrypted at rest. Owned HTTPS subscriptions are validated against private/reserved targets at registration and again at delivery; delivery pins the validated DNS address, signs each exact request with timestamped HMAC-SHA256, persists status, and retries through BullMQ. The API worker consumes webhook delivery jobs alongside digest jobs. A legacy-secret encryption command is idempotent and reports only a count.

Post/comment Markdown is rendered with `react-markdown` and GFM; raw HTML is disabled and unsafe URL schemes are blocked by the renderer. The service worker caches only a static offline fallback, manifest, and icon; it never caches API, socket, or private-message responses.

## Deployment boundaries

`infra/docker-compose.yml` provides PostgreSQL 16 and Redis 7 by default; Meilisearch and MinIO use opt-in profiles. It also defines API, web, WebSocket, and worker containers. Compose configuration passed with `--env-file .env`; PostgreSQL, Redis, and Meilisearch are healthy. The MinIO image failed to pull from Docker Hub and Quay in this environment. The API, frontend, and WebSocket processes were started locally for runtime checks; application containers were not built as a full stack.

## Planned evolution

- Verify real MinIO uploads/signed downloads and live webhook delivery/retry.
- Configure SMTP and exercise email-based password recovery end to end.
- Verify an actual scheduled 9 AM digest execution in the intended timezone.
- Move browser authentication to secure HttpOnly cookies and add CSRF protection.
- Add complete account management and initial-admin bootstrap after an operator confirms the intended account.
- Add structured logs/metrics, migrations in CI, backup/restore checks, and integration/E2E gates.
