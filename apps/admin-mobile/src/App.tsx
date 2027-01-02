import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { adminMobileApi } from './lib/api';
import {
  AdminNotificationTarget,
  ensureAdminNotificationChannel,
  subscribeAdminForegroundPushMessages,
  subscribeAdminNotificationTaps,
} from './lib/pushNotifications';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import {
  AdminModerationHubScreen,
  AdminMoreHubScreen,
} from './screens/AdminHubScreens';
import { AdminLoginScreen } from './screens/AdminLoginScreen';
import { AdminUsersScreen } from './screens/AdminUsersScreen';

const Tab = createBottomTabNavigator();
const adminNavRef = createNavigationContainerRef<Record<string, unknown>>();

const AdminNavigator: React.FC = () => {
  const { isInitializing, isAuthenticated } = useAdminAuth();
  const { theme, isDark } = useTheme();
  const [navReady, setNavReady] = useState(false);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);
  const pendingTargetRef = useRef<AdminNotificationTarget | null>(null);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadAlertsCount(0);
      return;
    }
    const res = await adminMobileApi.notifications.unreadCount().catch(() => null);
    if (res) {
      setUnreadAlertsCount(res.data.unreadCount);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void refreshUnreadCount();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshUnreadCount();
    });
    return () => sub.remove();
  }, [refreshUnreadCount]);

  const flushPendingAdminRoute = useCallback(() => {
    if (!isAuthenticated || !navReady || !adminNavRef.isReady()) return;
    const nextTarget = pendingTargetRef.current;
    if (!nextTarget) return;
    pendingTargetRef.current = null;
    (adminNavRef.navigate as (routeName: string, params?: Record<string, unknown>) => void)(
      nextTarget.tab,
      nextTarget.screen ? { screen: nextTarget.screen } : undefined,
    );
  }, [isAuthenticated, navReady]);

  useEffect(() => {
    void ensureAdminNotificationChannel();
    const foregroundCleanup = subscribeAdminForegroundPushMessages();
    const tapCleanup = subscribeAdminNotificationTaps((target) => {
      pendingTargetRef.current = target;
      flushPendingAdminRoute();
    });
    return () => {
      foregroundCleanup();
      tapCleanup();
    };
  }, [flushPendingAdminRoute]);

  useEffect(() => {
    flushPendingAdminRoute();
  }, [flushPendingAdminRoute]);

  if (isInitializing) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.background,
        }}
      >
        <ActivityIndicator size="large" color={theme.secondary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <AdminLoginScreen />
      </>
    );
  }

  return (
    <NavigationContainer
      ref={adminNavRef}
      onReady={() => {
        setNavReady(true);
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.secondary,
          tabBarInactiveTintColor: theme.textMuted,
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: '700',
          },
          tabBarStyle: {
            height: 64,
            paddingBottom: 8,
            paddingTop: 6,
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
          },
        }}
      >
        <Tab.Screen
          name="Dashboard"
          component={AdminDashboardScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="speedometer-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Users"
          component={AdminUsersScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="people-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Moderation"
          component={AdminModerationHubScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="shield-checkmark-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="More"
          component={AdminMoreHubScreen}
          options={{
            tabBarBadge: unreadAlertsCount > 0 ? (unreadAlertsCount > 9 ? '9+' : unreadAlertsCount) : undefined,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="grid-outline" color={color} size={size} />
            ),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
};

export default function App() {
  const content = (
    <SafeAreaProvider>
      <ThemeProvider>
        <AdminAuthProvider>
          <AdminNavigator />
        </AdminAuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webBackdrop}>
        <View style={styles.webViewport}>{content}</View>
      </View>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    width: '100%',
    height: '100vh' as unknown as number,
    backgroundColor: '#0A1120',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webViewport: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    height: '100vh' as unknown as number,
    maxHeight: '100vh' as unknown as number,
    overflow: 'hidden',
    backgroundColor: '#0D172B',
  },
});
