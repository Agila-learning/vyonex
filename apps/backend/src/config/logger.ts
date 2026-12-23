const SENSITIVE_KEY_PATTERN =
  /^(password|passwordhash|secret|access_?token|refresh_?token|token|authorization|cookie|apikey|api_?key|key_?secret|webhook_?secret|private_?key|cloudfront_?private_?key|cvv|pan|gstortaxid|upiHandleRaw)$/i;

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 16) {
    if (value.startsWith('Bearer ') || value.startsWith('mongodb+srv://') || value.startsWith('sk-')) {
      return '[REDACTED_CREDENTIAL]';
    }
  }
  return value;
}

type LogLevel = 'info' | 'warn' | 'error';

function formatLog(level: LogLevel, message: string, meta?: Record<string, unknown>): string {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: 'vyonex-backend',
    environment: process.env.NODE_ENV || 'development',
    message,
    ...(meta ? { meta: redactSensitiveData(meta) } : {}),
  };
  return JSON.stringify(payload);
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    console.info(formatLog('info', message, meta));
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    console.warn(formatLog('warn', message, meta));
  },
  error(message: string, meta?: Record<string, unknown>): void {
    console.error(formatLog('error', message, meta));
  },
};
