import crypto from 'crypto';
import { getEnv } from '../../config/env';

export interface LocalMediaTokenPayload {
  key: string;
  uid?: string;
  scope?: 'USER' | 'ADMIN';
  sid?: string;
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  return getEnv().JWT_ACCESS_SECRET;
}

export function signLocalMediaToken(params: {
  key: string;
  uid?: string;
  scope?: 'USER' | 'ADMIN';
  sid?: string;
  expiresInSeconds?: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: LocalMediaTokenPayload = {
    key: params.key,
    ...(params.uid ? { uid: params.uid } : {}),
    ...(params.scope ? { scope: params.scope } : {}),
    ...(params.sid ? { sid: params.sid } : {}),
    iat: nowSec,
    exp: nowSec + (params.expiresInSeconds ?? 1800),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyLocalMediaToken(
  token: string,
  expectedKey: string,
): { valid: boolean; reason?: 'INVALID_MEDIA_TOKEN' | 'EXPIRED_MEDIA_TOKEN'; payload?: LocalMediaTokenPayload } {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'INVALID_MEDIA_TOKEN' };
  }
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return { valid: false, reason: 'INVALID_MEDIA_TOKEN' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(providedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'INVALID_MEDIA_TOKEN' };
  }

  let parsed: LocalMediaTokenPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as LocalMediaTokenPayload;
  } catch {
    return { valid: false, reason: 'INVALID_MEDIA_TOKEN' };
  }

  if (!parsed || parsed.key !== expectedKey || typeof parsed.exp !== 'number') {
    return { valid: false, reason: 'INVALID_MEDIA_TOKEN' };
  }

  if (parsed.exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'EXPIRED_MEDIA_TOKEN' };
  }

  return { valid: true, payload: parsed };
}

export function appendLocalMediaTokenIfNeeded(
  url: string | undefined,
  storageKey: string | undefined,
  viewer?: { userId?: string; scope?: 'USER' | 'ADMIN'; sid?: string },
  expiresInSeconds?: number,
): string | undefined {
  if (!url || !storageKey) return url;
  if (!url.includes('/media/')) return url;
  const cleanUrl = url.split('?')[0];
  const token = signLocalMediaToken({
    key: storageKey,
    uid: viewer?.userId,
    scope: viewer?.scope,
    sid: viewer?.sid,
    expiresInSeconds: expiresInSeconds ?? 1800,
  });
  return `${cleanUrl}?token=${encodeURIComponent(token)}`;
}
