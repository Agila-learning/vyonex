import { z } from 'zod';

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeHttpUrlString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  // Preserve explicit non-http schemes so schema validation rejects unsafe protocols
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return trimmed;
  }
  // Normalize bare hostnames (e.g., www.forgeindiaconnect.com) to HTTPS
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,63}(?::\d{1,5})?(?:[/?#][^\s]*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function httpUrlSchema(message = 'Enter a valid URL starting with http:// or https://') {
  return z
    .string()
    .trim()
    .url(message)
    .refine(isSafeHttpUrl, { message: 'Only http:// and https:// URLs are allowed' });
}

export function optionalHttpUrlSchema(message = 'Enter a valid URL starting with http:// or https://') {
  return httpUrlSchema(message)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined));
}

export function normalizedOptionalHttpUrlSchema(
  message = 'Enter a valid URL (e.g. https://example.com or www.example.com)',
) {
  return z.preprocess(
    (val) => (typeof val === 'string' ? normalizeHttpUrlString(val) : val),
    z.union([z.literal(''), httpUrlSchema(message)]).optional(),
  );
}
