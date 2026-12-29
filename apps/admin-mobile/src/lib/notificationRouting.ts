export const ADMIN_PRIMARY_TABS = ['Dashboard', 'Users', 'Moderation', 'More'] as const;
export type AdminPrimaryTabRoute = (typeof ADMIN_PRIMARY_TABS)[number];

export const ADMIN_MODERATION_SCREENS = ['Approvals', 'Projects', 'Sponsors', 'Messages'] as const;
export type AdminModerationSubScreen = (typeof ADMIN_MODERATION_SCREENS)[number];

export const ADMIN_MORE_SCREENS = [
  'Billing',
  'Translate',
  'Rewards',
  'Leads',
  'Platform',
  'Alerts',
  'Settings',
] as const;
export type AdminMoreSubScreen = (typeof ADMIN_MORE_SCREENS)[number];

export interface AdminNotificationTarget {
  tab: AdminPrimaryTabRoute;
  screen?: AdminModerationSubScreen | AdminMoreSubScreen;
}

export interface AdminDashboardShortcut {
  label: string;
  icon: 'videocam-outline' | 'people-outline' | 'megaphone-outline' | 'card-outline';
  tab: AdminPrimaryTabRoute;
  screen?: AdminModerationSubScreen | AdminMoreSubScreen;
}

export const ADMIN_DASHBOARD_SHORTCUTS: readonly AdminDashboardShortcut[] = [
  { label: 'Approvals', icon: 'videocam-outline', tab: 'Moderation', screen: 'Approvals' },
  { label: 'Users', icon: 'people-outline', tab: 'Users' },
  { label: 'Sponsors', icon: 'megaphone-outline', tab: 'Moderation', screen: 'Sponsors' },
  { label: 'Billing', icon: 'card-outline', tab: 'More', screen: 'Billing' },
] as const;

export function resolveAdminNotificationRoute(
  data: unknown,
): AdminNotificationTarget | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }
  const payload = data as Record<string, unknown>;
  const type = typeof payload.type === 'string' ? payload.type.trim() : '';
  const entityType = typeof payload.entityType === 'string' ? payload.entityType.trim() : '';
  const notificationId =
    typeof payload.notificationId === 'string' ? payload.notificationId.trim() : '';

  if (!type && !entityType && !notificationId) {
    return null;
  }

  switch (entityType) {
    case 'VIDEO':
    case 'CONTENT_REPORT':
      return { tab: 'Moderation', screen: 'Approvals' };
    case 'PROJECT':
      return { tab: 'Moderation', screen: 'Projects' };
    case 'CAMPAIGN':
    case 'SPONSORSHIP':
    case 'CAMPAIGN_COLLABORATION':
      return { tab: 'Moderation', screen: 'Sponsors' };
    case 'MESSAGE_REPORT':
    case 'CONVERSATION':
      return { tab: 'Moderation', screen: 'Messages' };
    case 'LEAD':
      return { tab: 'More', screen: 'Leads' };
    case 'SUBSCRIPTION':
      return { tab: 'More', screen: 'Billing' };
    case 'VIDEO_TRANSLATION':
    case 'TRANSLATION_JOB':
      return { tab: 'More', screen: 'Translate' };
    case 'REWARD':
      return { tab: 'More', screen: 'Rewards' };
    case 'USER':
    case 'ROLE_VERIFICATION':
      return { tab: 'Users' };
    default:
      return { tab: 'More', screen: 'Alerts' };
  }
}
