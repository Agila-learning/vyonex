import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RADII } from '@vyonex/design-tokens';
import { useTheme } from '../context/ThemeContext';

export interface MobileTrendPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export const CompactTrendBars: React.FC<{
  points: MobileTrendPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  formatValue?: (val: number) => string;
  emptyText: string;
}> = ({
  points,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#356DF3',
  secondaryColor = '#35C9D0',
  formatValue = (v) => v.toLocaleString(),
  emptyText,
}) => {
  const { theme } = useTheme();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Sample to up to 10 evenly spaced bars so phone screens remain readable without overflow
  const sampled: MobileTrendPoint[] =
    points.length <= 10
      ? points
      : points.filter((_, idx) => idx % Math.ceil(points.length / 10) === 0 || idx === points.length - 1);

  const maxVal = sampled.reduce(
    (m, p) => Math.max(m, p.value, p.secondaryValue ?? 0),
    0,
  );

  if (sampled.length === 0 || maxVal <= 0) {
    return (
      <View
        style={[
          styles.emptyBox,
          { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.emptyText, { color: theme.textSecondary }]}>{emptyText}</Text>
      </View>
    );
  }

  const activeIdx =
    selectedIdx !== null && selectedIdx < sampled.length ? selectedIdx : sampled.length - 1;
  const activePoint = sampled[activeIdx];

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.legendRow}>
        <View style={styles.legendGroup}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: primaryColor }]} />
            <Text style={[styles.legendLabel, { color: theme.textSecondary }]}>{primaryLabel}</Text>
          </View>
          {secondaryLabel && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: secondaryColor }]} />
              <Text style={[styles.legendLabel, { color: theme.textSecondary }]}>
                {secondaryLabel}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.readout, { color: theme.textPrimary }]}>
          {activePoint.label}: {formatValue(activePoint.value)}
          {secondaryLabel !== undefined && activePoint.secondaryValue !== undefined
            ? ` · ${formatValue(activePoint.secondaryValue)}`
            : ''}
        </Text>
      </View>

      <View style={[styles.barsContainer, { borderBottomColor: theme.border }]}>
        {sampled.map((pt, idx) => {
          const primaryH = pt.value <= 0 ? 4 : Math.max(8, Math.round((pt.value / maxVal) * 76));
          const secH =
            pt.secondaryValue === undefined
              ? 0
              : pt.secondaryValue <= 0
                ? 4
                : Math.max(8, Math.round((pt.secondaryValue / maxVal) * 76));
          const isSelected = idx === activeIdx;

          return (
            <TouchableOpacity
              key={`${pt.label}-${idx}`}
              onPress={() => setSelectedIdx(idx)}
              activeOpacity={0.75}
              style={[
                styles.barCol,
                isSelected && { backgroundColor: theme.infoSoft, borderRadius: 6 },
              ]}
            >
              <View style={styles.barPair}>
                <View
                  style={{
                    width: secondaryLabel ? 7 : 12,
                    height: primaryH,
                    borderRadius: 4,
                    backgroundColor: pt.value <= 0 ? theme.shimmerBase : primaryColor,
                  }}
                />
                {secondaryLabel !== undefined && (
                  <View
                    style={{
                      width: 7,
                      height: secH,
                      borderRadius: 4,
                      backgroundColor:
                        (pt.secondaryValue ?? 0) <= 0 ? theme.shimmerBase : secondaryColor,
                    }}
                  />
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.axisRow}>
        <Text style={[styles.axisLabel, { color: theme.textMuted }]}>{sampled[0]?.label}</Text>
        <Text style={[styles.axisLabel, { color: theme.textMuted }]}>
          {sampled[Math.floor(sampled.length / 2)]?.label}
        </Text>
        <Text style={[styles.axisLabel, { color: theme.textMuted }]}>
          {sampled[sampled.length - 1]?.label}
        </Text>
      </View>
    </View>
  );
};

export const SegmentedMixBar: React.FC<{
  segments: Array<{ label: string; value: number; color: string }>;
  emptyText: string;
}> = ({ segments, emptyText }) => {
  const { theme } = useTheme();
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  if (total <= 0) {
    return (
      <View
        style={[
          styles.emptyBox,
          { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.emptyText, { color: theme.textSecondary }]}>{emptyText}</Text>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={[styles.segmentedTrack, { backgroundColor: theme.shimmerBase }]}>
        {segments.map((seg) => {
          if (seg.value <= 0) return null;
          return (
            <View
              key={seg.label}
              style={{
                flex: seg.value,
                backgroundColor: seg.color,
                height: '100%',
              }}
            />
          );
        })}
      </View>
      <View style={styles.mixLegend}>
        {segments.map((seg) => {
          const pct = Math.round((seg.value / total) * 100);
          return (
            <View key={seg.label} style={styles.mixItem}>
              <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
              <Text style={{ fontSize: 11, fontWeight: '600', color: theme.textPrimary }}>
                {seg.label}: {seg.value.toLocaleString()} ({pct}%)
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: RADII.md,
    padding: 16,
    alignItems: 'center',
  },
  emptyText: { fontSize: 12, textAlign: 'center' },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  legendGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { fontSize: 11, fontWeight: '600' },
  readout: { fontSize: 11, fontWeight: '700' },
  barsContainer: {
    height: 88,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    borderBottomWidth: 1,
    paddingTop: 6,
  },
  barCol: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 2,
  },
  barPair: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between' },
  axisLabel: { fontSize: 10, fontWeight: '500' },
  segmentedTrack: {
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  mixLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  mixItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
