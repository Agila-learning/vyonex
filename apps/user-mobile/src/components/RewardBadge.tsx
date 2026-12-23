import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { RewardLevelKey } from '@vyonex/shared-types';

const LEVEL_THEME: Record<
  RewardLevelKey,
  { colors: [string, string]; label: string; textColor: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  BRONZE: { colors: ['#B87333', '#7C4819'], label: 'Bronze', textColor: '#FFFFFF', icon: 'shield-outline' },
  SILVER: { colors: ['#CBD5E1', '#64748B'], label: 'Silver', textColor: '#0F172A', icon: 'shield-half-outline' },
  GOLD: { colors: ['#FDE68A', '#B45309'], label: 'Gold', textColor: '#1E1B0A', icon: 'medal-outline' },
  PLATINUM: { colors: ['#E2E8F0', '#356DF3'], label: 'Platinum', textColor: '#0F172A', icon: 'ribbon-outline' },
  DIAMOND: { colors: ['#35C9D0', '#8055E8'], label: 'Diamond', textColor: '#FFFFFF', icon: 'diamond-outline' },
};

export const RewardBadge: React.FC<{
  level: RewardLevelKey;
  compact?: boolean;
}> = ({ level, compact = false }) => {
  const cfg = LEVEL_THEME[level] ?? LEVEL_THEME.BRONZE;
  return (
    <LinearGradient
      colors={cfg.colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.badge, compact && styles.compactBadge]}
    >
      <Ionicons name={cfg.icon} size={compact ? 11 : 14} color={cfg.textColor} />
      <Text style={[styles.text, compact && styles.compactText, { color: cfg.textColor }]}>
        {cfg.label}
      </Text>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  compactBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    gap: 3,
  },
  text: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  compactText: { fontSize: 10, fontWeight: '700' },
});
