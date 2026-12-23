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
import { VyonexApiError } from '@vyonex/api-client';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { loginSchema } from '@vyonex/validation';
import { VButton, VCard, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface LoginScreenProps {
  onBack: () => void;
  onForgotPassword: () => void;
  onRegister: () => void;
}

type AuthPhase = 'idle' | 'loading' | 'success' | 'error';

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onBack,
  onForgotPassword,
  onRegister,
}) => {
  const { login } = useAuth();
  const { theme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<AuthPhase>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (phase !== 'loading') {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.96, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, pulseAnim]);

  const handleLogin = async () => {
    setFeedbackMsg(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setPhase('error');
      setFeedbackMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email and password');
      return;
    }

    setPhase('loading');
    setFeedbackMsg('Verifying credentials with VYONEX Security...');
    try {
      const promise = login(parsed.data.email, parsed.data.password);
      // Display success state briefly before RootNavigator switches stack
      setTimeout(() => {
        setPhase((cur) => (cur === 'loading' ? 'success' : cur));
      }, 280);
      await promise;
      setPhase('success');
      setFeedbackMsg('Authentication verified! Opening your business dashboard...');
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedbackMsg(err.message);
      } else {
        setFeedbackMsg('Unable to reach VYONEX backend. Verify server connectivity.');
      }
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={['#14213D', '#1E3158', '#356DF3']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroBanner}
        >
          <View style={styles.heroTopRow}>
            <TouchableOpacity onPress={onBack} style={styles.backPill}>
              <Ionicons name="chevron-back" size={18} color="#FFFFFF" />
              <Text style={styles.backPillText}>Back</Text>
            </TouchableOpacity>
            <View style={styles.tagPill}>
              <Text style={styles.tagText}>SECURE ACCESS</Text>
            </View>
          </View>

          <View style={styles.brandHeroRow}>
            <Animated.View style={[styles.emblemBox, { transform: [{ scale: pulseAnim }] }]}>
              <Text style={styles.emblemLetter}>V</Text>
            </Animated.View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>{VYONEX_BRAND.name}</Text>
              <Text style={styles.heroSub}>{VYONEX_BRAND.tagline}</Text>
            </View>
          </View>
        </LinearGradient>

        <VCard style={styles.card}>
          <Text style={[styles.formHeading, { color: theme.textPrimary }]}>
            Sign In to Workspace
          </Text>
          <Text style={[styles.formSub, { color: theme.textSecondary }]}>
            Access your videos, marketplace projects, sponsorships & rewards.
          </Text>

          <VInput
            label="Business or Personal Email"
            value={email}
            onChangeText={setEmail}
            placeholder="founder@company.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <View style={{ gap: 6 }}>
            <VInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((v) => !v)}
              style={styles.eyeRow}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={16}
                color={theme.secondary}
              />
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.secondary }}>
                {showPassword ? 'Hide password' : 'Show password'}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={onForgotPassword} style={styles.forgotLink}>
            <Text style={[styles.linkText, { color: theme.secondary }]}>Forgot password?</Text>
          </TouchableOpacity>

          {phase === 'loading' && (
            <View style={[styles.statusBanner, { backgroundColor: theme.infoSoft, borderColor: theme.secondary }]}>
              <Ionicons name="sync-outline" size={18} color={theme.secondary} />
              <Text style={[styles.statusText, { color: theme.secondary }]}>
                {feedbackMsg ?? 'Signing in...'}
              </Text>
            </View>
          )}

          {phase === 'success' && (
            <View style={[styles.statusBanner, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
              <Ionicons name="checkmark-circle" size={18} color={theme.success} />
              <Text style={[styles.statusText, { color: theme.success }]}>
                {feedbackMsg ?? 'Authenticated! Entering VYONEX dashboard...'}
              </Text>
            </View>
          )}

          {phase === 'error' && feedbackMsg && (
            <View style={[styles.statusBanner, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
              <Ionicons name="alert-circle" size={18} color={theme.danger} />
              <Text style={[styles.statusText, { color: theme.danger }]}>{feedbackMsg}</Text>
            </View>
          )}

          <VButton
            title={
              phase === 'loading'
                ? 'Authenticating...'
                : phase === 'success'
                  ? 'Entering Dashboard...'
                  : 'Sign In to Dashboard'
            }
            onPress={() => void handleLogin()}
            loading={phase === 'loading'}
            disabled={phase === 'loading' || phase === 'success'}
          />
        </VCard>

        <View style={styles.footerRow}>
          <Text style={{ color: theme.textSecondary }}>New to VYONEX?</Text>
          <TouchableOpacity onPress={onRegister}>
            <Text style={[styles.linkText, { color: theme.secondary }]}>Create business account</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 16, paddingBottom: 32 },
  heroBanner: {
    borderRadius: 22,
    padding: 18,
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  backPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  tagPill: {
    backgroundColor: 'rgba(53,201,208,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: { color: '#35C9D0', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  brandHeroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emblemBox: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(53,201,208,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemLetter: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  heroSub: { color: '#E2E8F0', fontSize: 12, fontWeight: '500', marginTop: 2 },
  card: { gap: 14 },
  formHeading: { fontSize: 18, fontWeight: '800' },
  formSub: { fontSize: 12, lineHeight: 17, marginTop: -8 },
  eyeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end' },
  forgotLink: { alignSelf: 'flex-end', marginTop: -4 },
  linkText: { fontSize: 13, fontWeight: '700' },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  statusText: { flex: 1, fontSize: 13, fontWeight: '600' },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
  },
});
