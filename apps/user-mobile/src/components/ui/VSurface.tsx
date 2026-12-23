import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';

export const VCard: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({
  children,
  style,
}) => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const VBadge: React.FC<{
  label: string;
  tone?: 'blue' | 'violet' | 'cyan' | 'success' | 'warning';
}> = ({ label, tone = 'blue' }) => {
  const { theme } = useTheme();
  const bgMap = {
    blue: theme.infoSoft,
    violet: '#F3EEFF',
    cyan: '#ECFEFF',
    success: theme.successSoft,
    warning: theme.warningSoft,
  };
  const fgMap = {
    blue: theme.secondary,
    violet: theme.accent,
    cyan: '#0E7490',
    success: theme.success,
    warning: theme.warning,
  };
  return (
    <View style={[styles.badge, { backgroundColor: bgMap[tone] }]}>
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
            style={[styles.backBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <Ionicons name="chevron-back" size={20} color={theme.textPrimary} />
          </TouchableOpacity>
        )}
        <View>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>{title}</Text>
          {subtitle && (
            <Text style={[styles.headerSub, { color: theme.textSecondary }]}>{subtitle}</Text>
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
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 2,
  },
});
