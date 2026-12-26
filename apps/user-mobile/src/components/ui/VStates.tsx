import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  DimensionValue,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MOTION, RADII } from '@vyonex/design-tokens';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from './useReducedMotion';
import { VButton } from './VButton';

export const VLoading: React.FC<{ message?: string }> = ({ message = 'Loading...' }) => {
  const { theme } = useTheme();
  return (
    <View style={[styles.center, { backgroundColor: theme.background }]}>
      <ActivityIndicator size="large" color={theme.secondary} />
      <Text style={[styles.loadingText, { color: theme.textSecondary }]}>{message}</Text>
    </View>
  );
};

export const VSkeleton: React.FC<{
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}> = ({ width = '100%', height = 16, borderRadius = RADII.sm, style }) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    if (reducedMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: MOTION.shimmerMs / 2, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: MOTION.shimmerMs / 2, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reducedMotion]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: theme.shimmerBase,
          opacity,
        },
        style,
      ]}
    />
  );
};

export const VCardSkeleton: React.FC = () => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.skeletonCard,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={styles.skeletonRow}>
        <VSkeleton width={42} height={42} borderRadius={21} />
        <View style={{ flex: 1, gap: 6 }}>
          <VSkeleton width="55%" height={14} />
          <VSkeleton width="35%" height={11} />
        </View>
      </View>
      <VSkeleton width="90%" height={14} />
      <VSkeleton width="72%" height={12} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <VSkeleton width={72} height={24} borderRadius={999} />
        <VSkeleton width={84} height={24} borderRadius={999} />
      </View>
    </View>
  );
};

export const VFeedSkeleton: React.FC = () => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.skeletonCard,
        { backgroundColor: theme.surface, borderColor: theme.border, gap: 14 },
      ]}
    >
      <View style={styles.skeletonRow}>
        <VSkeleton width={40} height={40} borderRadius={20} />
        <View style={{ flex: 1, gap: 6 }}>
          <VSkeleton width="48%" height={14} />
          <VSkeleton width="32%" height={11} />
        </View>
        <VSkeleton width={76} height={30} borderRadius={999} />
      </View>
      <VSkeleton width="100%" height={220} borderRadius={RADII.lg} />
      <VSkeleton width="80%" height={14} />
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <VSkeleton width={52} height={24} borderRadius={8} />
        <VSkeleton width={52} height={24} borderRadius={8} />
        <VSkeleton width={52} height={24} borderRadius={8} />
      </View>
    </View>
  );
};

export const VSuccessBanner: React.FC<{ title: string; subtitle?: string }> = ({
  title,
  subtitle,
}) => {
  const { theme } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.successBanner,
        { backgroundColor: theme.successSoft, borderColor: theme.success },
      ]}
    >
      <Ionicons name="checkmark-circle" size={20} color={theme.success} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.successTitle, { color: theme.success }]}>{title}</Text>
        {subtitle && (
          <Text style={[styles.successSub, { color: theme.textSecondary }]}>{subtitle}</Text>
        )}
      </View>
    </View>
  );
};

export const VEmptyState: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => {
  const { theme } = useTheme();
  return (
    <View style={[styles.emptyBox, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={[styles.emptyOuterHalo, { backgroundColor: theme.surfaceSubtle }]}>
        <View style={[styles.iconCircle, { backgroundColor: theme.infoSoft }]}>
          <Ionicons name={icon} size={28} color={theme.secondary} />
        </View>
        <View style={[styles.emptyAccentDot, { backgroundColor: theme.highlight }]} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>{title}</Text>
      <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{description}</Text>
      {actionLabel && onAction && (
        <VButton title={actionLabel} onPress={onAction} style={{ marginTop: 14 }} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '500',
  },
  skeletonCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
  },
  successTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  successSub: {
    fontSize: 12,
    marginTop: 2,
  },
  emptyBox: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
  },
  emptyOuterHalo: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    position: 'relative',
  },
  emptyAccentDot: {
    position: 'absolute',
    right: 6,
    top: 8,
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
});
