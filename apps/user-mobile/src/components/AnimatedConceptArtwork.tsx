import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useReducedMotion } from './ui';

const ORBIT_PILLS: Array<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  colors: [string, string];
}> = [
  { icon: 'videocam', label: 'Business Reels', colors: ['#356DF3', '#6366F1'] },
  { icon: 'sparkles', label: '24h Stories', colors: ['#EC4899', '#F59E0B'] },
  { icon: 'briefcase', label: 'Projects & Leads', colors: ['#0EA5E9', '#06B6D4'] },
  { icon: 'trophy', label: 'Scratch Rewards', colors: ['#10B981', '#059669'] },
];

export const AnimatedConceptArtwork: React.FC<{
  compact?: boolean;
  darkSurface?: boolean;
}> = ({ compact = false, darkSurface = false }) => {
  const reducedMotion = useReducedMotion();
  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    if (reducedMotion) {
      floatAnim.setValue(0);
      pulseAnim.setValue(1);
      return;
    }

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.96,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    floatLoop.start();
    pulseLoop.start();
    return () => {
      floatLoop.stop();
      pulseLoop.stop();
    };
  }, [floatAnim, pulseAnim, reducedMotion]);

  const translateUp = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, compact ? -5 : -9],
  });

  const translateDown = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, compact ? 5 : 9],
  });

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <Animated.View style={[styles.centerOrb, { transform: [{ scale: pulseAnim }] }]}>
        <LinearGradient
          colors={['#356DF3', '#8055E8', '#F59E0B']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.orbGradient, compact && styles.orbCompact]}
        >
          <Ionicons name="planet-outline" size={compact ? 24 : 32} color="#FFFFFF" />
          <Text style={[styles.orbCaption, compact && { fontSize: 10 }]}>
            Ecosystem Flow
          </Text>
        </LinearGradient>
      </Animated.View>

      <View style={styles.pillGrid}>
        {ORBIT_PILLS.map((pill, idx) => (
          <Animated.View
            key={pill.label}
            style={[
              styles.pillCard,
              {
                backgroundColor: darkSurface
                  ? 'rgba(255,255,255,0.08)'
                  : 'rgba(255,255,255,0.94)',
                borderColor: darkSurface
                  ? 'rgba(255,255,255,0.16)'
                  : '#E2E8F0',
                transform: [
                  { translateY: idx % 2 === 0 ? translateUp : translateDown },
                ],
              },
            ]}
          >
            <LinearGradient
              colors={pill.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.pillIcon}
            >
              <Ionicons name={pill.icon} size={14} color="#FFFFFF" />
            </LinearGradient>
            <Text
              style={[
                styles.pillText,
                { color: darkSurface ? '#F8FAFC' : '#14213D' },
              ]}
              numberOfLines={2}
              maxFontSizeMultiplier={1.2}
            >
              {pill.label}
            </Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  containerCompact: {
    gap: 10,
    paddingVertical: 4,
  },
  centerOrb: {
    shadowColor: '#356DF3',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 6,
  },
  orbGradient: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  orbCompact: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  orbCaption: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  pillGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  pillCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 128,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  pillIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pillText: {
    fontSize: 11.5,
    lineHeight: 14.5,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
  },
});
