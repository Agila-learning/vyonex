export interface UserNotificationRouteTarget {
  screen: string;
  params?: Record<string, unknown>;
}

const SUBSCRIPTION_ENTITIES = new Set([
  'SUBSCRIPTION',
  'SUBSCRIPTION_PAYMENT',
  'SUBSCRIPTION_MANDATE',
  'SUBSCRIPTION_REFUND',
  'SUBSCRIPTION_INVOICE',
]);

const REWARD_ENTITIES = new Set([
  'REWARD',
  'REWARD_WALLET',
  'REWARD_REDEMPTION',
  'REWARD_COUPON',
  'REWARD_ACHIEVEMENT',
  'REWARD_EXPERIENCE',
  'REFERRAL',
]);

export function resolveUserNotificationRoute(
  data: unknown,
): UserNotificationRouteTarget | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }
  const payload = data as Record<string, unknown>;
  const type = typeof payload.type === 'string' ? payload.type.trim() : '';
  const entityType = typeof payload.entityType === 'string' ? payload.entityType.trim() : '';
  const entityId = typeof payload.entityId === 'string' ? payload.entityId.trim() : '';
  const notificationId =
    typeof payload.notificationId === 'string' ? payload.notificationId.trim() : '';

  if (!type && !entityType && !notificationId) {
    return null;
  }

  if (entityType === 'CONVERSATION' && entityId) {
    return { screen: 'Chat', params: { conversationId: entityId } };
  }
  if (entityType === 'PROJECT' && entityId) {
    return { screen: 'ProjectDetails', params: { projectId: entityId } };
  }
  if (entityType === 'LEAD' && entityId) {
    return { screen: 'LeadDetail', params: { leadId: entityId } };
  }
  if (entityType === 'CAMPAIGN' && entityId) {
    return { screen: 'CampaignDetails', params: { campaignId: entityId } };
  }
  if (
    (entityType === 'CAMPAIGN_COLLABORATION' || entityType === 'COLLABORATION') &&
    entityId
  ) {
    return { screen: 'CampaignWorkspace', params: { collaborationId: entityId } };
  }
  if (entityType === 'VIDEO_TRANSLATION' && entityId) {
    return { screen: 'VideoTranslationManager', params: { videoId: entityId } };
  }
  if (SUBSCRIPTION_ENTITIES.has(entityType)) {
    return { screen: 'SubscriptionHub' };
  }
  if (entityType === 'SCRATCH_CARD' || type === 'SCRATCH_CARD_UNLOCKED') {
    return {
      screen: 'RewardsHub',
      ...(entityId ? { params: { focusScratchCardId: entityId } } : {}),
    };
  }
  if (REWARD_ENTITIES.has(entityType)) {
    return { screen: 'RewardsHub' };
  }
  if (type === 'CONNECTION_REQUEST_RECEIVED' || entityType === 'CONNECTION_REQUEST') {
    return { screen: 'NetworkHub', params: { initialTab: 'requests' } };
  }
  if (entityType === 'PROFILE_VIEW' || type === 'PROFILE_VIEWED') {
    return { screen: 'ProfileViews' };
  }
  if (entityType === 'PROFILE' && entityId) {
    return { screen: 'PublicProfile', params: { userId: entityId } };
  }
  if ((entityType === 'JOB' || entityType === 'JOB_APPLICATION') && entityId) {
    return { screen: 'JobDetails', params: { jobId: entityId } };
  }
  if (entityType === 'POST') {
    return { screen: 'FeedPosts' };
  }
  if (entityType === 'STORY') {
    return { screen: 'Tabs' };
  }
  if (entityType === 'ROLE_VERIFICATION') {
    return { screen: 'RoleVerification', params: {} };
  }

  return { screen: 'Notifications' };
}

export function parseDeepLinkToken(url: string | null | undefined, routeName: 'verify-email' | 'reset-password'): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    const isVyonexScheme = scheme === 'vyonex';
    const isHttpScheme = scheme === 'https' || scheme === 'http';
    if (!isVyonexScheme && !isHttpScheme) {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    const isMatchingRoute =
      (isVyonexScheme && (host === routeName || pathname === routeName)) ||
      (isHttpScheme && pathname === routeName);
    if (!isMatchingRoute) {
      return null;
    }

    const token = parsed.searchParams.get('token')?.trim() ?? '';
    if (token.length < 20 || /\s/.test(token)) {
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function parseVerificationDeepLink(url: string | null | undefined): string | null {
  return parseDeepLinkToken(url, 'verify-email');
}

export function parseResetPasswordDeepLink(url: string | null | undefined): string | null {
  return parseDeepLinkToken(url, 'reset-password');
}
