import {
  ACCOUNT_ROLES,
  AccountRole,
  PermissionKey,
  ROLE_METADATA,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';

export function isUserAssignableRole(role: string): role is AccountRole {
  return (USER_ASSIGNABLE_ROLES as readonly string[]).includes(role);
}

export function isSuperAdminRole(role: AccountRole): boolean {
  return role === ACCOUNT_ROLES.SUPER_ADMIN;
}

export function getRoleLabel(role: AccountRole): string {
  return ROLE_METADATA[role]?.label ?? role;
}

export function hasAllPermissions(
  userPermissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): boolean {
  if (required.length === 0) return true;
  const set = new Set(userPermissions);
  return required.every((perm) => set.has(perm));
}

export function hasAnyPermission(
  userPermissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): boolean {
  if (required.length === 0) return true;
  const set = new Set(userPermissions);
  return required.some((perm) => set.has(perm));
}

export function formatLocation(location?: {
  city?: string;
  state?: string;
  country?: string;
}): string {
  if (!location) return 'Location not set';
  const parts = [location.city, location.state, location.country].filter(
    (part): part is string => Boolean(part && part.trim().length > 0),
  );
  return parts.length > 0 ? parts.join(', ') : 'Location not set';
}

export function getInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'VX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatCurrencyInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function sanitizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const cleaned = raw.trim().replace(/^#+/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

export function formatCompactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(value);
}

export function formatDurationSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
