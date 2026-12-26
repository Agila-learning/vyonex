import { z } from 'zod';

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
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
