import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { VButton, VCard } from '../components/ui';
import { useTheme } from '../context/ThemeContext';

interface WelcomeScreenProps {
  onLogin: () => void;
  onRegister: () => void;
}

const PILLARS = [
  {
    icon: 'videocam-outline' as const,
    title: 'Business Video Social Feed',
    desc: 'Share startup pitches, IT solutions & founder case studies.',
    tint: '#356DF3',
  },
  {
    icon: 'briefcase-outline' as const,
    title: 'Projects & Sponsorships',
    desc: 'Hire freelancers, collaborate in rooms & run brand deals.',
    tint: '#8055E8',
  },
  {
    icon: 'globe-outline' as const,
    title: '11-Language AI Translation',
    desc: 'Reach audiences across English, Tamil, Hindi & global markets.',
    tint: '#35C9D0',
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onLogin, onRegister }) => {
  const { theme } = useTheme();

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={['#14213D', '#1E3158', '#292256']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.brandRow}>
            <View style={styles.monogram}>
              <Text style={styles.monogramText}>V</Text>
            </View>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.livePillText}>BUSINESS NETWORK</Text>
            </View>
          </View>

          <Text style={styles.brandName}>{VYONEX_BRAND.name}</Text>
          <Text style={styles.tagline}>{VYONEX_BRAND.tagline}</Text>
          <Text style={styles.heroDesc}>
            Built exclusively for entrepreneurs, freelancers, creators, businesses, and sponsors to
            connect, collaborate, and grow revenue.
          </Text>
        </LinearGradient>

        <View style={styles.pillars}>
          {PILLARS.map((item) => (
            <VCard key={item.title} style={styles.pillarCard}>
              <View style={[styles.iconBox, { backgroundColor: `${item.tint}18` }]}>
                <Ionicons name={item.icon} size={22} color={item.tint} />
              </View>
              <View style={styles.pillarText}>
                <Text style={[styles.pillarTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                <Text style={[styles.pillarDesc, { color: theme.textSecondary }]}>
                  {item.desc}
                </Text>
              </View>
            </VCard>
          ))}
        </View>

        <View style={styles.actions}>
          <VButton title="Create Business Account" onPress={onRegister} />
          <VButton title="Sign In to Dashboard" variant="outline" onPress={onLogin} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 16, paddingBottom: 28 },
  hero: {
    borderRadius: 24,
    padding: 22,
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monogram: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#356DF3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(53, 201, 208, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#35C9D0' },
  livePillText: { color: '#35C9D0', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  brandName: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 4,
  },
  tagline: {
    color: '#35C9D0',
    fontSize: 14,
    fontWeight: '700',
  },
  heroDesc: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
  },
  pillars: { gap: 10 },
  pillarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarText: { flex: 1 },
  pillarTitle: { fontSize: 14, fontWeight: '700' },
  pillarDesc: { fontSize: 12, marginTop: 2, lineHeight: 17 },
  actions: { gap: 10, marginTop: 4 },
});
