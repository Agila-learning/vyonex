import React, { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { VYONEX_BRAND } from '@vyonex/design-tokens';
import { loginSchema } from '@vyonex/validation';
import { AdminButton, AdminCard, AdminInput } from '../components/ui';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useTheme } from '../context/ThemeContext';

type AuthPhase = 'idle' | 'loading' | 'success' | 'error';

export const AdminLoginScreen: React.FC = () => {
  const { login } = useAdminAuth();
  const { theme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.96, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, pulseAnim]);

  const handleLogin = async () => {
    setFeedback(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setPhase('error');
      setFeedback(parsed.error.issues[0]?.message ?? 'Enter valid credentials');
      return;
    }

    setPhase('loading');
    setFeedback('Verifying Super Admin role & session...');
    try {
      await login(parsed.data.email, parsed.data.password);
      setPhase('success');
      setFeedback('Super Admin authenticated! Loading console...');
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedback(err.message);
      } else {
        setFeedback('Unable to reach VYONEX backend.');
      }
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={['#14213D', '#1E3158', '#8055E8']} style={styles.hero}>
          <View style={styles.brandRow}>
            <Animated.View style={[styles.emblem, { transform: [{ scale: pulseAnim }] }]}>
              <Text style={styles.emblemText}>V</Text>
            </Animated.View>
            <View style={{ flex: 1 }}>
              <Text style={styles.badge}>SUPER ADMIN MOBILE</Text>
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
          <View style={{ gap: 6 }}>
            <AdminInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Enter password"
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={styles.eyeRow}>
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

          {phase === 'loading' && (
            <View style={[styles.banner, { backgroundColor: theme.background, borderColor: theme.secondary }]}>
              <Ionicons name="sync-outline" size={16} color={theme.secondary} />
              <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600', flex: 1 }}>
                {feedback}
              </Text>
            </View>
          )}
          {phase === 'success' && (
            <View style={[styles.banner, { backgroundColor: theme.background, borderColor: theme.success }]}>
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
            title={phase === 'loading' ? 'Verifying...' : 'Sign In as Super Admin'}
            onPress={() => void handleLogin()}
            loading={phase === 'loading'}
          />
        </AdminCard>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 16, paddingBottom: 32 },
  hero: { borderRadius: 22, padding: 20, gap: 10 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emblem: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(53,201,208,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  badge: { color: '#35C9D0', fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  sub: { color: '#CBD5E1', fontSize: 12, lineHeight: 18 },
  eyeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1 },
});
