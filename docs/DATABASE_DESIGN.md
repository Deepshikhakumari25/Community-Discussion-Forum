# Database design

The PostgreSQL schema is defined in `apps/api/prisma/schema.prisma`. Prisma generation is configured to emit the client under `packages/shared/generated/prisma`, consumed by both server applications.

## Models and relationships

- **User** has a unique email and username, role (`ADMIN`, `MOD`, `MEMBER`), account status, timestamps, and relations to authored content, room memberships, messages, notifications, reports, bookmarks, webhooks, and refresh tokens. Password hashes are stored in `passwordHash`; no endpoint returns that field.
- **RefreshToken** stores a unique digest rather than a bearer token, an expiry and revocation timestamp, and a cascading user FK.
- **PasswordResetToken** stores a unique token digest, expiry and single-use timestamp; rows cascade with their user.
- **Category** has unique names/slugs and many posts.
- **Tag** has unique names/slugs and a many-to-many relation through **PostTag**.
- **Post** belongs to an author and optional category; it has tags, comments, votes, bookmarks, reports, timestamps, and a soft-delete marker.
- **Comment** belongs to a post and author. `parentId` self-relates comments into reply threads; deleting a parent cascades to its replies.
- **Vote** links a user and post with `UP`/`DOWN`. A unique `(userId, postId)` constraint prevents duplicate votes.
- **Room** is a `CHANNEL` or `DM`. Public/private visibility is explicit; DM rooms use a unique sorted participant key. **RoomMember** has a composite primary key `(roomId, userId)`.
- **Message** belongs to a room and sender and supports `TEXT`, `IMAGE`, and `FILE` values. Current chat accepts and persists only `TEXT`.
- **Notification** belongs to a recipient, optionally has an actor, a read timestamp, and a type for reply, mention, direct-message, or system events. Reply, mention, and DM notice creation plus read-state routes are wired.
- **Flag** references either a post or comment and stores reporter, optional moderator, reason, status, and resolution timestamps.
- **Bookmark** has a composite primary key `(userId, postId)`.
- **DailyDigest** records a `(userId, digestDate)` pair so a member is processed at most once per scheduled digest date.
- **Webhook** stores owner, endpoint, AES-GCM-encrypted signing secret, enabled state, and event names. The secret is returned only once at registration.
- **WebhookDelivery** persists event payload, retry count, last HTTP status/error, delivery status, and timestamp; rows cascade with the subscription.
- **Upload** stores an owner-scoped object key, safe file name, detected MIME type, size, and creation time. Object bytes reside in private S3-compatible storage, not PostgreSQL.

## Constraints and indexes

Unique constraints cover identity, category/tag slugs, one vote per user/post, one membership per room/user, and one bookmark per user/post. Reporting constraints prevent repeat reports for a reporter and target when target IDs are non-null. Cascading FKs keep child records consistent. Query indexes cover feed chronology, category/author feeds, comment threading, room message chronology, member lookups, notifications by unread state, and moderation queues.

## Migration status

The initial, daily-digest, and recovery/upload/webhook migrations are checked in and applied to the configured local PostgreSQL database with `prisma migrate deploy`; no reset was run. `pnpm db:status` reports the schema up to date. Prisma Client generation completed. Existing user, post, comment, message, and notification records were preserved. These results describe the verified local database, not an arbitrary deployment.

## Data/security follow-ups

- Add a database check ensuring each `Flag` has exactly one of `postId` and `commentId`.
- Keep `WEBHOOK_ENCRYPTION_KEY` stable and backed up; losing or rotating it makes stored webhook secrets unreadable.
- Add database-level message retention, audit trail policy, and private-room membership lifecycle policy.
- Consider unique canonicalized email/username rules and lower-case username storage.
