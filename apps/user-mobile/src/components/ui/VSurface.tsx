import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';

export const VCard: React.FC<{
  children: React.ReactNode;
  style?: ViewStyle;
  flat?: boolean;
}> = ({ children, style, flat = false }) => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
        !flat && SHADOWS.sm,
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const VBadge: React.FC<{
  label: string;
  tone?: 'blue' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger' | 'navy';
  dot?: boolean;
}> = ({ label, tone = 'blue', dot = false }) => {
  const { theme } = useTheme();
  const bgMap = {
    blue: theme.infoSoft,
    violet: theme.violetSoft,
    cyan: theme.cyanSoft,
    success: theme.successSoft,
    warning: theme.warningSoft,
    danger: theme.dangerSoft,
    navy: theme.navySoft,
  };
  const fgMap = {
    blue: theme.secondary,
    violet: theme.accent,
    cyan: '#0E7490',
    success: theme.success,
    warning: theme.warning,
    danger: theme.danger,
    navy: theme.primary,
  };
  return (
    <View style={[styles.badge, { backgroundColor: bgMap[tone] }]}>
      {dot && <View style={[styles.dot, { backgroundColor: fgMap[tone] }]} />}
      <Text style={[styles.badgeText, { color: fgMap[tone] }]}>{label}</Text>
    </View>
  );
};

export const VHeader: React.FC<{
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightElement?: React.ReactNode;
}> = ({ title, subtitle, onBack, rightElement }) => {
  const { theme } = useTheme();
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {onBack && (
          <TouchableOpacity
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={[styles.backBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Ionicons name="chevron-back" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
        )}
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle && (
            <Text style={[styles.headerSub, { color: theme.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
        </View>
      </View>
      {rightElement}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 16,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    marginTop: 2,
  },
});
