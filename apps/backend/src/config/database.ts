import tls from 'tls';
import mongoose from 'mongoose';
import { getEnv } from './env';
import { logger } from './logger';

if (process.env.MONGODB_URI?.startsWith('mongodb+srv://')) {
  tls.DEFAULT_MAX_VERSION = 'TLSv1.2';
}

const READY_STATE_LABELS: Record<
  number,
  'disconnected' | 'connected' | 'connecting' | 'disconnecting'
> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export async function connectDatabase(uriOverride?: string): Promise<typeof mongoose> {
  const uri = uriOverride ?? getEnv().MONGODB_URI;

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  // Node.js 24 OpenSSL 3.5 TLS 1.3 can trigger alert 80 on some MongoDB Atlas shards;
  // pinning TLSv1.2 for SRV Atlas connections keeps the handshake reliable.
  if (uri.startsWith('mongodb+srv://')) {
    tls.DEFAULT_MAX_VERSION = 'TLSv1.2';
  }

  mongoose.set('strictQuery', true);

  mongoose.connection.on('error', (err) => {
    logger.error('MongoDB connection error', { error: err.message });
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });

  const env = getEnv();
  await mongoose.connect(uri, {
    autoIndex: env.NODE_ENV !== 'production' && env.NODE_ENV !== 'staging',
    maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
    minPoolSize: env.MONGODB_MIN_POOL_SIZE,
    socketTimeoutMS: env.MONGODB_SOCKET_TIMEOUT_MS,
    serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
  });

  logger.info('MongoDB connected successfully', {
    databaseName: mongoose.connection.name,
  });

  return mongoose;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseHealth(): {
  status: 'disconnected' | 'connected' | 'connecting' | 'disconnecting';
  readyState: number;
} {
  const readyState = mongoose.connection.readyState;
  return {
    status: READY_STATE_LABELS[readyState] ?? 'disconnected',
    readyState,
  };
}
