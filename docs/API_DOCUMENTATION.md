# API documentation

Base URL: `http://localhost:4000/api`. JSON request bodies are validated and unknown fields are rejected. Protected endpoints require `Authorization: Bearer <accessToken>`.

## Authentication

### `POST /auth/register`

```json
{
  "email": "member@example.test",
  "username": "community_member",
  "displayName": "Community Member",
  "password": "a-long-password"
}
```

Username must be 3–24 letters/numbers/underscores; password must be 8–72 characters. Returns `{ user, accessToken, refreshToken }`. Duplicate email/username returns `409`.

### `POST /auth/login`

Accepts `email` and `password`, returns the same session shape. Invalid credentials return `401`.

### `POST /auth/refresh`

Accepts `{ "refreshToken": "..." }`. A successful call revokes the old token and returns a replacement session. Reuse of a rotated token is rejected.

### `POST /auth/logout`

Public endpoint accepting `{ "refreshToken": "..." }`; revokes that refresh token. Possession of the refresh token is required.

### Password recovery

- `POST /auth/forgot-password` accepts `{ "email": "member@example.test" }`. It is rate limited and always returns the same generic response for unknown, inactive, or matching accounts. Email delivery requires the SMTP variables listed in the README.
- `POST /auth/reset-password` accepts `{ "token": "...", "password": "..." }`. Reset tokens are random, stored as SHA-256 digests, expire after 30 minutes, and are single-use. Successful reset revokes the user's refresh tokens. Reset URLs put the token in the URL fragment so it is not sent in the initial HTTP request.

## Posts and community

- `GET /posts` supports `q`, `category` slug, `tag` slug, and one-based `page`; response is `{ items, page, pageSize, total, hasMore }`.
- `GET /posts/:id` returns a post, author, category, tags, aggregate relation counts, and top-level comments with replies.
- `POST /posts` and `PATCH /posts/:id` accept `{ title, body, categoryId?, tags? }`. Edit requires post ownership (admins/moderators are currently allowed by role value).
- `DELETE /posts/:id` soft-deletes an owned post; admins/moderators can also remove posts.
- `POST /posts/:id/comments` accepts `{ body, parentId? }`; a parent must belong to that same post.
- `POST /posts/:id/votes/UP` or `/DOWN` creates/updates the authenticated user's unique vote.
- `DELETE /posts/:id/votes` removes the current user's vote.
- `POST /posts/:id/bookmark` toggles the current user's bookmark.
- `GET /bookmarks` lists the current user's bookmarked posts.
- `GET /categories` lists available categories.
- `POST /posts/:id/flags` and `POST /comments/:id/flags` accept `{ reason, details? }`. Reasons: `SPAM`, `HARASSMENT`, `HATE`, `MISINFORMATION`, `OTHER`. Repeated reports from one member on the same target return `409`.
- `GET /moderation/flags` lists the moderation queue for `ADMIN`/`MOD` users.
- `PATCH /moderation/flags/:id` accepts `{ "status": "APPROVED" | "REJECTED" }` and records the moderator and resolution time.
- `GET /notifications` returns the authenticated user's latest 30 notifications and unread count.
- `POST /notifications/:id/read` marks an owned notification read; `POST /notifications/read-all` marks all owned unread notifications read.
- `GET /users/me` returns the authenticated member's own profile and activity counts.
- `PATCH /users/me` accepts optional `displayName`, `bio`, and HTTPS `avatarUrl` fields.
- `GET /users/:username` returns a public profile and up to 10 recent non-deleted posts.

Post and comment bodies remain text/Markdown source. The web client renders GFM with raw HTML disabled; unsafe URL protocols are not emitted as links.

## Uploads

- `POST /uploads` accepts one multipart `file` up to 5 MiB. Allowed content is JPEG, PNG, WebP, or PDF; the server checks file signatures against the declared MIME type and generates the object key.
- `GET /uploads/:id/url` returns a five-minute signed URL to the owner or an `ADMIN`/`MOD`. Objects are private; storage must be configured with the `MINIO_*` variables.

Uploads require the optional `storage` Compose profile or a compatible S3 service. Object transfer was not verified when the configured MinIO image could not be pulled.

## Webhooks

- `POST /webhooks` accepts `{ "url": "https://...", "events": ["POST_CREATED"] }`. Supported events are `POST_CREATED`, `POST_UPDATED`, `POST_DELETED`, and `COMMENT_CREATED`. The response includes a random signing secret once; save it securely.
- `GET /webhooks` lists the authenticated owner's subscriptions. `DELETE /webhooks/:id` deactivates an owned subscription. `GET /webhooks/:id/deliveries` returns the latest 50 owner-scoped delivery records.
- `POST /admin/search/reconcile` is restricted to administrators and backfills active posts into Meilisearch while removing stale index documents. It never deletes PostgreSQL posts.

Webhook targets must use HTTPS and resolve to public IP addresses. Delivery resolves and pins a validated public address, rejects redirects, signs the exact JSON request body with HMAC-SHA256, and sends `x-gather-event`, `x-gather-delivery`, `x-gather-timestamp`, and `x-gather-signature` headers. The timestamp is Unix seconds; the signature input is `${timestamp}.${rawBody}`. The BullMQ worker retries up to five times with exponential backoff and records delivery status. Configure a stable `WEBHOOK_ENCRYPTION_KEY`; if omitted, the API uses `JWT_REFRESH_SECRET` as the encryption-key source.

## Rooms and message history

- `GET /rooms` lists public channels and rooms of which the current user is a member.
- `POST /rooms/:id/join` joins a public channel. Private rooms cannot be joined through this route.
- `GET /rooms/:id/messages` returns up to 50 authorized messages; optional `before` is an ISO timestamp.
- `POST /rooms/direct` accepts `{ "username": "recipient_name" }` and creates/reuses a direct room between the authenticated user and the named account.

## Socket.IO

Connect to `http://localhost:4100` and authenticate with:

```js
io(url, { auth: { token: accessToken } });
```

Events:

| Direction | Event | Payload | Notes |
|---|---|---|---|
| client → server | `room:join` | `roomId` | Membership checked; ack `{ ok, data }` |
| client → server | `room:leave` | `roomId` | Leaves the socket room |
| client → server | `room:history` | `{ roomId }` | Membership checked; returns latest 50 |
| client → server | `message:send` | `{ roomId, body }` | Membership checked, max 4000 chars, persisted before broadcast |
| client → server | `typing:set` | `{ roomId, active }` | Membership checked |
| server → client | `message` | Persisted message + safe sender | Room broadcast |
| server → client | `typing` | `{ userId, username, active }` | Ephemeral room event |
| server → client | `presence` | `{ userId, online }` | Process-local online state |
| server → client | `room:member-joined` | `{ userId, username }` | Channel join notice |

The Socket.IO Redis adapter distributes broadcasts, but online presence is process-local and should be moved to shared Redis state for horizontally scaled deployments.

## Search, administration, and digest jobs

- `GET /posts?q=...` uses Meilisearch when configured and falls back to PostgreSQL search if Meilisearch is unavailable or has no hits. Posts are indexed on create/update and removed on deletion. Run `pnpm search:reconcile` for a safe database-to-index backfill; admins can use `POST /admin/search/reconcile`.
- `GET /admin/users` lists users and is restricted to `ADMIN`.
- `PATCH /admin/users/:id/role` accepts `{ "role": "ADMIN" | "MOD" | "MEMBER" }` and is restricted to `ADMIN`. The current administrator cannot change their own role, and the last active administrator cannot be demoted.
- `POST /admin/announcements` accepts `{ "title": "...", "body": "...", "link": "/optional/path" }` (the link is optional), creates an in-app SYSTEM notification for active users, and is restricted to `ADMIN`.
- The BullMQ worker has no public HTTP endpoint. The API schedules it daily for 9:00 AM in `DAILY_DIGEST_TIMEZONE`; it creates an in-app digest notice when a member has unread non-system notifications from the previous 24 hours. Per-user/date processing is idempotent.
- `pnpm admin:bootstrap <email>` is an operator-only CLI command, not an HTTP endpoint. It promotes an existing active user only if no active administrator exists.

## Configuration and verification limits

Email-based recovery needs SMTP configuration; the local environment used for implementation does not have it. Upload code and endpoint validation are implemented, but actual S3-compatible transfer remains unverified because the configured MinIO image could not be retrieved. Webhook signatures and request validation have automated tests; live endpoint delivery/retry is not yet verified.
