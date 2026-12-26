import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SHADOWS } from '@vyonex/design-tokens';
import { getInitials } from '@vyonex/shared-utils';
import { useTheme } from '../../context/ThemeContext';
import { resolveMediaUrl } from '../../lib/api';

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

const AVATAR_PX: Record<AvatarSize, number> = {
  sm: 36,
  md: 44,
  lg: 60,
  xl: 82,
};

export const VAvatar: React.FC<{
  name: string;
  imageUrl?: string;
  size?: AvatarSize;
  storyRing?: boolean;
  online?: boolean;
  verified?: boolean;
  accentColor?: string;
}> = ({
  name,
  imageUrl,
  size = 'md',
  storyRing = false,
  online = false,
  verified = false,
  accentColor,
}) => {
  const { theme } = useTheme();
  const px = AVATAR_PX[size];
  const radius = Math.round(px * 0.34);
  const fontSize = size === 'sm' ? 12 : size === 'md' ? 15 : size === 'lg' ? 20 : 26;
  const resolvedUrl = resolveMediaUrl(imageUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  const core = resolvedUrl && !imgFailed ? (
    <Image
      source={{ uri: resolvedUrl }}
      onError={() => setImgFailed(true)}
      style={{
        width: px,
        height: px,
        borderRadius: radius,
        backgroundColor: theme.surfaceSubtle,
      }}
    />
  ) : (
    <LinearGradient
      colors={accentColor ? [accentColor, '#14213D'] : ['#14213D', '#356DF3']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: px,
        height: px,
        borderRadius: radius,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontSize, fontWeight: '700' }}>
        {getInitials(name || 'VY')}
      </Text>
    </LinearGradient>
  );

  return (
    <View style={{ position: 'relative', alignSelf: 'flex-start' }}>
      {storyRing ? (
        <LinearGradient
          colors={['#35C9D0', '#356DF3', '#8055E8']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            padding: 2.5,
            borderRadius: radius + 3,
          }}
        >
          <View
            style={{
              padding: 2,
              borderRadius: radius + 1.5,
              backgroundColor: theme.surface,
            }}
          >
            {core}
          </View>
        </LinearGradient>
      ) : (
        core
      )}

      {online && (
        <View
          style={{
            position: 'absolute',
            right: -1,
            bottom: -1,
            width: size === 'sm' ? 10 : 12,
            height: size === 'sm' ? 10 : 12,
            borderRadius: 6,
            backgroundColor: '#16A34A',
            borderWidth: 2,
            borderColor: theme.surface,
          }}
        />
      )}

      {verified && !online && (
        <View
          style={{
            position: 'absolute',
            right: -3,
            bottom: -3,
            backgroundColor: theme.surface,
            borderRadius: 10,
            padding: 1,
          }}
        >
          <Ionicons name="checkmark-circle" size={size === 'xl' ? 20 : 15} color="#356DF3" />
        </View>
      )}
    </View>
  );
};

export type HeroTone =
  | 'brand'
  | 'navy'
  | 'violet'
  | 'cyan'
  | 'BRONZE'
  | 'SILVER'
  | 'GOLD'
  | 'PLATINUM'
  | 'DIAMOND';

const HERO_GRADIENTS: Record<HeroTone, readonly [string, string, string]> = {
  brand: ['#14213D', '#234287', '#356DF3'],
  navy: ['#0B1220', '#14213D', '#1E3158'],
  violet: ['#14213D', '#4B2FA6', '#8055E8'],
  cyan: ['#14213D', '#0E7490', '#35C9D0'],
  BRONZE: ['#3B2314', '#7C4A2D', '#CD7F32'],
  SILVER: ['#1E293B', '#475569', '#94A3B8'],
  GOLD: ['#422006', '#A16207', '#EAB308'],
  PLATINUM: ['#0F172A', '#334155', '#35C9D0'],
  DIAMOND: ['#14213D', '#356DF3', '#8055E8'],
};

export const VHeroBanner: React.FC<{
  tone?: HeroTone;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  rightBadge?: React.ReactNode;
  children?: React.ReactNode;
  style?: ViewStyle;
}> = ({
  tone = 'brand',
  eyebrow,
  title,
  subtitle,
  icon,
  rightBadge,
  children,
  style,
}) => {
  return (
    <LinearGradient
      colors={HERO_GRADIENTS[tone]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.heroBox, SHADOWS.md, style]}
    >
      {/* Subtle layered decorative orbs */}
      <View pointerEvents="none" style={styles.orbTopRight} />
      <View pointerEvents="none" style={styles.orbBottomLeft} />

      <View style={styles.heroHeaderRow}>
        <View style={styles.heroTitleRow}>
          {icon && (
            <View style={styles.heroIconPill}>
              <Ionicons name={icon} size={20} color="#35C9D0" />
            </View>
          )}
          <View style={{ flex: 1 }}>
            {eyebrow && <Text style={styles.heroEyebrow}>{eyebrow}</Text>}
            <Text style={styles.heroTitle}>{title}</Text>
          </View>
        </View>
        {rightBadge}
      </View>

      {subtitle && <Text style={styles.heroSubtitle}>{subtitle}</Text>}
      {children}
    </LinearGradient>
  );
};

export const VTintedBand: React.FC<{
  tone?: 'blue' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'navy';
  children: React.ReactNode;
  style?: ViewStyle;
}> = ({ tone = 'blue', children, style }) => {
  const { theme } = useTheme();
  const isDark = theme.mode === 'dark';
  const paletteMap = {
    blue: { bg: isDark ? '#142240' : '#EEF4FF', accent: '#356DF3' },
    violet: { bg: isDark ? '#231942' : '#F4F0FF', accent: '#8055E8' },
    cyan: { bg: isDark ? '#0D2B36' : '#ECFEFF', accent: '#0891B2' },
    emerald: { bg: isDark ? '#0A291C' : '#ECFDF3', accent: '#16A34A' },
    amber: { bg: isDark ? '#2B1F09' : '#FFFBEB', accent: '#D97706' },
    navy: { bg: isDark ? '#17223B' : '#EDF1FA', accent: '#14213D' },
  }[tone];

  return (
    <View
      style={[
        styles.tintedBand,
        {
          backgroundColor: paletteMap.bg,
          borderColor: `${paletteMap.accent}28`,
          borderLeftColor: paletteMap.accent,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const VSegmentedControl: React.FC<{
  options: Array<{ key: string; label: string }>;
  selectedKey: string;
  onSelect: (key: string) => void;
}> = ({ options, selectedKey, onSelect }) => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.segmentTrack,
        { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
      ]}
    >
      {options.map((opt) => {
        const active = opt.key === selectedKey;
        return (
          <TouchableOpacity
            key={opt.key}
            onPress={() => onSelect(opt.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.segmentBtn,
              active && [
                styles.segmentActive,
                SHADOWS.sm,
                { backgroundColor: theme.surface },
              ],
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12,
                fontWeight: active ? '700' : '600',
                color: active ? theme.secondary : theme.textSecondary,
              }}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

export const VProgressBar: React.FC<{
  percent: number;
  height?: number;
  color?: string;
}> = ({ percent, height = 8, color }) => {
  const { theme } = useTheme();
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <View style={[styles.progTrack, { height, backgroundColor: theme.surfaceSubtle }]}>
      <LinearGradient
        colors={color ? [color, color] : ['#356DF3', '#35C9D0']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.progFill, { width: `${clamped}%` }]}
      />
    </View>
  );
};

export const VTimeline: React.FC<{
  steps: Array<{
    title: string;
    subtitle?: string;
    status: 'done' | 'active' | 'pending';
  }>;
}> = ({ steps }) => {
  const { theme } = useTheme();
  return (
    <View style={styles.timelineWrap}>
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const dotBg =
          step.status === 'done'
            ? theme.success
            : step.status === 'active'
              ? theme.secondary
              : theme.border;
        return (
          <View key={`${step.title}-${idx}`} style={styles.timelineRow}>
            <View style={styles.timelineRail}>
              <View style={[styles.timelineNode, { backgroundColor: dotBg }]}>
                {step.status === 'done' ? (
                  <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                ) : step.status === 'active' ? (
                  <View style={styles.timelineInnerDot} />
                ) : null}
              </View>
              {!isLast && (
                <View
                  style={[
                    styles.timelineLine,
                    {
                      backgroundColor:
                        step.status === 'done' ? theme.success : theme.border,
                    },
                  ]}
                />
              )}
            </View>
            <View style={[styles.timelineContent, { paddingBottom: isLast ? 2 : 14 }]}>
              <Text style={[styles.timelineTitle, { color: theme.textPrimary }]}>
                {step.title}
              </Text>
              {step.subtitle && (
                <Text style={[styles.timelineSub, { color: theme.textSecondary }]}>
                  {step.subtitle}
                </Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  heroBox: {
    borderRadius: RADII.xl,
    padding: 18,
    gap: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  orbTopRight: {
    position: 'absolute',
    right: -28,
    top: -32,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(53, 201, 208, 0.14)',
  },
  orbBottomLeft: {
    position: 'absolute',
    left: -24,
    bottom: -36,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(128, 85, 232, 0.16)',
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroIconPill: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(53,201,208,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEyebrow: {
    color: '#35C9D0',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    marginTop: 1,
  },
  heroSubtitle: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 19,
  },
  tintedBand: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderLeftWidth: 3.5,
    padding: 14,
    gap: 6,
  },
  segmentTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: RADII.md,
    borderWidth: 1,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentActive: {
    borderRadius: RADII.sm,
  },
  progTrack: {
    width: '100%',
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  timelineWrap: {
    paddingTop: 4,
  },
  timelineRow: {
    flexDirection: 'row',
    gap: 12,
  },
  timelineRail: {
    alignItems: 'center',
    width: 20,
  },
  timelineNode: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineInnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginVertical: 2,
  },
  timelineContent: {
    flex: 1,
    gap: 2,
  },
  timelineTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  timelineSub: {
    fontSize: 12,
    lineHeight: 17,
  },
});
