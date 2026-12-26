import React from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AdminApprovalsScreen } from './screens/AdminApprovalsScreen';
import {
  AdminNotificationsScreen,
  AdminSettingsScreen,
} from './screens/AdminAuxScreens';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import { AdminLoginScreen } from './screens/AdminLoginScreen';
import { AdminMessagesScreen } from './screens/AdminMessagesScreen';
import { AdminPlatformScreen } from './screens/AdminPlatformScreen';
import { AdminProjectsScreen } from './screens/AdminProjectsScreen';
import { AdminLeadsScreen } from './screens/AdminLeadsScreen';
import { AdminSponsorshipsScreen } from './screens/AdminSponsorshipsScreen';
import { AdminSubscriptionsScreen } from './screens/AdminSubscriptionsScreen';
import { AdminTranslationsScreen } from './screens/AdminTranslationsScreen';
import { AdminRewardsScreen } from './screens/AdminRewardsScreen';
import { AdminUsersScreen } from './screens/AdminUsersScreen';

const Tab = createBottomTabNavigator();

const AdminNavigator: React.FC = () => {
  const { isInitializing, isAuthenticated } = useAdminAuth();
  const { theme, isDark } = useTheme();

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
    <NavigationContainer>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.secondary,
          tabBarInactiveTintColor: theme.textMuted,
          tabBarStyle: {
            height: 62,
            paddingBottom: 6,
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
          name="Approvals"
          component={AdminApprovalsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="checkmark-done-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Projects"
          component={AdminProjectsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="briefcase-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Leads"
          component={AdminLeadsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="funnel-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Sponsors"
          component={AdminSponsorshipsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="megaphone-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Messages"
          component={AdminMessagesScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="chatbubbles-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Billing"
          component={AdminSubscriptionsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="card-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Translate"
          component={AdminTranslationsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="language-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Rewards"
          component={AdminRewardsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="trophy-outline" color={color} size={size} />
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
          name="Platform"
          component={AdminPlatformScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="business-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Alerts"
          component={AdminNotificationsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="notifications-outline" color={color} size={size} />
            ),
          }}
        />
        <Tab.Screen
          name="Settings"
          component={AdminSettingsScreen}
          options={{
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="settings-outline" color={color} size={size} />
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
