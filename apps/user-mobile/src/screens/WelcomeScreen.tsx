import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { MOTION, RADII, SHADOWS, VYONEX_BRAND } from '@vyonex/design-tokens';
import { VyonexLogoBadge } from '../components/auth/MobileAuthVisuals';
import { useReducedMotion, VBadge } from '../components/ui';
import { useTheme } from '../context/ThemeContext';

interface WelcomeScreenProps {
  onLogin: () => void;
  onRegister: () => void;
}

interface HeroSlide {
  id: string;
  titleTop: string;
  titleSub: string;
  titleAccent: string;
  desc: string;
  ctaLabel: string;
  ctaIcon: keyof typeof Ionicons.glyphMap;
  gradient: readonly [string, string, string];
  badgeIcon: keyof typeof Ionicons.glyphMap;
  actionType: 'register' | 'login';
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'hub',
    titleTop: 'FIC VYONEX',
    titleSub: 'Where Ideas Meet',
    titleAccent: 'Opportunities.',
    desc: 'One unified business hub connecting companies, entrepreneurs, freelancers, creators, and sponsors — built for growth, collaboration, and revenue.',
    ctaLabel: 'Includes 7-day Premium trial · 11 Indian & global languages',
    ctaIcon: 'ribbon',
    gradient: ['#05133B', '#0B2B78', '#1546B2'],
    badgeIcon: 'play',
    actionType: 'register',
  },
  {
    id: 'video',
    titleTop: 'GLOBAL VIDEO',
    titleSub: '11-Language AI',
    titleAccent: 'Dubbing & Subtitles.',
    desc: 'Pitch products, share business insights, and grow reach across English, Tamil, Hindi, Telugu, Arabic & more with verified moderation.',
    ctaLabel: 'Watch curated business videos & creator reels',
    ctaIcon: 'videocam',
    gradient: ['#07184A', '#133C9A', '#2660E0'],
    badgeIcon: 'globe-outline',
    actionType: 'login',
  },
  {
    id: 'market',
    titleTop: 'MARKETPLACE',
    titleSub: 'Projects, Sponsors',
    titleAccent: '& Loyalty Rewards.',
    desc: 'Hire freelancers, collaborate in real-time project rooms, close brand sponsorship deals, and unlock Bronze to Diamond perks.',
    ctaLabel: 'Explore verified opportunities & reward tiers',
    ctaIcon: 'trophy',
    gradient: ['#0A1644', '#2A2B8F', '#5E3BD6'],
    badgeIcon: 'briefcase',
    actionType: 'register',
  },
];

const PILLARS = [
  {
    id: 'video',
    slideIndex: 1,
    icon: 'videocam' as const,
    title: 'Business Video Network',
    desc: 'Pitch ideas, showcase expertise, and reach buyers with 11-language AI dubbing & subtitles.',
    accent: '#2563EB',
    softBg: '#EBF2FF',
    ctaText: 'Sign in to Video Feed',
    target: 'login' as const,
  },
  {
    id: 'projects',
    slideIndex: 2,
    icon: 'briefcase' as const,
    title: 'Projects & Freelance Marketplace',
    desc: 'Publish opportunities, compare proposals, manage milestones, and collaborate in dedicated rooms.',
    accent: '#7C3AED',
    softBg: '#F2ECFF',
    ctaText: 'Launch Project or Freelance Profile',
    target: 'register' as const,
  },
  {
    id: 'rewards',
    slideIndex: 0,
    icon: 'people' as const,
    title: 'Sponsorships, Rewards & Trust',
    desc: 'Structured creator-brand negotiations, verified workspaces, and multi-tier achievement rewards.',
    accent: '#0891B2',
    softBg: '#E7F9FB',
    ctaText: 'Activate 7-Day Trial & Rewards',
    target: 'register' as const,
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onLogin, onRegister }) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 14)).current;
  const carouselRef = useRef<ScrollView>(null);

  const [carouselWidth, setCarouselWidth] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [expandedPillar, setExpandedPillar] = useState<string | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: MOTION.slowMs, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: MOTION.slowMs, useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, slideAnim, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || carouselWidth <= 0) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => {
        const next = (prev + 1) % HERO_SLIDES.length;
        carouselRef.current?.scrollTo({ x: next * carouselWidth, animated: true });
        return next;
      });
    }, 5200);
    return () => clearInterval(timer);
  }, [carouselWidth, reducedMotion]);

  const jumpToSlide = (index: number) => {
    setActiveSlide(index);
    if (carouselWidth > 0) {
      carouselRef.current?.scrollTo({ x: index * carouselWidth, animated: !reducedMotion });
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: '#F3F6FD' }]}
    >
      {/* Subtle top-right & bottom background skyline wash */}
      <View pointerEvents="none" style={styles.bgOrbTopRight} />
      <View pointerEvents="none" style={styles.bottomSkylineWrap}>
        <View style={styles.bottomSkylineBars}>
          {[18, 28, 16, 36, 22, 32, 20, 40, 26, 30, 18, 28, 22].map((h, idx) => (
            <View key={idx} style={[styles.bottomBuilding, { height: h }]} />
          ))}
        </View>
        <LinearGradient
          colors={['rgba(53, 109, 243, 0.08)', 'rgba(128, 85, 232, 0.14)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.bottomWave}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Top Brand Header Bar */}
        <View style={styles.topHeader}>
          <View style={styles.topHeaderLeft}>
            <VyonexLogoBadge variant="blueGold" size={44} withDarkBox />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.headerBrand}>{VYONEX_BRAND.name}</Text>
              <Text style={styles.headerTagline} numberOfLines={1}>
                {VYONEX_BRAND.tagline}.
              </Text>
            </View>
          </View>

          <View style={styles.globalPill}>
            <Ionicons name="globe-outline" size={16} color="#2563EB" />
            <View>
              <Text style={styles.globalPillText}>GLOBAL BUSINESS</Text>
              <Text style={styles.globalPillText}>PLATFORM</Text>
            </View>
          </View>
        </View>

        {/* Interactive Swipeable Hero Carousel */}
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          <View
            style={[styles.carouselShell, SHADOWS.lg]}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0 && w !== carouselWidth) setCarouselWidth(w);
            }}
          >
            <ScrollView
              ref={carouselRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              onMomentumScrollEnd={(e) => {
                if (carouselWidth <= 0) return;
                const idx = Math.round(e.nativeEvent.contentOffset.x / carouselWidth);
                setActiveSlide(Math.max(0, Math.min(HERO_SLIDES.length - 1, idx)));
              }}
            >
              {HERO_SLIDES.map((slide) => (
                <LinearGradient
                  key={slide.id}
                  colors={slide.gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.heroSlide, carouselWidth > 0 ? { width: carouselWidth } : null]}
                >
                  {/* Decorative City Skyline + Globe / Play Graphic */}
                  <View pointerEvents="none" style={styles.slideVisualRight}>
                    <View style={styles.slideSkylineRow}>
                      {[24, 38, 52, 32, 46, 28, 36].map((h, i) => (
                        <View key={i} style={[styles.slideSkylineBar, { height: h }]} />
                      ))}
                    </View>
                    <View style={styles.globeGlow} />
                    <View style={styles.globeSphere}>
                      <Ionicons name="globe" size={56} color="#60A5FA" style={{ opacity: 0.72 }} />
                    </View>
                    <View style={styles.orbitArc} />
                    <LinearGradient
                      colors={['#60A5FA', '#2563EB']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[styles.floatingPlayBtn, SHADOWS.md]}
                    >
                      <Ionicons name={slide.badgeIcon} size={22} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={styles.goldTrendArrow}>
                      <Ionicons name="trending-up" size={20} color="#F7C95C" />
                    </View>
                  </View>

                  {/* Left Copy Block */}
                  <View style={styles.slideContent}>
                    <Text style={styles.slideBrandTitle}>{slide.titleTop}</Text>
                    <Text style={styles.slideHeadlineSub}>{slide.titleSub}</Text>
                    <Text style={styles.slideHeadlineGold}>{slide.titleAccent}</Text>
                    <Text style={styles.slideDesc}>{slide.desc}</Text>
                  </View>

                  {/* Bottom Interactive Trial / Feature Pill */}
                  <TouchableOpacity
                    onPress={slide.actionType === 'register' ? onRegister : onLogin}
                    accessibilityRole="button"
                    style={styles.trialStrip}
                  >
                    <View style={styles.crownIconCircle}>
                      <Ionicons name={slide.ctaIcon} size={14} color="#F7C95C" />
                    </View>
                    <Text style={styles.trialStripText} numberOfLines={2}>
                      {slide.ctaLabel}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color="#E2E8F0" />
                  </TouchableOpacity>
                </LinearGradient>
              ))}
            </ScrollView>

            {/* Interactive Pagination Dots Overlay */}
            <View style={styles.dotsRow}>
              {HERO_SLIDES.map((s, idx) => {
                const isActive = idx === activeSlide;
                return (
                  <TouchableOpacity
                    key={s.id}
                    onPress={() => jumpToSlide(idx)}
                    accessibilityRole="button"
                    accessibilityLabel={`Show slide ${idx + 1}`}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    style={[
                      styles.carouselDot,
                      isActive ? styles.carouselDotActive : styles.carouselDotInactive,
                    ]}
                  />
                );
              })}
            </View>
          </View>
        </Animated.View>

        {/* Built for Modern Business Section Header */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.sectionAccentBar} />
            <Text style={styles.sectionTitle}>Built for Modern Business</Text>
          </View>
          <VBadge label="Multi-Role" tone="violet" />
        </View>

        {/* Interactive Business Pillar Cards */}
        <View style={styles.pillars}>
          {PILLARS.map((item) => {
            const isOpen = expandedPillar === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.85}
                onPress={() => {
                  jumpToSlide(item.slideIndex);
                  setExpandedPillar((cur) => (cur === item.id ? null : item.id));
                }}
                accessibilityRole="button"
                style={[
                  styles.pillarCard,
                  SHADOWS.sm,
                  {
                    borderColor: isOpen ? item.accent : '#E2E9F5',
                    borderLeftColor: item.accent,
                  },
                ]}
              >
                <View style={styles.pillarMainRow}>
                  <View style={[styles.iconBox, { backgroundColor: item.softBg }]}>
                    <Ionicons name={item.icon} size={22} color={item.accent} />
                  </View>
                  <View style={styles.pillarText}>
                    <Text style={[styles.pillarTitle, { color: theme.textPrimary }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.pillarDesc, { color: theme.textSecondary }]}>
                      {item.desc}
                    </Text>
                  </View>
                  <View style={styles.chevronCircle}>
                    <Ionicons
                      name={isOpen ? 'chevron-down' : 'chevron-forward'}
                      size={16}
                      color="#2563EB"
                    />
                  </View>
                </View>

                {isOpen && (
                  <View style={styles.pillarActionRow}>
                    <TouchableOpacity
                      onPress={item.target === 'register' ? onRegister : onLogin}
                      style={[styles.pillarQuickLink, { backgroundColor: `${item.accent}14` }]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: item.accent }}>
                        {item.ctaText}
                      </Text>
                      <Ionicons name="arrow-forward" size={14} color={item.accent} />
                    </TouchableOpacity>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Bottom Primary & Secondary Actions */}
        <View style={styles.actions}>
          <TouchableOpacity
            onPress={onRegister}
            accessibilityRole="button"
            activeOpacity={0.9}
            style={SHADOWS.md}
          >
            <LinearGradient
              colors={['#1760F0', '#5E4AE8', '#7B3FE4']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.primaryCta}
            >
              <View style={styles.ctaCenterGroup}>
                <Ionicons name="rocket-outline" size={18} color="#FFFFFF" />
                <Text style={styles.primaryCtaText}>Create Business Account</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onLogin}
            accessibilityRole="button"
            activeOpacity={0.85}
            style={styles.secondaryCta}
          >
            <Ionicons name="log-in-outline" size={18} color="#172033" />
            <Text style={styles.secondaryCtaText}>Sign In to Dashboard</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, position: 'relative' },
  bgOrbTopRight: {
    position: 'absolute',
    top: -60,
    right: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(53, 109, 243, 0.08)',
  },
  bottomSkylineWrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 68,
    justifyContent: 'flex-end',
  },
  bottomSkylineBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    paddingHorizontal: 18,
    gap: 6,
    opacity: 0.16,
  },
  bottomBuilding: {
    width: 14,
    backgroundColor: '#3B6FD8',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  bottomWave: {
    height: 26,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
  },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 14,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerBrand: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F1E42',
    letterSpacing: 0.4,
    lineHeight: 22,
  },
  headerTagline: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
    marginTop: 1,
  },
  globalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6EEFD',
    borderColor: '#D3E0FA',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  globalPillText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#1E3A8A',
    letterSpacing: 0.4,
    lineHeight: 10.5,
  },
  carouselShell: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#06143B',
    position: 'relative',
  },
  heroSlide: {
    padding: 20,
    paddingBottom: 34,
    gap: 12,
    position: 'relative',
    overflow: 'hidden',
    minHeight: 248,
    justifyContent: 'space-between',
  },
  slideVisualRight: {
    position: 'absolute',
    right: -4,
    top: 16,
    bottom: 48,
    width: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideSkylineRow: {
    position: 'absolute',
    bottom: 0,
    right: 12,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    opacity: 0.25,
  },
  slideSkylineBar: {
    width: 12,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: '#93C5FD',
  },
  globeGlow: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(59, 130, 246, 0.28)',
  },
  globeSphere: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(37, 99, 235, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitArc: {
    position: 'absolute',
    width: 118,
    height: 36,
    borderRadius: 59,
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.6)',
    transform: [{ rotate: '-20deg' }],
  },
  floatingPlayBtn: {
    position: 'absolute',
    width: 44,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(224, 242, 254, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: 16 }, { translateX: -4 }],
  },
  goldTrendArrow: {
    position: 'absolute',
    bottom: 8,
    right: 18,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(247, 201, 92, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(247, 201, 92, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideContent: {
    maxWidth: '66%',
    gap: 2,
    zIndex: 2,
  },
  slideBrandTitle: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: 0.5,
    lineHeight: 28,
  },
  slideHeadlineSub: {
    color: '#FFFFFF',
    fontSize: 16.5,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 2,
  },
  slideHeadlineGold: {
    color: '#F5C44E',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 24,
  },
  slideDesc: {
    color: '#DCE7FC',
    fontSize: 11.8,
    lineHeight: 16.5,
    marginTop: 6,
  },
  trialStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(7, 17, 46, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(245, 196, 78, 0.55)',
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 8,
    zIndex: 2,
  },
  crownIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 196, 78, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trialStripText: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 15,
  },
  dotsRow: {
    position: 'absolute',
    bottom: 11,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
  },
  carouselDot: {
    height: 7,
    borderRadius: 4,
  },
  carouselDotActive: {
    width: 20,
    backgroundColor: '#FFFFFF',
  },
  carouselDotInactive: {
    width: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionAccentBar: {
    width: 3.5,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#2563EB',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#172033',
  },
  pillars: {
    gap: 10,
  },
  pillarCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderLeftWidth: 4,
    padding: 13,
    gap: 10,
  },
  pillarMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarText: {
    flex: 1,
    gap: 2,
  },
  pillarTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  pillarDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  chevronCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarActionRow: {
    paddingLeft: 56,
  },
  pillarQuickLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  actions: {
    gap: 10,
    marginTop: 2,
  },
  primaryCta: {
    minHeight: 50,
    borderRadius: RADII.pill,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaCenterGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginLeft: 18,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryCta: {
    minHeight: 48,
    borderRadius: RADII.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryCtaText: {
    color: '#172033',
    fontSize: 15,
    fontWeight: '700',
  },
});
