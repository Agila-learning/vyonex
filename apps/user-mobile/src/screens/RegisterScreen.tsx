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
import {
  ACCOUNT_ROLES,
  AccountRole,
  SUPPORTED_LANGUAGES,
} from '@vyonex/shared-types';
import { registerSchema } from '@vyonex/validation';
import { VButton, VCard, VInput } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface RegisterScreenProps {
  onBack: () => void;
  onLogin: () => void;
}

const QUICK_ROLES: Array<{ key: AccountRole; label: string }> = [
  { key: ACCOUNT_ROLES.FREELANCER, label: 'Freelancer' },
  { key: ACCOUNT_ROLES.COMPANY_OWNER, label: 'Business / Startup' },
  { key: ACCOUNT_ROLES.CONTENT_CREATOR, label: 'Creator' },
  { key: ACCOUNT_ROLES.PROJECT_OWNER, label: 'Project Owner' },
  { key: ACCOUNT_ROLES.BRAND_ADVERTISER, label: 'Brand / Sponsor' },
];

type AuthPhase = 'idle' | 'loading' | 'success' | 'error';

export const RegisterScreen: React.FC<RegisterScreenProps> = ({ onBack, onLogin }) => {
  const { register } = useAuth();
  const { theme } = useTheme();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<string>('English');
  const [selectedRoles, setSelectedRoles] = useState<AccountRole[]>([ACCOUNT_ROLES.FREELANCER]);
  const [referralCode, setReferralCode] = useState('');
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
        Animated.timing(pulseAnim, { toValue: 1.07, duration: 500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.96, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, pulseAnim]);

  const toggleRole = (role: AccountRole) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter((r) => r !== role) : prev;
      }
      return [...prev, role];
    });
  };

  const handleRegister = async () => {
    setFeedbackMsg(null);
    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      phoneNumber: phoneNumber.trim() || undefined,
      preferredLanguage,
      referralCode: referralCode.trim() || undefined,
      roles: selectedRoles,
    });

    if (!parsed.success) {
      setPhase('error');
      setFeedbackMsg(parsed.error.issues[0]?.message ?? 'Please check your registration details');
      return;
    }

    setPhase('loading');
    setFeedbackMsg('Creating your VYONEX business account & 7-day trial...');
    try {
      const promise = register(parsed.data);
      setTimeout(() => {
        setPhase((cur) => (cur === 'loading' ? 'success' : cur));
      }, 280);
      await promise;
      setPhase('success');
      setFeedbackMsg('Account created! Entering VYONEX onboarding...');
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedbackMsg(err.message);
      } else {
        setFeedbackMsg('Unable to create account. Check backend connection.');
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
          colors={['#14213D', '#292256', '#8055E8']}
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
              <Text style={styles.tagText}>7-DAY FREE TRIAL</Text>
            </View>
          </View>

          <View style={styles.brandHeroRow}>
            <Animated.View style={[styles.emblemBox, { transform: [{ scale: pulseAnim }] }]}>
              <Text style={styles.emblemLetter}>V</Text>
            </Animated.View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Join VYONEX</Text>
              <Text style={styles.heroSub}>Create your multi-role business profile</Text>
            </View>
          </View>
        </LinearGradient>

        <VCard style={styles.card}>
          <VInput
            label="Full Name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Aarav Mehta"
          />
          <VInput
            label="Email Address"
            value={email}
            onChangeText={setEmail}
            placeholder="aarav@company.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <VInput
            label="Mobile Number (Optional)"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            placeholder="+919876543210"
            keyboardType="phone-pad"
          />

          <View style={{ gap: 6 }}>
            <Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>
              Account Roles (Select 1 or more)
            </Text>
            <View style={styles.chipWrap}>
              {QUICK_ROLES.map((r) => {
                const active = selectedRoles.includes(r.key);
                return (
                  <TouchableOpacity
                    key={r.key}
                    onPress={() => toggleRole(r.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.secondary : theme.background,
                        borderColor: active ? theme.secondary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#FFFFFF' : theme.textPrimary,
                      }}
                    >
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>
              Preferred Language
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.langRow}>
              {SUPPORTED_LANGUAGES.map((lang) => {
                const active = preferredLanguage === lang;
                return (
                  <TouchableOpacity
                    key={lang}
                    onPress={() => setPreferredLanguage(lang)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.background,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#FFFFFF' : theme.textPrimary,
                      }}
                    >
                      {lang}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <VInput
            label="Referral Code (Optional)"
            value={referralCode}
            onChangeText={setReferralCode}
            placeholder="VX1234AB"
            autoCapitalize="characters"
          />

          <View style={{ gap: 6 }}>
            <VInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Min 8 chars, upper, lower, number"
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
            <View style={[styles.statusBanner, { backgroundColor: theme.infoSoft, borderColor: theme.secondary }]}>
              <Ionicons name="sync-outline" size={18} color={theme.secondary} />
              <Text style={[styles.statusText, { color: theme.secondary }]}>
                {feedbackMsg ?? 'Setting up account...'}
              </Text>
            </View>
          )}

          {phase === 'success' && (
            <View style={[styles.statusBanner, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
              <Ionicons name="checkmark-circle" size={18} color={theme.success} />
              <Text style={[styles.statusText, { color: theme.success }]}>
                {feedbackMsg ?? 'Account created! Entering workspace...'}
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
                ? 'Creating Account...'
                : phase === 'success'
                  ? 'Account Ready...'
                  : 'Create Account & Continue'
            }
            onPress={() => void handleRegister()}
            loading={phase === 'loading'}
            disabled={phase === 'loading' || phase === 'success'}
          />
        </VCard>

        <View style={styles.footerRow}>
          <Text style={{ color: theme.textSecondary }}>Already registered?</Text>
          <TouchableOpacity onPress={onLogin}>
            <Text style={[styles.linkText, { color: theme.secondary }]}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 16, paddingBottom: 36 },
  heroBanner: {
    borderRadius: 22,
    padding: 18,
    gap: 14,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  heroSub: { color: '#E2E8F0', fontSize: 12, fontWeight: '500', marginTop: 2 },
  card: { gap: 14 },
  fieldLabel: { fontSize: 13, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  langRow: { gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  eyeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end' },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  statusText: { flex: 1, fontSize: 13, fontWeight: '600' },
  footerRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 4 },
  linkText: { fontSize: 13, fontWeight: '700' },
});
