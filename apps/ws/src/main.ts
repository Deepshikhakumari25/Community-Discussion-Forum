import dotenv from 'dotenv';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { createAdapter } from '@socket.io/redis-adapter';
import { PrismaClient, RoomType } from '@forum/shared/prisma';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { createClient } from 'redis';
import { Server, Socket } from 'socket.io';

dotenv.config({ path: resolve(__dirname, '../../../.env') });

type Claims = JwtPayload & { sub: string; username: string; role: string };
type ClientSocket = Socket<ClientEvents, ServerEvents, InterServerEvents, { user: Claims }>;
type ClientEvents = {
  'room:join': (roomId: string, ack: Ack<{ roomId: string }>) => void;
  'room:leave': (roomId: string, ack: Ack<{ roomId: string }>) => void;
  'message:send': (payload: { roomId: string; body: string }, ack: Ack<unknown>) => void;
  'room:history': (payload: { roomId: string }, ack: Ack<unknown[]>) => void;
  'typing:set': (payload: { roomId: string; active: boolean }) => void;
};
type ServerEvents = {
  message: (message: unknown) => void;
  notification: (notification: unknown) => void;
  presence: (update: { userId: string; username: string; online: boolean }) => void;
  'presence:snapshot': (users: { userId: string; username: string }[]) => void;
  typing: (update: { userId: string; username: string; active: boolean }) => void;
  'room:member-joined': (member: { userId: string; username: string }) => void;
};
type InterServerEvents = Record<string, never>;
type Ack<T> = (result: { ok: true; data: T } | { ok: false; error: string }) => void;

const port = Number(process.env.WS_PORT ?? 4100);
const allowedOrigins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim());
const secret = process.env.JWT_ACCESS_SECRET;
if (!secret || secret.length < 32) throw new Error('JWT_ACCESS_SECRET must be set to at least 32 characters');

const prisma = new PrismaClient();
const httpServer = createServer();
const io = new Server<ClientEvents, ServerEvents, InterServerEvents, { user: Claims }>(httpServer, {
  cors: { origin: allowedOrigins, credentials: true },
  maxHttpBufferSize: 1e6,
  transports: ['websocket', 'polling'],
});
const presence = new Map<string, { sockets: Set<string>; username: string }>();
const eventTimes = new Map<string, number>();

async function configureRedis() {
  const url = process.env.REDIS_URL;
  if (!url) return;
  const pubClient = createClient({ url });
  const subClient = pubClient.duplicate();
  pubClient.on('error', (error) => console.error('Redis publisher error', error.message));
  subClient.on('error', (error) => console.error('Redis subscriber error', error.message));
  await Promise.all([pubClient.connect(), subClient.connect()]);
  io.adapter(createAdapter(pubClient, subClient));
}

io.use(async (socket, next) => {
  try {
    const rawToken = socket.handshake.auth?.token;
    if (typeof rawToken !== 'string' || rawToken.length < 20 || rawToken.length > 8192) {
      return next(new Error('Authentication required'));
    }
    const user = jwt.verify(rawToken, secret) as Claims;
    if (typeof user.sub !== 'string') return next(new Error('Invalid access token'));
    const active = await prisma.user.findFirst({
      where: { id: user.sub, isActive: true },
      select: { id: true, username: true, role: true },
    });
    if (!active) return next(new Error('Account is unavailable'));
    socket.data.user = { ...user, username: active.username, role: active.role };
    return next();
  } catch {
    return next(new Error('Invalid or expired access token'));
  }
});

function acknowledge<T>(ack: Ack<T> | undefined, data: T) {
  ack?.({ ok: true, data });
}

function reject<T>(ack: Ack<T> | undefined, message: string) {
  ack?.({ ok: false, error: message });
}

async function ensureMembership(socket: ClientSocket, roomId: string) {
  if (typeof roomId !== 'string' || roomId.length > 64) throw new Error('Invalid room');
  const userId = socket.data.user.sub;
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new Error('Room not found');
  const member = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    select: { roomId: true },
  });
  if (member) return room;
  if (room.type === RoomType.CHANNEL && !room.isPrivate) {
    await prisma.roomMember.upsert({
      where: { roomId_userId: { roomId, userId } },
      create: { roomId, userId },
      update: {},
    });
    socket.to(roomId).emit('room:member-joined', {
      userId,
      username: socket.data.user.username,
    });
    return room;
  }
  throw new Error('Not a member of this private room');
}

io.on('connection', (rawSocket) => {
  const socket = rawSocket as ClientSocket;
  const userId = socket.data.user.sub;
  const existingUsers = [...presence].map(([id, member]) => ({
    userId: id,
    username: member.username,
  }));
  socket.emit('presence:snapshot', existingUsers);
  const member = presence.get(userId) ?? { sockets: new Set<string>(), username: socket.data.user.username };
  const wasOffline = member.sockets.size === 0;
  member.sockets.add(socket.id);
  presence.set(userId, member);
  if (wasOffline) io.emit('presence', { userId, username: member.username, online: true });
  void socket.join(`user:${userId}`);

  socket.on('room:join', async (roomId, ack) => {
    try {
      await ensureMembership(socket, roomId);
      await socket.join(roomId);
      ack?.({ ok: true, data: { roomId } });
    } catch (error) {
      reject(ack, error instanceof Error ? error.message : 'Unable to join room');
    }
  });

  socket.on('room:leave', async (roomId, ack) => {
    if (typeof roomId !== 'string' || roomId.length > 64) {
      reject(ack, 'Invalid room');
      return;
    }
    await socket.leave(roomId);
    acknowledge(ack, { roomId });
  });

  socket.on('room:history', async (payload, ack) => {
    if (!payload || typeof payload.roomId !== 'string') {
      reject(ack, 'Invalid room');
      return;
    }
    const { roomId } = payload;
    try {
      await ensureMembership(socket, roomId);
      const messages = await prisma.message.findMany({
        where: { roomId },
        include: { sender: { select: { id: true, username: true, displayName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      ack?.({ ok: true, data: messages.reverse() });
    } catch (error) {
      reject(ack, error instanceof Error ? error.message : 'Unable to load message history');
    }
  });

  socket.on('message:send', async (payload, ack) => {
    if (!payload || typeof payload.roomId !== 'string') {
      reject(ack, 'Invalid message');
      return;
    }
    const { roomId, body } = payload;
    const key = `${userId}:message`;
    const now = Date.now();
    if (now - (eventTimes.get(key) ?? 0) < 400) {
      reject(ack, 'You are sending messages too quickly');
      return;
    }
    eventTimes.set(key, now);
    try {
      const room = await ensureMembership(socket, roomId);
      const content = typeof body === 'string' ? body.trim() : '';
      if (!content || content.length > 4000) {
        reject(ack, 'Message must contain 1 to 4000 characters');
        return;
      }
      const { message, notifications } = await prisma.$transaction(async (tx) => {
        const saved = await tx.message.create({
          data: { roomId, senderId: userId, body: content, type: 'TEXT' },
          include: { sender: { select: { id: true, username: true, displayName: true } } },
        });
        const notices = [];
        if (room.type === RoomType.DM) {
          const recipients = await tx.roomMember.findMany({
            where: { roomId, userId: { not: userId } },
            select: { userId: true },
          });
          for (const { userId: recipientId } of recipients) {
            notices.push(await tx.notification.create({
              data: {
                recipientId,
                actorId: userId,
                type: 'DIRECT_MESSAGE',
                title: 'New direct message',
                body: `${socket.data.user.username} sent you a message`,
                link: `/chat?room=${roomId}`,
              },
            }));
          }
        }
        return { message: saved, notifications: notices };
      });
      io.to(roomId).emit('message', message);
      for (const notification of notifications) {
        io.to(`user:${notification.recipientId}`).emit('notification', notification);
      }
      acknowledge(ack, message);
    } catch (error) {
      reject(ack, error instanceof Error ? error.message : 'Unable to send message');
    }
  });

  socket.on('typing:set', async (payload) => {
    if (!payload || typeof payload.roomId !== 'string') return;
    const { roomId, active } = payload;
    try {
      await ensureMembership(socket, roomId);
      socket.to(roomId).emit('typing', {
        userId,
        username: socket.data.user.username,
        active: Boolean(active),
      });
    } catch {
      // Typing is ephemeral; unauthorized room access is intentionally not broadcast.
    }
  });

  socket.on('disconnect', () => {
    const current = presence.get(userId);
    current?.sockets.delete(socket.id);
    if (current?.sockets.size === 0) {
      presence.delete(userId);
      io.emit('presence', { userId, username: current.username, online: false });
    }
    eventTimes.delete(`${userId}:message`);
  });
});

async function shutdown() {
  io.close();
  await prisma.$disconnect();
  httpServer.close();
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

void configureRedis()
  .then(() => httpServer.listen(port, () => console.log(`WebSocket service listening on ${port}`)))
  .catch((error: unknown) => {
    console.error('WebSocket service startup failed', error);
    process.exitCode = 1;
  });
