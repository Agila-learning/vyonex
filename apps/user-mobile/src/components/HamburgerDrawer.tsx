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

const DRAWER_WIDTH = Math.min(310, Math.round(Dimensions.get('window').width * 0.82));

export interface DrawerActionItem {
  key: string;
  label: string;
  subtitle?: string;
  icon: keyof typeof Ionicons.glyphMap;
  badge?: string;
  onPress: () => void;
}

interface HamburgerDrawerProps {
  visible: boolean;
  onClose: () => void;
  items: DrawerActionItem[];
}

export const HamburgerDrawer: React.FC<HamburgerDrawerProps> = ({
  visible,
  onClose,
  items,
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
            <View style={[styles.header, { borderBottomColor: theme.divider }]}>
              <VAvatar
                name={user?.fullName ?? 'FIC'}
                imageUrl={resolveMediaUrl(user?.avatarUrl) ?? user?.avatarUrl}
                size="md"
                verified={user?.isVerified}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.brand, { color: theme.primary }]}>
                  {VYONEX_BRAND.name}
                </Text>
                <Text style={[styles.userName, { color: theme.textPrimary }]} numberOfLines={1}>
                  {user?.fullName ?? 'Member'}
                </Text>
                <Text style={[styles.roleSub, { color: theme.secondary }]}>
                  {getRoleLabel((user?.activeRole ?? 'FREELANCER') as never)}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={{ padding: 6 }}>
                <Ionicons name="close" size={22} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.list}>
              {items.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => {
                    onClose();
                    item.onPress();
                  }}
                  style={[styles.row, { borderBottomColor: theme.divider }]}
                  activeOpacity={0.75}
                >
                  <View style={[styles.iconBox, { backgroundColor: theme.surfaceSubtle }]}>
                    <Ionicons name={item.icon} size={18} color={theme.secondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: theme.textPrimary }]}>
                      {item.label}
                    </Text>
                    {item.subtitle ? (
                      <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  {item.badge ? <VBadge label={item.badge} tone="cyan" /> : null}
                  <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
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
    padding: 16,
    borderBottomWidth: 1,
  },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  userName: { fontSize: 15, fontWeight: '800' },
  roleSub: { fontSize: 11, fontWeight: '700' },
  list: { paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 14, fontWeight: '700' },
  subtitle: { fontSize: 11, marginTop: 1 },
});
