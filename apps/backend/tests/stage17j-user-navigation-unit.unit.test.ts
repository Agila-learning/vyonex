import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildNotificationNavigationAction,
  extractActiveMainTab,
  FULLSCREEN_AUTHENTICATED_ROUTES,
  MAIN_TAB_NAMES,
  resolveDefaultTabForScreen,
} from '../../user-mobile/src/lib/navigationHelpers';
import { resolveUserNotificationRoute } from '../../user-mobile/src/lib/notificationRouting';

const USER_MOBILE_APP_TSX = path.resolve(process.cwd(), '../user-mobile/src/App.tsx');

describe('Stage 17J: User Mobile Persistent Bottom Navigation Architecture (Unit)', () => {
  it('defines all 5 primary tabs cleanly and isolates intentionally full-screen auth/OTP/story routes', () => {
    expect(MAIN_TAB_NAMES).toEqual(['Home', 'Discover', 'Create', 'Opportunities', 'Profile']);
    expect(FULLSCREEN_AUTHENTICATED_ROUTES.has('UploadStory')).toBe(true);
    expect(FULLSCREEN_AUTHENTICATED_ROUTES.has('VerifyEmail')).toBe(true);
    expect(FULLSCREEN_AUTHENTICATED_ROUTES.has('Chat')).toBe(false);
    expect(FULLSCREEN_AUTHENTICATED_ROUTES.has('Notifications')).toBe(false);
    expect(FULLSCREEN_AUTHENTICATED_ROUTES.has('ProfileViews')).toBe(false);
  });

  it('extracts active tab from nested NavigationContainer root state cleanly', () => {
    const mockState = {
      index: 0,
      routes: [
        {
          name: 'MainTabs',
          state: {
            index: 3,
            routes: [
              { name: 'Home' },
              { name: 'Discover' },
              { name: 'Create' },
              { name: 'Opportunities' },
              { name: 'Profile' },
            ],
          },
        },
      ],
    };
    expect(extractActiveMainTab(mockState)).toBe('Opportunities');
    expect(extractActiveMainTab({ index: 0, routes: [{ name: 'UploadStory' }] })).toBeNull();
    expect(extractActiveMainTab(null)).toBeNull();
  });

  it('routes notification deep links inside MainTabs with initial:false so bottom bar and Back stack persist', () => {
    const chatTarget = resolveUserNotificationRoute({
      type: 'NEW_DIRECT_MESSAGE',
      entityType: 'CONVERSATION',
      entityId: '65f001122334455667788990',
    });
    expect(chatTarget).not.toBeNull();

    // Preserves active tab when user taps notification while browsing Discover
    expect(buildNotificationNavigationAction(chatTarget!, 'Discover')).toEqual({
      type: 'NESTED',
      rootScreen: 'MainTabs',
      tab: 'Discover',
      screen: 'Chat',
      params: { conversationId: '65f001122334455667788990' },
      initial: false,
    });

    // Cold-start (null activeTab) maps semantic categories cleanly
    expect(buildNotificationNavigationAction(chatTarget!, null)).toEqual({
      type: 'NESTED',
      rootScreen: 'MainTabs',
      tab: 'Home',
      screen: 'Chat',
      params: { conversationId: '65f001122334455667788990' },
      initial: false,
    });

    expect(resolveDefaultTabForScreen('JobsHub')).toBe('Opportunities');
    expect(resolveDefaultTabForScreen('ProjectDetails')).toBe('Opportunities');
    expect(resolveDefaultTabForScreen('ProfileViews')).toBe('Profile');
    expect(resolveDefaultTabForScreen('RewardsHub')).toBe('Profile');
    expect(resolveDefaultTabForScreen('Notifications')).toBe('Home');

    // Story feed target resolves to Home tab
    expect(buildNotificationNavigationAction({ screen: 'Tabs' }, 'Profile')).toEqual({
      type: 'TAB',
      tab: 'Home',
    });

    // Full-screen routes remain on RootStack without tab bar
    expect(
      buildNotificationNavigationAction({ screen: 'VerifyEmail', params: { initialToken: 'abc' } }, 'Home'),
    ).toEqual({
      type: 'ROOT',
      screen: 'VerifyEmail',
      params: { initialToken: 'abc' },
    });
    expect(buildNotificationNavigationAction({ screen: 'UploadStory' }, 'Home')).toEqual({
      type: 'ROOT',
      screen: 'UploadStory',
      params: undefined,
    });
  });

  it('wires all 5 nested tab stacks via shared renderSharedDetailScreens and configures keyboard/safe-area/back behavior in App.tsx', () => {
    const src = fs.readFileSync(USER_MOBILE_APP_TSX, 'utf8');

    expect(src).toContain('renderSharedDetailScreens(HomeStack)');
    expect(src).toContain('renderSharedDetailScreens(DiscoverStack)');
    expect(src).toContain('renderSharedDetailScreens(CreateStack)');
    expect(src).toContain('renderSharedDetailScreens(OpportunitiesStack)');
    expect(src).toContain('renderSharedDetailScreens(ProfileStack)');

    expect(src).toContain('backBehavior="initialRoute"');
    expect(src).toContain("tabBarHideOnKeyboard: Platform.OS !== 'web'");
    expect(src).toContain('height: 64 + bottomInset');
    expect(src).toContain('paddingBottom: 8 + bottomInset');

    // RootStack contains only MainTabs + intentional full-screen UploadStory and VerifyEmail
    const rootBlockMatch = src.match(/<RootStack\.Navigator[\s\S]*?<\/RootStack\.Navigator>/);
    expect(rootBlockMatch).not.toBeNull();
    const rootBlock = rootBlockMatch![0];
    expect(rootBlock).toContain('name="MainTabs"');
    expect(rootBlock).toContain('name="UploadStory"');
    expect(rootBlock).toContain('name="VerifyEmail"');
    expect(rootBlock).not.toContain('name="Chat"');
    expect(rootBlock).not.toContain('name="Notifications"');
    expect(rootBlock).not.toContain('name="JobsHub"');
    expect(rootBlock).not.toContain('name="ProfileViews"');
  });
});
