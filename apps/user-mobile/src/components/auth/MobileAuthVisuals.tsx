import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SHADOWS, VYONEX_BRAND } from '@vyonex/design-tokens';

/**
 * Wraps inputs in a real <form> on Web so browser password managers and Chromium
 * do not emit `[DOM] Password field is not contained in a form` warnings.
 */
export const VFormContainer: React.FC<{
  onSubmit?: () => void;
  style?: ViewStyle;
  children: React.ReactNode;
}> = ({ onSubmit, style, children }) => {
  if (Platform.OS === 'web') {
    return React.createElement(
      'form',
      {
        onSubmit: (e: { preventDefault: () => void }) => {
          e.preventDefault();
          onSubmit?.();
        },
        noValidate: true,
        style: {
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
        },
      },
      children,
    );
  }
  return <View style={style}>{children}</View>;
};

/**
 * Pure React Native geometric "V" emblem matching the VYONEX brand lockup.
 */
export const VyonexLogoBadge: React.FC<{
  variant?: 'blueGold' | 'blueViolet';
  size?: number;
  withDarkBox?: boolean;
}> = ({ variant = 'blueViolet', size = 48, withDarkBox = true }) => {
  const leftColors: readonly [string, string] =
    variant === 'blueGold' ? ['#3B8BFF', '#1456D6'] : ['#3B8BFF', '#2563EB'];
  const rightColors: readonly [string, string] =
    variant === 'blueGold' ? ['#FCE085', '#DF9B29'] : ['#9D72FF', '#6D28D9'];

  const barW = Math.max(7, Math.round(size * 0.22));
  const barH = Math.round(size * 0.56);
  const gapOffset = Math.round(size * 0.13);

  const emblem = (
    <View style={{ width: size * 0.72, height: size * 0.68, alignItems: 'center', justifyContent: 'center' }}>
      <LinearGradient
        colors={leftColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: 'absolute',
          width: barW,
          height: barH,
          borderRadius: barW / 2,
          transform: [{ translateX: -gapOffset }, { rotate: '-21deg' }],
        }}
      />
      <LinearGradient
        colors={rightColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          position: 'absolute',
          width: barW,
          height: barH,
          borderRadius: barW / 2,
          transform: [{ translateX: gapOffset }, { rotate: '21deg' }],
        }}
      />
    </View>
  );

  if (!withDarkBox) return emblem;

  return (
    <View
      style={[
        styles.darkLogoBox,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
        },
        SHADOWS.md,
      ]}
    >
      {emblem}
    </View>
  );
};

/**
 * Compact 3D Play Pedestal + Floating Business Icon Chips matching Image 2.
 */
const BusinessMediaShowcase: React.FC = () => (
  <View style={styles.showcaseWrap} pointerEvents="none">
    {/* Glowing horizontal ring */}
    <View style={styles.orbitRing} />
    {/* Floating chips */}
    <View style={[styles.floatChip, { top: 0, left: 6 }]}>
      <Ionicons name="trending-up" size={14} color="#E0EEFF" />
    </View>
    <View style={[styles.floatChip, { top: 2, right: 6 }]}>
      <Ionicons name="briefcase" size={14} color="#E0EEFF" />
    </View>
    <View style={[styles.floatChip, { bottom: 6, left: 10 }]}>
      <Ionicons name="people" size={14} color="#E0EEFF" />
    </View>
    <View style={[styles.floatChip, { bottom: 4, right: 8 }]}>
      <Ionicons name="sparkles" size={14} color="#FDE047" />
    </View>

    {/* Pedestal discs */}
    <View style={styles.pedestalOuter} />
    <View style={styles.pedestalInner} />

    {/* Glowing Play Card */}
    <LinearGradient
      colors={['#4FA4FF', '#4F46E5', '#7C3AED']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.playTile, SHADOWS.lg]}
    >
      <Ionicons name="play" size={24} color="#FFFFFF" style={{ marginLeft: 3 }} />
    </LinearGradient>
  </View>
);

export const UserAuthBackdrop: React.FC<{
  headlineTop: string;
  headlineAccent: string;
  subtitle: string;
  backLabel?: string;
  onBack: () => void;
  children: React.ReactNode;
}> = ({ headlineTop, headlineAccent, subtitle, backLabel = 'Back', onBack, children }) => {
  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={styles.safeRoot}
    >
      {/* Full curved deep-blue backdrop matching Image 2 */}
      <LinearGradient
        colors={['#06184A', '#1342BF', '#2E66F0']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Soft translucent curved light wave on upper-right */}
      <View pointerEvents="none" style={styles.curveRightTop} />
      {/* Bottom sweeping deep cobalt-indigo wave */}
      <LinearGradient
        colors={['#12389E', '#081B54']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        style={styles.curveBottomWave}
      />

      {/* Halftone dot accent cluster top-right */}
      <View pointerEvents="none" style={styles.dotMatrix}>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
          <View key={idx} style={styles.matrixDot} />
        ))}
      </View>

      {/* Subtle city skyline silhouettes at bottom */}
      <View pointerEvents="none" style={styles.skylineRow}>
        {[28, 44, 24, 54, 34, 48, 30, 42, 22, 38].map((h, i) => (
          <View key={i} style={[styles.skylineBar, { height: h }]} />
        ))}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top Navigation & Brand Lockup */}
          <View style={styles.topRow}>
            <TouchableOpacity
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              style={styles.backBtn}
            >
              <Ionicons name="chevron-back" size={16} color="#FFFFFF" />
              <Text style={styles.backText}>{backLabel}</Text>
            </TouchableOpacity>

            <View style={styles.brandInline}>
              <VyonexLogoBadge variant="blueViolet" size={34} withDarkBox={false} />
              <View>
                <Text style={styles.brandTitle}>{VYONEX_BRAND.name}</Text>
                <Text style={styles.brandSub}>{VYONEX_BRAND.tagline}</Text>
              </View>
            </View>
          </View>

          {/* Hero Banner Headline + 3D Media Showcase */}
          <View style={styles.heroRow}>
            <View style={styles.heroTextCol}>
              <Text style={styles.heroTitleTop}>{headlineTop}</Text>
              <Text style={styles.heroTitleAccent}>{headlineAccent}</Text>
              <View style={styles.violetBar} />
              <Text style={styles.heroSubtitle}>{subtitle}</Text>
            </View>

            <BusinessMediaShowcase />
          </View>

          {/* Elevated White Auth Card */}
          <View style={[styles.authCard, SHADOWS.lg]}>
            <View style={styles.cardLogoWrap}>
              <VyonexLogoBadge variant="blueViolet" size={56} withDarkBox />
            </View>
            {children}
          </View>

          {/* Signature Footer */}
          <View style={styles.footerSignature}>
            <Text style={styles.signatureText}>Grow. Manage. Innovate.</Text>
            <LinearGradient
              colors={['#35C9D0', '#7C3AED']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.signatureUnderline}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: '#06184A',
    overflow: 'hidden',
  },
  darkLogoBox: {
    backgroundColor: '#081947',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.25)',
  },
  curveRightTop: {
    position: 'absolute',
    top: -110,
    right: -130,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(241, 246, 255, 0.14)',
  },
  curveBottomWave: {
    position: 'absolute',
    bottom: -150,
    left: -90,
    right: -90,
    height: 250,
    borderTopLeftRadius: 260,
    borderTopRightRadius: 220,
    opacity: 0.9,
  },
  dotMatrix: {
    position: 'absolute',
    top: 22,
    right: 20,
    width: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    opacity: 0.4,
  },
  matrixDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#DCE8FF',
  },
  skylineRow: {
    position: 'absolute',
    bottom: 64,
    left: 20,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    opacity: 0.18,
  },
  skylineBar: {
    width: 11,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: '#93C5FD',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  backText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  brandInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.6,
    lineHeight: 18,
  },
  brandSub: {
    color: '#CBD5E1',
    fontSize: 9.5,
    fontWeight: '500',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 4,
  },
  heroTextCol: {
    flex: 1,
    gap: 4,
  },
  heroTitleTop: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 28,
  },
  heroTitleAccent: {
    color: '#76B9FF',
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 28,
  },
  violetBar: {
    width: 34,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#7C3AED',
    marginVertical: 4,
  },
  heroSubtitle: {
    color: '#E2E8F0',
    fontSize: 12.5,
    lineHeight: 18,
  },
  showcaseWrap: {
    width: 136,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  orbitRing: {
    position: 'absolute',
    width: 122,
    height: 34,
    borderRadius: 61,
    borderWidth: 1.5,
    borderColor: 'rgba(125, 211, 252, 0.55)',
    transform: [{ rotate: '-10deg' }],
  },
  floatChip: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(59, 130, 246, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(191, 219, 254, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedestalOuter: {
    position: 'absolute',
    bottom: 8,
    width: 84,
    height: 16,
    borderRadius: 42,
    backgroundColor: 'rgba(147, 197, 253, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(224, 242, 254, 0.5)',
  },
  pedestalInner: {
    position: 'absolute',
    bottom: 12,
    width: 60,
    height: 10,
    borderRadius: 30,
    backgroundColor: 'rgba(219, 234, 254, 0.65)',
  },
  playTile: {
    width: 64,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(224, 242, 254, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  authCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 22,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E5ECF8',
  },
  cardLogoWrap: {
    alignItems: 'center',
    marginBottom: 2,
  },
  footerSignature: {
    alignItems: 'center',
    marginTop: 2,
    gap: 4,
  },
  signatureText: {
    color: '#F8FAFC',
    fontSize: 16,
    fontStyle: 'italic',
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  signatureUnderline: {
    width: 145,
    height: 2.5,
    borderRadius: 2,
  },
});
