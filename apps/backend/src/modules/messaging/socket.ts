import http from 'http';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { SOCKET_EVENTS } from '@vyonex/shared-types';
import { sendMessageSchema } from '@vyonex/validation';
import { getEnv } from '../../config/env';
import { logger } from '../../config/logger';
import { AccessTokenPayload } from '../auth/auth.types';
import { UserModel } from '../users/user.model';
import { UserPresenceModel } from './models/userPresence.model';
import { messagingService, toPresenceDTO } from './messaging.service';
import { setSocketServer } from './socketBus';

interface SocketAuthData {
  userId: string;
  email: string;
}

interface AckCallback {
  (response: { ok: boolean; data?: unknown; code?: string; message?: string }): void;
}

// Per-socket sliding-window rate limiter (prevents message/typing flooding)
function createSocketRateLimiter(maxEvents = 25, windowMs = 10000) {
  const buckets = new Map<string, number[]>();
  return (socketId: string): boolean => {
    const now = Date.now();
    const recent = (buckets.get(socketId) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxEvents) {
      buckets.set(socketId, recent);
      return false;
    }
    recent.push(now);
    buckets.set(socketId, recent);
    return true;
  };
}

export function initializeSocketServer(httpServer: http.Server): SocketIOServer {
  const env = getEnv();

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CLIENT_ORIGINS_LIST.includes('*') || env.CLIENT_ORIGINS_LIST.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Socket origin ${origin} rejected by CORS`));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Note for horizontal scaling: attach @socket.io/redis-adapter here when running multiple pods.
  setSocketServer(io);

  const allowSocketEvent = createSocketRateLimiter(25, 10000);

  // Strict JWT handshake authentication (never trust client-supplied sender IDs)
  io.use(async (socket, next) => {
    try {
      const authToken =
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
        (typeof socket.handshake.headers.authorization === 'string' &&
          socket.handshake.headers.authorization.startsWith('Bearer ') &&
          socket.handshake.headers.authorization.slice(7).trim()) ||
        '';

      if (!authToken) {
        return next(new Error('UNAUTHORIZED: Missing authentication token'));
      }

      const decoded = jwt.verify(authToken, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
      if (decoded.type !== 'access' || !decoded.sub) {
        return next(new Error('UNAUTHORIZED: Invalid token payload'));
      }

      const user = await UserModel.findById(decoded.sub).select('email status').lean();
      if (!user || user.status === 'SUSPENDED' || user.status === 'BLOCKED') {
        return next(new Error('FORBIDDEN: Account inactive or restricted'));
      }

      (socket.data as { auth: SocketAuthData }).auth = {
        userId: user._id.toString(),
        email: user.email,
      };
      next();
    } catch {
      next(new Error('UNAUTHORIZED: Invalid or expired token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const auth = (socket.data as { auth: SocketAuthData }).auth;
    const userId = auth.userId;

    void socket.join(`user:${userId}`);

    void (async () => {
      try {
        const presence = await UserPresenceModel.findOneAndUpdate(
          { userId },
          {
            $inc: { activeSocketCount: 1 },
            $set: { isOnline: true, availability: 'AVAILABLE', lastSeenAt: new Date() },
          },
          { upsert: true, new: true },
        );
        io.emit(SOCKET_EVENTS.PRESENCE_UPDATE, toPresenceDTO(presence, userId));
      } catch (err) {
        logger.warn('Failed to update presence on connect', {
          userId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    socket.on(
      SOCKET_EVENTS.JOIN_CONVERSATION,
      async (payload: { conversationId?: string }, ack?: AckCallback) => {
        try {
          const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
          await messagingService.assertConversationAccess(conversationId, userId);
          await socket.join(`conv:${conversationId}`);
          ack?.({ ok: true, data: { conversationId } });
        } catch (err) {
          ack?.({
            ok: false,
            code: 'FORBIDDEN',
            message: err instanceof Error ? err.message : 'Unable to join conversation',
          });
        }
      },
    );

    socket.on(
      SOCKET_EVENTS.LEAVE_CONVERSATION,
      async (payload: { conversationId?: string }, ack?: AckCallback) => {
        const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
        if (conversationId) {
          await socket.leave(`conv:${conversationId}`);
          await UserPresenceModel.updateOne(
            { userId, activeConversationId: conversationId },
            { $set: { activeConversationId: null } },
          ).catch(() => {});
        }
        ack?.({ ok: true });
      },
    );

    socket.on(
      SOCKET_EVENTS.ACTIVE_CONVERSATION,
      async (payload: { conversationId?: string | null }, ack?: AckCallback) => {
        try {
          const conversationId =
            typeof payload?.conversationId === 'string' ? payload.conversationId : null;
          if (conversationId) {
            await messagingService.assertConversationAccess(conversationId, userId);
          }
          await UserPresenceModel.updateOne(
            { userId },
            { $set: { activeConversationId: conversationId } },
          );
          ack?.({ ok: true });
        } catch (err) {
          ack?.({
            ok: false,
            code: 'FORBIDDEN',
            message: err instanceof Error ? err.message : 'Unable to set active conversation',
          });
        }
      },
    );

    socket.on(
      SOCKET_EVENTS.SEND_MESSAGE,
      async (
        payload: {
          conversationId?: string;
          content?: string;
          type?: 'TEXT' | 'SYSTEM' | 'PROJECT_UPDATE';
          replyToMessageId?: string;
          clientMessageId?: string;
          attachments?: unknown[];
        },
        ack?: AckCallback,
      ) => {
        if (!allowSocketEvent(socket.id)) {
          ack?.({ ok: false, code: 'RATE_LIMITED', message: 'Slow down sending messages.' });
          return;
        }

        const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
        if (!conversationId) {
          ack?.({ ok: false, code: 'VALIDATION_ERROR', message: 'conversationId is required' });
          return;
        }

        const parsed = sendMessageSchema.safeParse({
          content: payload?.content ?? '',
          type: payload?.type ?? 'TEXT',
          replyToMessageId: payload?.replyToMessageId,
          clientMessageId: payload?.clientMessageId,
          attachments: payload?.attachments,
        });
        if (!parsed.success) {
          ack?.({
            ok: false,
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid message payload',
          });
          return;
        }

        try {
          const msg = await messagingService.sendMessage({
            conversationId,
            senderId: userId, // ALWAYS derived from authenticated socket JWT
            ...parsed.data,
          });
          ack?.({ ok: true, data: msg });
        } catch (err) {
          ack?.({
            ok: false,
            code: 'SEND_FAILED',
            message: err instanceof Error ? err.message : 'Failed to send message',
          });
        }
      },
    );

    socket.on(SOCKET_EVENTS.TYPING_START, async (payload: { conversationId?: string }) => {
      if (!allowSocketEvent(socket.id)) return;
      const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
      if (!conversationId) return;
      try {
        await messagingService.assertConversationAccess(conversationId, userId);
        socket.to(`conv:${conversationId}`).emit(SOCKET_EVENTS.TYPING_STATUS, {
          conversationId,
          userId,
          isTyping: true,
        });
      } catch {
        // Ignore unauthorized typing events
      }
    });

    socket.on(SOCKET_EVENTS.TYPING_STOP, async (payload: { conversationId?: string }) => {
      const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
      if (!conversationId) return;
      socket.to(`conv:${conversationId}`).emit(SOCKET_EVENTS.TYPING_STATUS, {
        conversationId,
        userId,
        isTyping: false,
      });
    });

    socket.on(
      SOCKET_EVENTS.MARK_READ,
      async (payload: { conversationId?: string }, ack?: AckCallback) => {
        try {
          const conversationId = typeof payload?.conversationId === 'string' ? payload.conversationId : '';
          const result = await messagingService.markConversationRead(conversationId, userId);
          ack?.({ ok: true, data: result });
        } catch (err) {
          ack?.({
            ok: false,
            code: 'MARK_READ_FAILED',
            message: err instanceof Error ? err.message : 'Failed to mark read',
          });
        }
      },
    );

    socket.on('disconnect', () => {
      void (async () => {
        try {
          const updated = await UserPresenceModel.findOneAndUpdate(
            { userId },
            { $inc: { activeSocketCount: -1 } },
            { new: true },
          );
          if (updated && updated.activeSocketCount <= 0) {
            updated.activeSocketCount = 0;
            updated.isOnline = false;
            updated.availability = 'OFFLINE';
            updated.activeConversationId = null;
            updated.lastSeenAt = new Date();
            await updated.save();
            io.emit(SOCKET_EVENTS.PRESENCE_UPDATE, toPresenceDTO(updated, userId));
          }
        } catch {
          // Ignore disconnect cleanup errors during shutdown
        }
      })();
    });
  });

  return io;
}
