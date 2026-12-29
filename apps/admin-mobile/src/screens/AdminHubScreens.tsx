import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AdminCard } from '../components/ui';
import { useTheme } from '../context/ThemeContext';
import {
  ADMIN_MODERATION_SCREENS,
  ADMIN_MORE_SCREENS,
  AdminModerationSubScreen,
  AdminMoreSubScreen,
} from '../lib/notificationRouting';
import { AdminApprovalsScreen } from './AdminApprovalsScreen';
import { AdminNotificationsScreen, AdminSettingsScreen } from './AdminAuxScreens';
import { AdminLeadsScreen } from './AdminLeadsScreen';
import { AdminMessagesScreen } from './AdminMessagesScreen';
import { AdminPlatformScreen } from './AdminPlatformScreen';
import { AdminProjectsScreen } from './AdminProjectsScreen';
import { AdminRewardsScreen } from './AdminRewardsScreen';
import { AdminSponsorshipsScreen } from './AdminSponsorshipsScreen';
import { AdminSubscriptionsScreen } from './AdminSubscriptionsScreen';
import { AdminTranslationsScreen } from './AdminTranslationsScreen';

const MODERATION_ITEMS: Array<{
  key: AdminModerationSubScreen;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'Approvals', label: 'Approvals', icon: 'checkmark-done-outline' },
  { key: 'Projects', label: 'Projects', icon: 'briefcase-outline' },
  { key: 'Sponsors', label: 'Sponsorships', icon: 'megaphone-outline' },
  { key: 'Messages', label: 'Messages', icon: 'chatbubbles-outline' },
];

const MORE_ITEMS: Array<{
  key: AdminMoreSubScreen;
  label: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    key: 'Billing',
    label: 'Billing',
    subtitle: 'Subscriptions, failed payments, refunds & revenue plans',
    icon: 'card-outline',
  },
  {
    key: 'Translate',
    label: 'Translate',
    subtitle: 'Multilingual AI providers, usage analytics & subtitle reports',
    icon: 'language-outline',
  },
  {
    key: 'Rewards',
    label: 'Rewards',
    subtitle: 'Points ledger, loyalty tiers, catalog & fraud queue',
    icon: 'trophy-outline',
  },
  {
    key: 'Leads',
    label: 'Leads',
    subtitle: 'Business CRM enquiries, abuse flags & lead oversight',
    icon: 'funnel-outline',
  },
  {
    key: 'Platform',
    label: 'Platform',
    subtitle: 'Feature toggles, India defaults & operational configuration',
    icon: 'business-outline',
  },
  {
    key: 'Alerts',
    label: 'Alerts',
    subtitle: 'Administrative notifications & immutable security audit feed',
    icon: 'notifications-outline',
  },
  {
    key: 'Settings',
    label: 'Settings',
    subtitle: 'Super Admin MFA, operational health & session controls',
    icon: 'settings-outline',
  },
];

function isModerationSubScreen(val: unknown): val is AdminModerationSubScreen {
  return (
    typeof val === 'string' &&
    (ADMIN_MODERATION_SCREENS as readonly string[]).includes(val)
  );
}

function isMoreSubScreen(val: unknown): val is AdminMoreSubScreen {
  return (
    typeof val === 'string' &&
    (ADMIN_MORE_SCREENS as readonly string[]).includes(val)
  );
}

export const AdminModerationHubScreen: React.FC<{
  route?: { params?: { screen?: string } };
}> = ({ route }) => {
  const { theme } = useTheme();
  const [activeSub, setActiveSub] = useState<AdminModerationSubScreen>(
    isModerationSubScreen(route?.params?.screen) ? route!.params!.screen! : 'Approvals',
  );

  useEffect(() => {
    if (isModerationSubScreen(route?.params?.screen)) {
      setActiveSub(route!.params!.screen!);
    }
  }, [route?.params?.screen]);

  const renderSection = () => {
    switch (activeSub) {
      case 'Projects':
        return <AdminProjectsScreen />;
      case 'Sponsors':
        return <AdminSponsorshipsScreen />;
      case 'Messages':
        return <AdminMessagesScreen />;
      case 'Approvals':
      default:
        return <AdminApprovalsScreen />;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.hubHeaderSafe, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}
      >
        <Text style={[styles.hubTitle, { color: theme.textPrimary }]}>Moderation Hub</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentRow}
        >
          {MODERATION_ITEMS.map((item) => {
            const active = item.key === activeSub;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => setActiveSub(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.segmentChip,
                  {
                    backgroundColor: active ? theme.secondary : theme.background,
                    borderColor: active ? theme.secondary : theme.border,
                  },
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={15}
                  color={active ? '#FFFFFF' : theme.textSecondary}
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: active ? '#FFFFFF' : theme.textPrimary,
                  }}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </SafeAreaView>
      <View style={styles.body}>{renderSection()}</View>
    </View>
  );
};

export const AdminMoreHubScreen: React.FC<{
  route?: { params?: { screen?: string } };
  navigation?: {
    addListener?: (event: string, cb: () => void) => () => void;
    setParams?: (params: Record<string, unknown>) => void;
  };
}> = ({ route, navigation }) => {
  const { theme } = useTheme();
  const [selectedTool, setSelectedTool] = useState<AdminMoreSubScreen | null>(
    isMoreSubScreen(route?.params?.screen) ? route!.params!.screen! : null,
  );

  useEffect(() => {
    if (isMoreSubScreen(route?.params?.screen)) {
      setSelectedTool(route!.params!.screen!);
    }
  }, [route?.params?.screen]);

  useEffect(() => {
    if (!navigation?.addListener) return;
    const unsub = navigation.addListener('tabPress', () => {
      if (selectedTool) {
        setSelectedTool(null);
        navigation.setParams?.({ screen: undefined });
      }
    });
    return unsub;
  }, [navigation, selectedTool]);

  const renderToolScreen = (tool: AdminMoreSubScreen) => {
    switch (tool) {
      case 'Billing':
        return <AdminSubscriptionsScreen />;
      case 'Translate':
        return <AdminTranslationsScreen />;
      case 'Rewards':
        return <AdminRewardsScreen />;
      case 'Leads':
        return <AdminLeadsScreen />;
      case 'Platform':
        return <AdminPlatformScreen />;
      case 'Alerts':
        return <AdminNotificationsScreen />;
      case 'Settings':
        return <AdminSettingsScreen />;
    }
  };

  if (selectedTool) {
    const meta = MORE_ITEMS.find((m) => m.key === selectedTool);
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <SafeAreaView
          edges={['top', 'left', 'right']}
          style={[styles.subHeaderSafe, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}
        >
          <TouchableOpacity
            onPress={() => {
              setSelectedTool(null);
              navigation?.setParams?.({ screen: undefined });
            }}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to More menu"
          >
            <Ionicons name="chevron-back" size={20} color={theme.secondary} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.secondary }}>More</Text>
          </TouchableOpacity>
          <Text style={[styles.subHeaderTitle, { color: theme.textPrimary }]}>
            {meta?.label ?? selectedTool}
          </Text>
          <View style={{ width: 52 }} />
        </SafeAreaView>
        <View style={styles.body}>{renderToolScreen(selectedTool)}</View>
      </View>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.menuScroll}>
        <View style={styles.menuIntro}>
          <Text style={[styles.menuHeading, { color: theme.textPrimary }]}>
            Admin Tools &amp; Controls
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            Access billing, AI translations, rewards, CRM leads, platform config, alerts, and settings.
          </Text>
        </View>

        <View style={styles.menuList}>
          {MORE_ITEMS.map((item) => (
            <TouchableOpacity
              key={item.key}
              activeOpacity={0.85}
              onPress={() => setSelectedTool(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.label}`}
            >
              <AdminCard style={styles.menuCard}>
                <View style={[styles.menuIconWrap, { backgroundColor: theme.background }]}>
                  <Ionicons name={item.icon} size={20} color={theme.secondary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.menuItemTitle, { color: theme.textPrimary }]}>
                    {item.label}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 16 }}>
                    {item.subtitle}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </AdminCard>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1 },
  hubHeaderSafe: {
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingBottom: 10,
    paddingTop: 6,
    gap: 8,
  },
  hubTitle: { fontSize: 17, fontWeight: '800' },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  subHeaderSafe: {
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 52 },
  subHeaderTitle: { fontSize: 16, fontWeight: '800' },
  menuScroll: { padding: 16, gap: 14, paddingBottom: 28 },
  menuIntro: { gap: 4 },
  menuHeading: { fontSize: 20, fontWeight: '800' },
  menuList: { gap: 10 },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  menuIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemTitle: { fontSize: 15, fontWeight: '700' },
});
