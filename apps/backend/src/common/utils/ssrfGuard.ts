import net from 'net';
import { BadRequestError } from '../errors/AppError';

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

export function assertSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestError('Malformed external URL', 'INVALID_URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BadRequestError('Only HTTP/HTTPS external URLs are allowed', 'UNSAFE_URL_SCHEME');
  }

  // Normalize IPv6 brackets (e.g. "[::1]" -> "::1") and strip zone indices
  const rawHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const host = rawHost.split('%')[0] ?? rawHost;

  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    /^\d+$/.test(host) ||
    /^0x[0-9a-f]+$/i.test(host)
  ) {
    throw new BadRequestError('Internal or loopback target URLs are blocked', 'SSRF_BLOCKED');
  }

  if (host.startsWith('::ffff:')) {
    const mappedV4 = host.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4) && isPrivateIpv4(mappedV4)) {
      throw new BadRequestError('IPv4-mapped internal target URLs are blocked', 'SSRF_BLOCKED');
    }
  }

  if (net.isIPv4(host) && isPrivateIpv4(host)) {
    throw new BadRequestError('Private/link-local IP targets are blocked', 'SSRF_BLOCKED');
  }

  return parsed;
}
