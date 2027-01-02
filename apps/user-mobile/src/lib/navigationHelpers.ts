import type { UserNotificationRouteTarget } from './notificationRouting';

export type MainTabName = 'Home' | 'Discover' | 'Create' | 'Opportunities' | 'Profile';

export const MAIN_TAB_NAMES: readonly MainTabName[] = [
  'Home',
  'Discover',
  'Create',
  'Opportunities',
  'Profile',
] as const;

/**
 * Authenticated routes intentionally presented full-screen above the persistent bottom tab bar
 * (story camera/media creation and email OTP verification).
 */
export const FULLSCREEN_AUTHENTICATED_ROUTES = new Set<string>([
  'UploadStory',
  'VerifyEmail',
]);

const OPPORTUNITIES_TAB_ROUTES = new Set<string>([
  'ProjectDetails',
  'CreateProject',
  'ProjectProposals',
  'ProjectWorkspace',
  'JobsHub',
  'CreateJob',
  'JobDetails',
  'CampaignMarketplace',
  'CampaignDetails',
  'CreateCampaign',
  'MyCampaigns',
  'CampaignApply',
  'CampaignApplications',
  'CampaignNegotiation',
  'CampaignWorkspace',
  'ContentSubmission',
  'CampaignAnalytics',
  'AffiliateDashboard',
  'CampaignPaymentHistory',
  'CreatorDashboard',
  'CreatorProfileForm',
  'CreatorDiscovery',
  'CreatorProfilePreview',
  'BrandProfile',
]);

const PROFILE_TAB_ROUTES = new Set<string>([
  'Settings',
  'EditProfile',
  'EditRoles',
  'SavedVideos',
  'RewardsHub',
  'RoleVerification',
  'ProfileViews',
  'SubscriptionHub',
  'SubscriptionCheckout',
  'SubscriptionBilling',
  'MyEnquiries',
]);

export function isMainTabName(name: unknown): name is MainTabName {
  return typeof name === 'string' && (MAIN_TAB_NAMES as readonly string[]).includes(name);
}

export function resolveDefaultTabForScreen(screenName: string): MainTabName {
  if (OPPORTUNITIES_TAB_ROUTES.has(screenName)) {
    return 'Opportunities';
  }
  if (PROFILE_TAB_ROUTES.has(screenName)) {
    return 'Profile';
  }
  if (screenName === 'VideoTranslationManager') {
    return 'Home';
  }
  return 'Home';
}

interface NavStateLike {
  index?: number;
  routes?: Array<{ name?: string; state?: NavStateLike }>;
}

/**
 * Finds the currently focused MainTabName inside MainTabs from the NavigationContainer root state.
 */
export function extractActiveMainTab(rootState: unknown): MainTabName | null {
  if (!rootState || typeof rootState !== 'object') return null;
  const state = rootState as NavStateLike;
  if (!Array.isArray(state.routes) || typeof state.index !== 'number') return null;
  const activeRootRoute = state.routes[state.index];
  if (!activeRootRoute) return null;
  if (activeRootRoute.name === 'MainTabs' && activeRootRoute.state) {
    const tabState = activeRootRoute.state;
    if (Array.isArray(tabState.routes) && typeof tabState.index === 'number') {
      const focusedTab = tabState.routes[tabState.index]?.name;
      if (isMainTabName(focusedTab)) {
        return focusedTab;
      }
    }
  }
  return null;
}

export type NotificationNavigationAction =
  | { type: 'ROOT'; screen: string; params?: Record<string, unknown> }
  | { type: 'TAB'; tab: MainTabName }
  | {
      type: 'NESTED';
      rootScreen: 'MainTabs';
      tab: MainTabName;
      screen: string;
      params?: Record<string, unknown>;
      initial: false;
    };

/**
 * Resolves a UserNotificationRouteTarget so cold-start deep links and notification taps
 * preserve the persistent bottom tab bar (with initial:false back-stack root preserved) unless
 * targeting an intentionally full-screen route (UploadStory / VerifyEmail).
 */
export function buildNotificationNavigationAction(
  target: UserNotificationRouteTarget,
  activeTab: MainTabName | null,
): NotificationNavigationAction {
  if (FULLSCREEN_AUTHENTICATED_ROUTES.has(target.screen)) {
    return {
      type: 'ROOT',
      screen: target.screen,
      params: target.params,
    };
  }
  if (target.screen === 'Tabs') {
    return {
      type: 'TAB',
      tab: 'Home',
    };
  }
  const resolvedTab =
    activeTab && activeTab !== 'Create'
      ? activeTab
      : resolveDefaultTabForScreen(target.screen);

  return {
    type: 'NESTED',
    rootScreen: 'MainTabs',
    tab: resolvedTab,
    screen: target.screen,
    params: target.params,
    initial: false,
  };
}
