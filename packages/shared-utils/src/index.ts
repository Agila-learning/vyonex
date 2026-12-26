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
  district?: string;
  state?: string;
  country?: string;
  pinCode?: string;
}): string {
  if (!location) return 'Location not set';
  const parts = [location.city, location.district, location.state, location.country].filter(
    (part): part is string => Boolean(part && part.trim().length > 0),
  );
  const base = parts.length > 0 ? parts.join(', ') : 'Location not set';
  return location.pinCode ? `${base} - ${location.pinCode}` : base;
}

export function isValidIndianPinCode(pinCode?: string): boolean {
  if (!pinCode) return false;
  return /^[1-9]\d{5}$/.test(pinCode.trim());
}

export function isValidIndianPhoneNumber(phone?: string): boolean {
  if (!phone) return false;
  return /^(?:\+91|91|0)?[6-9]\d{9}$/.test(phone.replace(/[\s()-]/g, ''));
}

export function normalizeIndianPhoneNumber(phone: string): string {
  const digits = phone.replace(/[\s()-]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(digits)) return digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return phone.trim();
}

export function slugifyBusinessCategory(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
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

export function rupeesToPaise(amountInr: number): number {
  if (!Number.isFinite(amountInr) || amountInr < 0) return 0;
  return Math.round(amountInr * 100);
}

export function formatPaiseInr(amountPaise: number): string {
  const safePaise = Math.round(amountPaise);
  const rupees = safePaise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safePaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function calculateProjectCommissionPaise(
  grossEligibleAmountPaise: number,
  commissionRateBps: number,
): {
  grossPaise: number;
  commissionBps: number;
  commissionPaise: number;
  netOwnerPaise: number;
} {
  const grossPaise = Math.max(0, Math.round(grossEligibleAmountPaise));
  const commissionBps = Math.max(0, Math.min(10000, Math.round(commissionRateBps)));
  const commissionPaise = Math.round((grossPaise * commissionBps) / 10000);
  const netOwnerPaise = Math.max(0, grossPaise - commissionPaise);
  return { grossPaise, commissionBps, commissionPaise, netOwnerPaise };
}

export function calculateRefundCommissionAdjustmentPaise(params: {
  originalGrossPaise: number;
  originalCommissionPaise: number;
  previouslyRefundedPaise: number;
  previouslyReversedCommissionPaise: number;
  refundAmountPaise: number;
  commissionBps: number;
}): {
  refundAmountPaise: number;
  commissionAdjustmentPaise: number;
  netOwnerAdjustmentPaise: number;
  isFullRefund: boolean;
} {
  const remainingGross = Math.max(0, params.originalGrossPaise - params.previouslyRefundedPaise);
  const boundedRefund = Math.min(remainingGross, Math.max(0, Math.round(params.refundAmountPaise)));
  const remainingCommission = Math.max(
    0,
    params.originalCommissionPaise - params.previouslyReversedCommissionPaise,
  );
  const isFullRefund = boundedRefund >= remainingGross;
  const proportionalCommission = isFullRefund
    ? remainingCommission
    : Math.min(
        remainingCommission,
        Math.round((boundedRefund * Math.max(0, Math.round(params.commissionBps))) / 10000),
      );
  const netOwnerAdjustmentPaise = Math.max(0, boundedRefund - proportionalCommission);
  return {
    refundAmountPaise: boundedRefund,
    commissionAdjustmentPaise: proportionalCommission,
    netOwnerAdjustmentPaise,
    isFullRefund,
  };
}
