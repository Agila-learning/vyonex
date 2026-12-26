import { io, Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@vyonex/shared-types';
import { getSocketBaseUrl, mobileTokenStorage } from './api';

export interface SocketAckResponse<T = unknown> {
  ok: boolean;
  data?: T;
  code?: string;
  message?: string;
}

class VyonexSocketManager {
  private socket: Socket | null = null;
  private connectingPromise: Promise<Socket | null> | null = null;

  async connect(): Promise<Socket | null> {
    if (this.socket?.connected) {
      return this.socket;
    }
    if (this.connectingPromise) {
      return this.connectingPromise;
    }

    this.connectingPromise = (async () => {
      const tokens = await mobileTokenStorage.getTokens();
      if (!tokens?.accessToken) {
        return null;
      }

      if (this.socket) {
        this.socket.auth = { token: tokens.accessToken };
        if (!this.socket.connected) {
          this.socket.connect();
        }
        return this.socket;
      }

      const instance = io(getSocketBaseUrl(), {
        transports: ['websocket', 'polling'],
        auth: async (cb) => {
          const latest = await mobileTokenStorage.getTokens();
          cb({ token: latest?.accessToken ?? '' });
        },
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 8000,
      });

      this.socket = instance;
      return instance;
    })();

    try {
      return await this.connectingPromise;
    } finally {
      this.connectingPromise = null;
    }
  }

  getSocket(): Socket | null {
    return this.socket;
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  emitWithAck<T = unknown>(event: string, payload: unknown): Promise<SocketAckResponse<T>> {
    return new Promise((resolve) => {
      if (!this.socket || !this.socket.connected) {
        resolve({ ok: false, code: 'OFFLINE', message: 'Socket not connected' });
        return;
      }
      this.socket.timeout(6000).emit(event, payload, (err: Error | null, res?: SocketAckResponse<T>) => {
        if (err) {
          resolve({ ok: false, code: 'TIMEOUT', message: err.message });
          return;
        }
        resolve(res ?? { ok: false, code: 'NO_ACK', message: 'No acknowledgement' });
      });
    });
  }

  async joinConversation(conversationId: string): Promise<void> {
    await this.connect();
    await this.emitWithAck(SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId });
    await this.emitWithAck(SOCKET_EVENTS.ACTIVE_CONVERSATION, { conversationId });
  }

  async leaveConversation(conversationId: string): Promise<void> {
    if (!this.socket?.connected) return;
    await this.emitWithAck(SOCKET_EVENTS.ACTIVE_CONVERSATION, { conversationId: null });
    await this.emitWithAck(SOCKET_EVENTS.LEAVE_CONVERSATION, { conversationId });
  }
}

export const socketManager = new VyonexSocketManager();
