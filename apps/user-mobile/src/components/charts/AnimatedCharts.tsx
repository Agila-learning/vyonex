import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../context/ThemeContext';
import { useReducedMotion } from '../ui';

export interface AnimatedBarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export const AnimatedColumnChart: React.FC<{
  title: string;
  subtitle?: string;
  data: AnimatedBarDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColors?: [string, string];
  secondaryColors?: [string, string];
  maxHeight?: number;
}> = ({
  title,
  subtitle,
  data,
  primaryLabel = 'Views',
  secondaryLabel = 'Impressions',
  primaryColors = ['#356DF3', '#8055E8'],
  secondaryColors = ['#0EA5E9', '#22D3EE'],
  maxHeight = 136,
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const animVal = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reducedMotion) {
      animVal.setValue(1);
      return;
    }
    animVal.setValue(0);
    Animated.timing(animVal, {
      toValue: 1,
      duration: 680,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [data, reducedMotion, animVal]);

  const peak = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0)),
  );

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>{subtitle}</Text>
          ) : null}
        </View>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: primaryColors[0] }]} />
            <Text style={[styles.legendText, { color: theme.textSecondary }]}>
              {primaryLabel}
            </Text>
          </View>
          {data.some((d) => d.secondaryValue !== undefined) ? (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: secondaryColors[0] }]} />
              <Text style={[styles.legendText, { color: theme.textSecondary }]}>
                {secondaryLabel}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={[styles.barsRow, { height: maxHeight + 28 }]}>
        {data.map((item, idx) => {
          const primaryRatio = item.value / peak;
          const secondaryRatio = (item.secondaryValue ?? 0) / peak;
          const primaryH = animVal.interpolate({
            inputRange: [0, 1],
            outputRange: [2, Math.max(4, Math.round(primaryRatio * maxHeight))],
          });
          const secondaryH = animVal.interpolate({
            inputRange: [0, 1],
            outputRange: [2, Math.max(4, Math.round(secondaryRatio * maxHeight))],
          });

          return (
            <View key={`${item.label}-${idx}`} style={styles.colItem}>
              <View style={[styles.colBars, { height: maxHeight }]}>
                {item.secondaryValue !== undefined && (
                  <Animated.View style={[styles.barTrack, { height: secondaryH }]}>
                    <LinearGradient
                      colors={secondaryColors}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 0, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </Animated.View>
                )}
                <Animated.View style={[styles.barTrack, { height: primaryH }]}>
                  <LinearGradient
                    colors={primaryColors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              </View>
              <Text style={[styles.colLabel, { color: theme.textMuted }]} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

export const AnimatedHorizontalBreakdown: React.FC<{
  title: string;
  items: Array<{
    label: string;
    value: number;
    meta?: string;
    colors: [string, string];
  }>;
}> = ({ title, items }) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const anim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reducedMotion) {
      anim.setValue(1);
      return;
    }
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 600,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [items, reducedMotion, anim]);

  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.title, { color: theme.textPrimary, marginBottom: 4 }]}>{title}</Text>
      {items.length === 0 ? (
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          Publish videos or stories to unlock breakdown insights.
        </Text>
      ) : (
        items.map((item, idx) => {
          const pct = Math.max(6, Math.round((item.value / maxVal) * 100));
          const widthInterp = anim.interpolate({
            inputRange: [0, 1],
            outputRange: ['0%', `${pct}%`],
          });
          return (
            <View key={`${item.label}-${idx}`} style={{ gap: 4 }}>
              <View style={styles.breakdownHeader}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                  {item.label}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                  {item.meta ?? item.value}
                </Text>
              </View>
              <View style={[styles.trackBg, { backgroundColor: theme.surfaceSubtle }]}>
                <Animated.View style={[styles.trackFill, { width: widthInterp }]}>
                  <LinearGradient
                    colors={item.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              </View>
            </View>
          );
        })
      )}
    </View>
  );
};

export const AnimatedKpiTile: React.FC<{
  label: string;
  value: string;
  caption?: string;
  colors: [string, string];
}> = ({ label, value, caption, colors }) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(reducedMotion ? 1 : 0.92)).current;

  useEffect(() => {
    if (reducedMotion) return;
    Animated.spring(scale, {
      toValue: 1,
      friction: 7,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, [reducedMotion, scale]);

  return (
    <Animated.View
      style={[
        styles.kpiTile,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          transform: [{ scale }],
        },
      ]}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.kpiAccentBar}
      />
      <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>{value}</Text>
      <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>{label}</Text>
      {caption ? (
        <Text style={[styles.kpiCaption, { color: theme.textMuted }]}>{caption}</Text>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 14, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 2 },
  legendRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, fontWeight: '600' },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 4,
    paddingTop: 6,
  },
  colItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  colBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
    width: '100%',
  },
  barTrack: {
    flex: 1,
    maxWidth: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  colLabel: { fontSize: 9, textAlign: 'center' },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trackBg: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 5,
    overflow: 'hidden',
  },
  kpiTile: {
    flex: 1,
    minWidth: '46%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    overflow: 'hidden',
    gap: 2,
  },
  kpiAccentBar: {
    height: 4,
    borderRadius: 2,
    marginBottom: 6,
  },
  kpiValue: { fontSize: 20, fontWeight: '800' },
  kpiLabel: { fontSize: 12, fontWeight: '600' },
  kpiCaption: { fontSize: 10 },
});
