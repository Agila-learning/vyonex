export interface UserNotificationRouteTarget {
  screen: string;
  params?: Record<string, unknown>;
}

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
  if (entityType === 'SUBSCRIPTION') {
    return { screen: 'SubscriptionHub' };
  }
  if (entityType === 'REWARD') {
    return { screen: 'RewardsHub' };
  }

  return { screen: 'Notifications' };
}

export function parseVerificationDeepLink(url: string | null | undefined): string | null {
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
    const isVerifyRoute =
      (isVyonexScheme && (host === 'verify-email' || pathname === 'verify-email')) ||
      (isHttpScheme && pathname === 'verify-email');
    if (!isVerifyRoute) {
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
