import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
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
import { RADII, SHADOWS, VYONEX_BRAND } from '@vyonex/design-tokens';
import { loginSchema } from '@vyonex/validation';
import { AdminBadge, AdminButton, AdminCard, AdminInput } from '../components/ui';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useTheme } from '../context/ThemeContext';
import { getAdminRuntimeApiBaseUrl, setAdminRuntimeApiBaseUrl } from '../lib/api';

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
  const [serverEditorOpen, setServerEditorOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getAdminRuntimeApiBaseUrl());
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
        setFeedback(err.message);
      } else {
        setFeedback(`Unable to reach backend (${getAdminRuntimeApiBaseUrl()}). Tap "Server URL" below to change.`);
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
                <Text style={styles.emblemText}>V</Text>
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

            <TouchableOpacity
              onPress={() => setServerEditorOpen((v) => !v)}
              style={{ alignSelf: 'center', paddingVertical: 4 }}
            >
              <Text style={{ fontSize: 11, fontWeight: '600', color: theme.textSecondary }}>
                Server: {getAdminRuntimeApiBaseUrl().replace('/api/v1', '')} ·{' '}
                <Text style={{ color: theme.secondary, fontWeight: '700' }}>
                  {serverEditorOpen ? 'Hide' : 'Configure'}
                </Text>
              </Text>
            </TouchableOpacity>

            {serverEditorOpen && (
              <View style={{ gap: 8, paddingTop: 4 }}>
                <AdminInput
                  label="Backend Server URL"
                  placeholder="http://10.114.250.7:5000/api/v1"
                  value={serverUrlInput}
                  onChangeText={setServerUrlInput}
                  autoCapitalize="none"
                />
                <AdminButton
                  title="Save Server URL"
                  variant="outline"
                  onPress={async () => {
                    const saved = await setAdminRuntimeApiBaseUrl(serverUrlInput);
                    setServerUrlInput(saved);
                    setServerEditorOpen(false);
                    setFeedback(null);
                    setPhase('idle');
                  }}
                />
              </View>
            )}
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
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(53,201,208,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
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
