import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS, VYONEX_BRAND } from '@vyonex/design-tokens';
import { loginSchema } from '@vyonex/validation';
import { UserAuthBackdrop, VFormContainer } from '../components/auth/MobileAuthVisuals';
import { VButton, VInput, VSuccessBanner, useVToast } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getRuntimeApiBaseUrl, setRuntimeApiBaseUrl } from '../lib/api';
import { socketManager } from '../lib/socket';

interface LoginScreenProps {
  onBack: () => void;
  onForgotPassword: () => void;
  onRegister: () => void;
}

type AuthPhase = 'idle' | 'loading' | 'success' | 'error';

const REMEMBER_EMAIL_KEY = 'vyonex_remembered_user_email';

interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, val: string): void;
  removeItem(key: string): void;
}

function getWebStorage(): SimpleStorage | undefined {
  if (Platform.OS !== 'web') return undefined;
  return (globalThis as { localStorage?: SimpleStorage }).localStorage;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onBack,
  onForgotPassword,
  onRegister,
}) => {
  const { login } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [email, setEmail] = useState(() => getWebStorage()?.getItem(REMEMBER_EMAIL_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(Boolean(email));
  const [phase, setPhase] = useState<AuthPhase>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [serverEditorOpen, setServerEditorOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getRuntimeApiBaseUrl());

  const handleSaveServerUrl = async () => {
    const saved = await setRuntimeApiBaseUrl(serverUrlInput);
    socketManager.disconnect();
    setServerUrlInput(saved);
    setServerEditorOpen(false);
    setFeedbackMsg(null);
    setPhase('idle');
    showToast(`API server updated to ${saved}`, 'success');
  };

  const handleLogin = async () => {
    setFeedbackMsg(null);
    setEmailError(undefined);
    setPasswordError(undefined);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') setEmailError(issue.message);
        if (issue.path[0] === 'password') setPasswordError(issue.message);
      }
      setPhase('error');
      setFeedbackMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email and password');
      return;
    }

    const webStorage = getWebStorage();
    if (webStorage) {
      if (rememberMe) webStorage.setItem(REMEMBER_EMAIL_KEY, parsed.data.email);
      else webStorage.removeItem(REMEMBER_EMAIL_KEY);
    }

    setPhase('loading');
    setFeedbackMsg('Verifying credentials with VYONEX Security...');
    try {
      await login(parsed.data.email, parsed.data.password);
      setPhase('success');
      setFeedbackMsg('Authentication verified! Opening your business dashboard...');
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedbackMsg(err.message);
      } else {
        setFeedbackMsg(`Cannot reach server (${getRuntimeApiBaseUrl()}). Tap "Server URL" below if your API IP changed.`);
      }
    }
  };

  return (
    <UserAuthBackdrop
      headlineTop="Welcome"
      headlineAccent="Back!"
      subtitle="Access your video feed, opportunities, messages & workspaces."
      backLabel="Home"
      onBack={onBack}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardHeading}>Sign in to {VYONEX_BRAND.name}</Text>
        <Text style={styles.cardSub}>Access your account to explore new opportunities</Text>
      </View>

      <VFormContainer onSubmit={handleLogin} style={styles.formStack}>
        <View style={styles.formFields}>
          <VInput
            label="Business Email"
            placeholder="you@company.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            leftIcon="mail-outline"
            value={email}
            error={emailError}
            onChangeText={(val) => {
              setEmail(val);
              if (emailError) setEmailError(undefined);
            }}
          />

          <VInput
            label="Password"
            placeholder="Enter your password"
            secureTextEntry
            showPasswordToggle
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            leftIcon="lock-closed-outline"
            value={password}
            error={passwordError}
            onChangeText={(val) => {
              setPassword(val);
              if (passwordError) setPasswordError(undefined);
            }}
          />

          <View style={styles.optionsRow}>
            <TouchableOpacity
              onPress={() => setRememberMe((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
              style={styles.rememberRow}
            >
              <Ionicons
                name={rememberMe ? 'checkbox' : 'square-outline'}
                size={19}
                color={rememberMe ? '#2563EB' : '#94A3B8'}
              />
              <Text style={styles.rememberLabel}>Remember me</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={onForgotPassword} style={styles.forgotLinkBtn}>
              <Text style={styles.linkText}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          {phase === 'loading' && feedbackMsg && (
            <View
              style={[
                styles.statusBanner,
                { backgroundColor: theme.infoSoft, borderColor: '#93C5FD' },
              ]}
            >
              <ActivityIndicator size="small" color={theme.secondary} />
              <Text style={[styles.statusText, { color: '#1D4ED8' }]}>{feedbackMsg}</Text>
            </View>
          )}

          {phase === 'success' && feedbackMsg && (
            <VSuccessBanner title="Login Verified" subtitle={feedbackMsg} />
          )}

          {phase === 'error' && feedbackMsg && (
            <View
              accessibilityRole="alert"
              style={[
                styles.statusBanner,
                { backgroundColor: '#FEECEC', borderColor: '#F5B8B8' },
              ]}
            >
              <Ionicons name="alert-circle" size={19} color="#DC2626" />
              <Text style={[styles.statusText, { color: '#B91C1C' }]}>{feedbackMsg}</Text>
            </View>
          )}

          <TouchableOpacity
            onPress={handleLogin}
            disabled={phase === 'loading' || phase === 'success'}
            accessibilityRole="button"
            activeOpacity={0.9}
            style={[SHADOWS.md, (phase === 'loading' || phase === 'success') && { opacity: 0.7 }]}
          >
            <LinearGradient
              colors={['#1760F0', '#5E4AE8', '#7B3FE4']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitBtn}
            >
              {phase === 'loading' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="log-in-outline" size={19} color="#FFFFFF" />
              )}
              <Text style={styles.submitText}>
                {phase === 'loading'
                  ? 'Signing In...'
                  : phase === 'success'
                    ? 'Verified — Opening Dashboard'
                    : 'Sign In'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </VFormContainer>

      {/* Hairline-flanked Account Switch Footer */}
      <View style={styles.dividerFooter}>
        <View style={styles.hairline} />
        <Text style={styles.footerPrefix}>New to {VYONEX_BRAND.name}?</Text>
        <TouchableOpacity onPress={onRegister}>
          <Text style={styles.footerAction}>Create Business Account</Text>
        </TouchableOpacity>
        <View style={styles.hairline} />
      </View>

      <TouchableOpacity
        onPress={() => setServerEditorOpen((v) => !v)}
        style={{ alignSelf: 'center', paddingVertical: 4 }}
      >
        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>
          Server URL: {getRuntimeApiBaseUrl().replace('/api/v1', '')} ·{' '}
          <Text style={{ color: '#2563EB', fontWeight: '700' }}>
            {serverEditorOpen ? 'Hide' : 'Configure'}
          </Text>
        </Text>
      </TouchableOpacity>

      {serverEditorOpen && (
        <View style={{ gap: 8, backgroundColor: '#F8FAFC', padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#DCE4F2' }}>
          <VInput
            label="Backend Server URL (LAN IP or HTTPS URL)"
            placeholder="http://10.114.250.7:5000/api/v1"
            autoCapitalize="none"
            autoCorrect={false}
            value={serverUrlInput}
            onChangeText={setServerUrlInput}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <VButton
              title="Reset"
              variant="outline"
              onPress={async () => {
                const reset = await setRuntimeApiBaseUrl('');
                socketManager.disconnect();
                setServerUrlInput(reset);
                setServerEditorOpen(false);
                showToast(`Reset to ${reset}`, 'info');
              }}
              style={{ flex: 1, minHeight: 38 }}
            />
            <VButton
              title="Save Server"
              onPress={() => void handleSaveServerUrl()}
              style={{ flex: 1.4, minHeight: 38 }}
            />
          </View>
        </View>
      )}
    </UserAuthBackdrop>
  );
};

const styles = StyleSheet.create({
  cardHeader: {
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  cardHeading: {
    fontSize: 22,
    fontWeight: '800',
    color: '#111E3C',
  },
  cardSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  formStack: {
    width: '100%',
  },
  formFields: {
    gap: 13,
    width: '100%',
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -2,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 4,
  },
  rememberLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#475569',
  },
  forgotLinkBtn: {
    paddingVertical: 4,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
    lineHeight: 17,
  },
  submitBtn: {
    minHeight: 48,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 2,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  dividerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  hairline: {
    flex: 1,
    minWidth: 14,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  footerPrefix: {
    fontSize: 12,
    color: '#64748B',
  },
  footerAction: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1D4ED8',
  },
});
