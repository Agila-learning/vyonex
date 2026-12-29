import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const ADMIN_BRAND_LOGO = require('../../assets/brand-logo.png');
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS, VYONEX_BRAND } from '@vyonex/design-tokens';
import { loginSchema } from '@vyonex/validation';
import { AdminBadge, AdminButton, AdminCard, AdminInput } from '../components/ui';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useTheme } from '../context/ThemeContext';

type AuthPhase = 'idle' | 'loading' | 'success' | 'error';

const ADMIN_REMEMBER_KEY = 'vyonex_admin_mobile_remember_email';

interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, val: string): void;
  removeItem(key: string): void;
}

function getWebStorage(): SimpleStorage | undefined {
  if (Platform.OS !== 'web') return undefined;
  return (globalThis as { localStorage?: SimpleStorage }).localStorage;
}

export const AdminLoginScreen: React.FC = () => {
  const { login } = useAdminAuth();
  const { theme } = useTheme();
  const [email, setEmail] = useState(() => getWebStorage()?.getItem(ADMIN_REMEMBER_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaVisible, setMfaVisible] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(email));
  const [phase, setPhase] = useState<AuthPhase>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (phase !== 'loading') {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.07, duration: 500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.96, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, pulseAnim]);

  const handleLogin = async () => {
    setFeedback(null);
    const parsed = loginSchema.safeParse({
      email,
      password,
      ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}),
    });
    if (!parsed.success) {
      setPhase('error');
      setFeedback(parsed.error.issues[0]?.message ?? 'Enter valid credentials');
      return;
    }

    const webStorage = getWebStorage();
    if (webStorage) {
      if (rememberMe) webStorage.setItem(ADMIN_REMEMBER_KEY, parsed.data.email);
      else webStorage.removeItem(ADMIN_REMEMBER_KEY);
    }

    setPhase('loading');
    setFeedback('Verifying Super Admin role & session...');
    try {
      await login(parsed.data.email, parsed.data.password, parsed.data.mfaCode);
      setPhase('success');
      setFeedback('Super Admin authenticated! Loading console...');
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        if (
          err.code === 'ADMIN_MFA_REQUIRED' ||
          err.code === 'INVALID_MFA_CODE' ||
          err.code === 'MFA_CODE_REPLAYED'
        ) {
          setMfaVisible(true);
        }
        if (err.status === 408 || err.status === 502 || err.status === 503 || err.code === 'REQUEST_TIMEOUT') {
          setFeedback('The server is waking up or temporarily busy. Please wait a few seconds and try again.');
        } else if (err.status === 0 || err.code === 'NETWORK_ERROR') {
          setFeedback('Unable to connect right now. Check your internet connection and try again.');
        } else {
          setFeedback(err.message);
        }
      } else {
        setFeedback('Unable to connect right now. Check your internet connection and try again.');
      }
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <LinearGradient colors={['#14213D', '#1E3158', '#8055E8']} style={[styles.hero, SHADOWS.md]}>
            <View style={styles.brandRow}>
              <Animated.View style={[styles.emblem, { transform: [{ scale: pulseAnim }] }]}>
                <Image
                  source={ADMIN_BRAND_LOGO}
                  resizeMode="contain"
                  accessibilityLabel="FIC VYONEX Logo"
                  style={styles.emblemImg}
                />
              </Animated.View>
              <View style={{ flex: 1, gap: 4 }}>
                <AdminBadge label="SUPER ADMIN MOBILE" tone="cyan" />
                <Text style={styles.title}>{VYONEX_BRAND.name} Ops</Text>
              </View>
            </View>
            <Text style={styles.sub}>
              Administrative mobile console. Requires SUPER_ADMIN role and admin session scope.
            </Text>
          </LinearGradient>

          <AdminCard style={{ gap: 14 }}>
            <AdminInput
              label="Admin Email"
              value={email}
              onChangeText={setEmail}
              placeholder="superadmin@vyonex.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <AdminInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter password"
              secureTextEntry
              showPasswordToggle
            />

            {(mfaVisible || mfaCode.length > 0) && (
              <AdminInput
                label="6-Digit Authenticator Code (MFA)"
                value={mfaCode}
                onChangeText={(txt) => setMfaCode(txt.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
              />
            )}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <TouchableOpacity
                onPress={() => setRememberMe((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rememberMe }}
                style={styles.rememberRow}
              >
                <Ionicons
                  name={rememberMe ? 'checkbox' : 'square-outline'}
                  size={19}
                  color={rememberMe ? theme.secondary : theme.textMuted}
                />
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '500' }}>
                  Remember admin email
                </Text>
              </TouchableOpacity>
              {!mfaVisible && (
                <TouchableOpacity onPress={() => setMfaVisible(true)}>
                  <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
                    Have MFA code?
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {phase === 'loading' && (
              <View style={[styles.banner, { backgroundColor: theme.infoSoft, borderColor: theme.secondary }]}>
                <Ionicons name="sync-outline" size={16} color={theme.secondary} />
                <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600', flex: 1 }}>
                  {feedback}
                </Text>
              </View>
            )}
            {phase === 'success' && (
              <View style={[styles.banner, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                <Ionicons name="checkmark-circle" size={16} color={theme.success} />
                <Text style={{ color: theme.success, fontSize: 12, fontWeight: '600', flex: 1 }}>
                  {feedback}
                </Text>
              </View>
            )}
            {phase === 'error' && feedback && (
              <View style={[styles.banner, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
                <Ionicons name="alert-circle" size={16} color={theme.danger} />
                <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600', flex: 1 }}>
                  {feedback}
                </Text>
              </View>
            )}

            <AdminButton
              title={
                phase === 'loading'
                  ? 'Verifying...'
                  : phase === 'success'
                    ? 'Verified — Entering Console'
                    : 'Sign In as Super Admin'
              }
              onPress={() => void handleLogin()}
              loading={phase === 'loading'}
              disabled={phase === 'success'}
            />
          </AdminCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 16, paddingBottom: 32 },
  hero: { borderRadius: RADII.xl, padding: 20, gap: 10 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emblem: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(53,201,208,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  emblemImg: { width: '100%', height: '100%' },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  sub: { color: '#CBD5E1', fontSize: 12, lineHeight: 18 },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
