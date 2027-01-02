import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { getRoleLabel } from '@vyonex/shared-utils';
import { VAvatar, VBadge } from './ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl } from '../lib/api';

const DRAWER_WIDTH = Math.min(320, Math.round(Dimensions.get('window').width * 0.84));

export interface DrawerActionItem {
  key: string;
  label: string;
  subtitle?: string;
  icon: keyof typeof Ionicons.glyphMap;
  badge?: string;
  onPress: () => void;
}

export interface DrawerSection {
  title: string;
  items: DrawerActionItem[];
}

interface HamburgerDrawerProps {
  visible: boolean;
  onClose: () => void;
  sections?: DrawerSection[];
  items?: DrawerActionItem[];
  activeKey?: string;
  onLogout?: () => void;
}

export const HamburgerDrawer: React.FC<HamburgerDrawerProps> = ({
  visible,
  onClose,
  sections,
  items = [],
  activeKey,
  onLogout,
}) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const slideX = useRef(new Animated.Value(-DRAWER_WIDTH)).current;

  useEffect(() => {
    Animated.timing(slideX, {
      toValue: visible ? 0 : -DRAWER_WIDTH,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [visible, slideX]);

  if (!visible) return null;

  const normalizedSections: DrawerSection[] =
    sections && sections.length > 0
      ? sections.filter((sec) => sec.items.length > 0)
      : items.length > 0
        ? [{ title: 'Navigation', items }]
        : [];

  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === 'web' ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[
            styles.drawer,
            {
              width: DRAWER_WIDTH,
              backgroundColor: theme.surface,
              borderRightColor: theme.border,
              transform: [{ translateX: slideX }],
            },
          ]}
        >
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom', 'left']}>
            {/* Profile Summary Header */}
            <View style={[styles.header, { borderBottomColor: theme.divider, backgroundColor: theme.surfaceSubtle }]}>
              <VAvatar
                name={user?.fullName ?? 'FIC'}
                imageUrl={resolveMediaUrl(user?.avatarUrl) ?? user?.avatarUrl}
                size="md"
                verified={user?.isVerified}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.brand, { color: theme.primary }]}>
                  {VYONEX_BRAND.name}
                </Text>
                <Text style={[styles.userName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {user?.fullName ?? 'Member'}
                </Text>
                <Text style={[styles.roleSub, { color: theme.secondary }]} numberOfLines={1}>
                  {getRoleLabel((user?.activeRole ?? 'FREELANCER') as never)}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                accessibilityLabel="Close menu"
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={22} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
            >
              {normalizedSections.map((section) => (
                <View key={section.title} style={styles.sectionBlock}>
                  <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
                    {section.title}
                  </Text>
                  <View style={[styles.sectionCard, { borderColor: theme.border, backgroundColor: theme.background }]}>
                    {section.items.map((item, idx) => {
                      const isActive = Boolean(activeKey && activeKey === item.key);
                      const isLast = idx === section.items.length - 1;
                      return (
                        <TouchableOpacity
                          key={item.key}
                          onPress={() => {
                            onClose();
                            item.onPress();
                          }}
                          style={[
                            styles.row,
                            !isLast && { borderBottomWidth: 1, borderBottomColor: theme.divider },
                            isActive && { backgroundColor: theme.infoSoft },
                          ]}
                          activeOpacity={0.75}
                          accessibilityRole="menuitem"
                        >
                          <View
                            style={[
                              styles.iconBox,
                              { backgroundColor: isActive ? theme.secondary : theme.surface },
                            ]}
                          >
                            <Ionicons
                              name={item.icon}
                              size={17}
                              color={isActive ? '#FFFFFF' : theme.secondary}
                            />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text
                              style={[
                                styles.label,
                                { color: isActive ? theme.secondary : theme.textPrimary },
                              ]}
                              numberOfLines={1}
                            >
                              {item.label}
                            </Text>
                            {item.subtitle ? (
                              <Text
                                style={[styles.subtitle, { color: theme.textMuted }]}
                                numberOfLines={1}
                              >
                                {item.subtitle}
                              </Text>
                            ) : null}
                          </View>
                          {item.badge ? <VBadge label={item.badge} tone="cyan" /> : null}
                          <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>

            {/* Visually Separate Logout Footer */}
            {onLogout && (
              <View style={[styles.footer, { borderTopColor: theme.divider, backgroundColor: theme.surface }]}>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onLogout();
                  }}
                  style={[styles.logoutBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Logout"
                >
                  <Ionicons name="log-out-outline" size={18} color="#DC2626" />
                  <Text style={styles.logoutText}>Logout</Text>
                </TouchableOpacity>
              </View>
            )}
          </SafeAreaView>
        </Animated.View>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(15,23,42,0.55)',
  },
  drawer: {
    height: '100%',
    borderRightWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  userName: { fontSize: 15, fontWeight: '800' },
  roleSub: { fontSize: 11.5, fontWeight: '700', marginTop: 1 },
  list: { paddingHorizontal: 12, paddingVertical: 12, gap: 14, paddingBottom: 24 },
  sectionBlock: { gap: 6 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
  },
  sectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 13.5, fontWeight: '700' },
  subtitle: { fontSize: 11, marginTop: 1 },
  footer: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  logoutText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '800',
  },
});
