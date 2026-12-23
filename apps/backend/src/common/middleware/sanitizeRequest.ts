import { NextFunction, Request, Response } from 'express';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(input: unknown, depth = 0): unknown {
  if (depth > 12 || input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof input === 'object' && !(input instanceof Date) && !Buffer.isBuffer(input)) {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      // Strip MongoDB query/update operators ($where, $ne, $gt, etc.) and prototype pollution keys
      if (key.startsWith('$') || FORBIDDEN_KEYS.has(key) || key.includes('\0')) {
        continue;
      }
      clean[key] = sanitizeValue(val, depth + 1);
    }
    return clean;
  }
  if (typeof input === 'string') {
    return input.replace(/\0/g, '');
  }
  return input;
}

export function sanitizeRequest(req: Request, _res: Response, next: NextFunction): void {
  // Never alter raw webhook bodies used for HMAC signature checks
  if (req.originalUrl.includes('/webhooks/')) {
    next();
    return;
  }

  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query) as Request['query'];
  }
  next();
}
