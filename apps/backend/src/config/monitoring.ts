import { getEnv } from '../config/env';
import { logger } from '../config/logger';

interface MonitoringSnapshot {
  totalRequests: number;
  total5xxErrors: number;
  authFailuresLast15m: number;
  paymentFailuresLast1h: number;
  lastErrorAt?: string;
}

const authFailureTimestamps: number[] = [];
const paymentFailureTimestamps: number[] = [];
let totalRequests = 0;
let total5xxErrors = 0;
let lastErrorAt: string | undefined;

export const monitoringService = {
  recordRequest(): void {
    totalRequests += 1;
  },

  recordAuthFailure(context: { email?: string; ip?: string; reason: string }): void {
    const now = Date.now();
    authFailureTimestamps.push(now);
    const cutoff = now - 15 * 60_000;
    while (authFailureTimestamps.length > 0 && authFailureTimestamps[0] < cutoff) {
      authFailureTimestamps.shift();
    }

    if (authFailureTimestamps.length >= 20 && authFailureTimestamps.length % 10 === 0) {
      logger.warn('High rate of authentication failures detected', {
        countLast15m: authFailureTimestamps.length,
        ip: context.ip,
        reason: context.reason,
      });
      void monitoringService.sendAlert('SUSPICIOUS_AUTH_BURST', {
        countLast15m: authFailureTimestamps.length,
      });
    }
  },

  recordPaymentFailure(reason: string): void {
    const now = Date.now();
    paymentFailureTimestamps.push(now);
    const cutoff = now - 60 * 60_000;
    while (paymentFailureTimestamps.length > 0 && paymentFailureTimestamps[0] < cutoff) {
      paymentFailureTimestamps.shift();
    }
    logger.warn('Subscription payment failure telemetry', {
      reason,
      failuresLast1h: paymentFailureTimestamps.length,
    });
  },

  async reportUnhandledError(err: Error, context: Record<string, unknown> = {}): Promise<void> {
    total5xxErrors += 1;
    lastErrorAt = new Date().toISOString();
    const env = getEnv();

    if (env.SENTRY_DSN) {
      // Non-blocking Sentry envelope/store forwarding when DSN is configured
      try {
        const dsn = new URL(env.SENTRY_DSN);
        const projectId = dsn.pathname.replace(/^\/+/, '');
        const publicKey = dsn.username;
        const storeUrl = `${dsn.protocol}//${dsn.host}/api/${projectId}/store/`;
        await fetch(storeUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=vyonex-backend/0.1.0`,
          },
          body: JSON.stringify({
            event_id: cryptoRandomHex(16),
            timestamp: Date.now() / 1000,
            platform: 'node',
            environment: env.NODE_ENV,
            exception: {
              values: [{ type: err.name, value: err.message, stacktrace: undefined }],
            },
            extra: context,
          }),
        }).catch(() => {});
      } catch {
        // Never allow monitoring transport failures to crash API responses
      }
    }
  },

  async sendAlert(event: string, payload: Record<string, unknown>): Promise<void> {
    const env = getEnv();
    if (!env.ALERT_WEBHOOK_URL) return;
    try {
      await fetch(env.ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: 'vyonex-backend',
          environment: env.NODE_ENV,
          event,
          timestamp: new Date().toISOString(),
          payload,
        }),
      }).catch(() => {});
    } catch {
      // Ignore alert delivery failure
    }
  },

  getSnapshot(): MonitoringSnapshot {
    const now = Date.now();
    const authCutoff = now - 15 * 60_000;
    const payCutoff = now - 60 * 60_000;
    return {
      totalRequests,
      total5xxErrors,
      authFailuresLast15m: authFailureTimestamps.filter((t) => t >= authCutoff).length,
      paymentFailuresLast1h: paymentFailureTimestamps.filter((t) => t >= payCutoff).length,
      lastErrorAt,
    };
  },
};

function cryptoRandomHex(bytes: number): string {
  // Deterministic math-free fallback not needed in Node 20+; use webcrypto cleanly
  const arr = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
