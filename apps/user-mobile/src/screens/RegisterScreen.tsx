import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { VyonexApiError } from '@vyonex/api-client';
import { RADII, SHADOWS, VYONEX_BRAND } from '@vyonex/design-tokens';
import {
  ACCOUNT_ROLES,
  AccountRole,
  ROLE_METADATA,
  SUPPORTED_LANGUAGES,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import { isValidIndianPhoneNumber, normalizeIndianPhoneNumber } from '@vyonex/shared-utils';
import { registerSchema } from '@vyonex/validation';
import { UserAuthBackdrop, VFormContainer } from '../components/auth/MobileAuthVisuals';
import { VButton, VInput, VSuccessBanner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface RegisterScreenProps {
  onBack: () => void;
  onLogin: () => void;
}

type AuthPhase = 'idle' | 'loading' | 'success' | 'error';
type Step = 1 | 2 | 3;

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (pw.length === 0) return { score: 0, label: 'Enter at least 8 characters', color: '#94A3B8' };
  if (score <= 1) return { score: 1, label: 'Weak — add uppercase & numbers', color: '#DC2626' };
  if (score === 2) return { score: 2, label: 'Fair — add a symbol for stronger security', color: '#F59E0B' };
  if (score === 3) return { score: 3, label: 'Good password', color: '#356DF3' };
  return { score: 4, label: 'Strong business-grade password', color: '#16A34A' };
}

export const RegisterScreen: React.FC<RegisterScreenProps> = ({ onBack, onLogin }) => {
  const { register } = useAuth();
  const { theme } = useTheme();

  const [step, setStep] = useState<Step>(1);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<string>('English');
  const [selectedRoles, setSelectedRoles] = useState<AccountRole[]>([ACCOUNT_ROLES.FREELANCER]);
  const [referralCode, setReferralCode] = useState('');
  const [password, setPassword] = useState('');
  const [sendEmailOtp, setSendEmailOtp] = useState(true);
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [phase, setPhase] = useState<AuthPhase>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const toggleRole = (role: AccountRole) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter((r) => r !== role) : prev;
      }
      return [...prev, role];
    });
  };

  const goNext = () => {
    setFeedbackMsg(null);
    setPhase('idle');

    if (step === 1) {
      if (fullName.trim().length < 2) {
        setPhase('error');
        setFeedbackMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setPhase('error');
        setFeedbackMsg('Please enter a valid business email address.');
        return;
      }
      if (phoneNumber.trim() && !isValidIndianPhoneNumber(phoneNumber.trim())) {
        setPhase('error');
        setFeedbackMsg('Enter a valid 10-digit Indian mobile number (+91 XXXXX XXXXX).');
        return;
      }
      if (password.length < 8) {
        setPhase('error');
        setFeedbackMsg('Password must be at least 8 characters long.');
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (selectedRoles.length === 0) {
        setPhase('error');
        setFeedbackMsg('Select at least one business role to continue.');
        return;
      }
      setStep(3);
    }
  };

  const handleRegister = async () => {
    setFeedbackMsg(null);
    if (!consentAccepted) {
      setPhase('error');
      setFeedbackMsg('Please accept the Terms & Privacy Policy before creating your account.');
      return;
    }

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      phoneNumber: phoneNumber.trim() ? normalizeIndianPhoneNumber(phoneNumber.trim()) : undefined,
      preferredLanguage,
      referralCode: referralCode.trim() || undefined,
      sendEmailOtp,
      roles: selectedRoles,
    });

    if (!parsed.success) {
      setPhase('error');
      setFeedbackMsg(parsed.error.issues[0]?.message ?? 'Please check your registration details');
      return;
    }

    setPhase('loading');
    setFeedbackMsg('Creating your FIC VYONEX business account & 7-day trial...');
    try {
      await register(parsed.data);
      setPhase('success');
      setFeedbackMsg('Account created! Entering FIC VYONEX onboarding...');
    } catch (err) {
      setPhase('error');
      if (err instanceof VyonexApiError) {
        setFeedbackMsg(err.message);
      } else {
        setFeedbackMsg('Failed to fetch — verify backend server is running on port 5000.');
      }
    }
  };

  return (
    <UserAuthBackdrop
      headlineTop="Join"
      headlineAccent="FIC VYONEX!"
      subtitle="Build your multi-role business profile with a 7-day Premium trial."
      backLabel={step > 1 ? `Step ${step - 1}` : 'Home'}
      onBack={() => (step > 1 ? setStep((s) => (s - 1) as Step) : onBack())}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardHeading}>Create Business Account</Text>
        <Text style={styles.cardSub}>Step {step} of 3 · Multi-role identity & 11 languages</Text>
        <View style={styles.progressTrack}>
          {[1, 2, 3].map((num) => (
            <LinearGradient
              key={num}
              colors={step >= num ? ['#1760F0', '#7B3FE4'] : ['#E2E8F0', '#E2E8F0']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.progressSeg}
            />
          ))}
        </View>
      </View>

      <VFormContainer
        onSubmit={() => {
          if (step < 3) goNext();
          else void handleRegister();
        }}
        style={styles.formStack}
      >
        <View style={styles.formFields}>
          {step === 1 && (
            <>
              <Text style={styles.stepTitle}>1. Identity & Security</Text>
              <VInput
                label="Full Name"
                placeholder="Aarav Sharma"
                leftIcon="person-outline"
                autoComplete="name"
                value={fullName}
                onChangeText={setFullName}
              />
              <VInput
                label="Business Email"
                placeholder="aarav@vyonex.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                leftIcon="mail-outline"
                value={email}
                onChangeText={setEmail}
              />
              <VInput
                label="Indian Mobile Number (+91, optional)"
                placeholder="+91 98765 43210"
                keyboardType="phone-pad"
                autoComplete="tel"
                leftIcon="call-outline"
                value={phoneNumber}
                onChangeText={setPhoneNumber}
              />
              <Text style={{ fontSize: 11, color: '#64748B', marginTop: -4 }}>
                FIC VYONEX operates in India (+91 · INR ₹).
              </Text>
              <VInput
                label="Password"
                placeholder="Minimum 8 characters"
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                leftIcon="lock-closed-outline"
                value={password}
                onChangeText={setPassword}
              />

              <View style={styles.strengthWrap}>
                <View style={styles.strengthBars}>
                  {[1, 2, 3, 4].map((bar) => (
                    <View
                      key={bar}
                      style={[
                        styles.strengthSeg,
                        {
                          backgroundColor: strength.score >= bar ? strength.color : '#E2E8F0',
                        },
                      ]}
                    />
                  ))}
                </View>
                <Text style={{ color: strength.color, fontSize: 12, fontWeight: '600' }}>
                  {strength.label}
                </Text>
              </View>

              <TouchableOpacity
                onPress={goNext}
                accessibilityRole="button"
                activeOpacity={0.9}
                style={SHADOWS.md}
              >
                <LinearGradient
                  colors={['#1760F0', '#5E4AE8', '#7B3FE4']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.submitBtn}
                >
                  <Text style={styles.submitText}>Continue to Roles & Language</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </LinearGradient>
              </TouchableOpacity>
            </>
          )}

          {step === 2 && (
            <>
              <Text style={styles.stepTitle}>2. Professional Roles &amp; Language</Text>
              <Text style={styles.helper}>
                Select one or more account-level professional roles. These do not grant admin permissions; project participation roles are chosen separately per project.
              </Text>

              <View style={styles.roleCardsCol}>
                {USER_ASSIGNABLE_ROLES.map((roleKey) => {
                  const active = selectedRoles.includes(roleKey);
                  const meta = ROLE_METADATA[roleKey];
                  return (
                    <TouchableOpacity
                      key={roleKey}
                      onPress={() => toggleRole(roleKey)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active }}
                      style={[
                        styles.roleSelectCard,
                        {
                          backgroundColor: active ? '#EFF6FF' : '#F8FAFC',
                          borderColor: active ? '#2563EB' : '#DCE4F2',
                        },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: '#1E293B',
                            fontSize: 13,
                            fontWeight: '700',
                          }}
                        >
                          {meta.label}
                        </Text>
                        <Text
                          style={{
                            color: '#475569',
                            fontSize: 11.5,
                            lineHeight: 15,
                          }}
                        >
                          {meta.description}
                        </Text>
                      </View>
                      <Ionicons
                        name={active ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={active ? '#2563EB' : '#94A3B8'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>Preferred Language (AI Subtitles & Feed)</Text>
              <View style={styles.chipWrap}>
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = preferredLanguage === lang;
                  return (
                    <TouchableOpacity
                      key={lang}
                      onPress={() => setPreferredLanguage(lang)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? '#7C3AED' : '#F4F7FC',
                          borderColor: active ? '#7C3AED' : '#DCE4F2',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#FFFFFF' : '#475569',
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.navRow}>
                <VButton
                  title="Back"
                  variant="outline"
                  onPress={() => setStep(1)}
                  style={{ flex: 1 }}
                />
                <TouchableOpacity onPress={goNext} style={{ flex: 1.5 }} activeOpacity={0.9}>
                  <LinearGradient
                    colors={['#1760F0', '#5E4AE8', '#7B3FE4']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.submitBtn, { marginTop: 0 }]}
                  >
                    <Text style={styles.submitText}>Next: Consent</Text>
                    <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </>
          )}

          {step === 3 && (
            <>
              <Text style={styles.stepTitle}>3. Referral & Consent</Text>

              <VInput
                label="Referral / Partner Code (optional)"
                placeholder="Enter invitation code"
                autoCapitalize="characters"
                leftIcon="gift-outline"
                value={referralCode}
                onChangeText={setReferralCode}
              />

              <View style={styles.summaryBox}>
                <Text style={styles.summaryTitle}>Account Summary</Text>
                <Text style={styles.summaryLine}>
                  Name: <Text style={styles.summaryStrong}>{fullName}</Text>
                </Text>
                <Text style={styles.summaryLine}>
                  Email: <Text style={styles.summaryStrong}>{email}</Text>
                </Text>
                <Text style={styles.summaryLine}>
                  Roles:{' '}
                  <Text style={styles.summaryStrong}>
                    {selectedRoles.map((r) => ROLE_METADATA[r].label).join(', ')}
                  </Text>
                </Text>
                <Text style={styles.summaryLine}>
                  Language: <Text style={styles.summaryStrong}>{preferredLanguage}</Text>
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setSendEmailOtp((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: sendEmailOtp }}
                style={[
                  styles.consentRow,
                  {
                    borderColor: sendEmailOtp ? '#356DF3' : '#DCE4F2',
                    backgroundColor: sendEmailOtp ? '#EEF4FF' : '#F4F7FC',
                  },
                ]}
              >
                <Ionicons
                  name={sendEmailOtp ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={sendEmailOtp ? '#356DF3' : '#94A3B8'}
                />
                <Text style={styles.consentText}>
                  Send a 6-digit Email OTP right after registration for fast inbox verification
                  (optional — you can skip or verify anytime later).
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setConsentAccepted((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consentAccepted }}
                style={[
                  styles.consentRow,
                  {
                    borderColor: consentAccepted ? theme.success : '#DCE4F2',
                    backgroundColor: consentAccepted ? '#ECFDF3' : '#F4F7FC',
                  },
                ]}
              >
                <Ionicons
                  name={consentAccepted ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={consentAccepted ? theme.success : '#94A3B8'}
                />
                <Text style={styles.consentText}>
                  I agree to FIC VYONEX Terms of Service, Privacy Policy (DPDP), and understand this
                  account is dedicated to business & professional networking.
                </Text>
              </TouchableOpacity>

              <View style={styles.navRow}>
                <VButton
                  title="Back"
                  variant="outline"
                  onPress={() => setStep(2)}
                  disabled={phase === 'loading' || phase === 'success'}
                  style={{ flex: 1 }}
                />
                <TouchableOpacity
                  onPress={handleRegister}
                  disabled={phase === 'loading' || phase === 'success'}
                  style={[
                    { flex: 1.6 },
                    (phase === 'loading' || phase === 'success') && { opacity: 0.7 },
                  ]}
                  activeOpacity={0.9}
                >
                  <LinearGradient
                    colors={['#1760F0', '#5E4AE8', '#7B3FE4']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.submitBtn, { marginTop: 0 }]}
                  >
                    {phase === 'loading' ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="rocket-outline" size={17} color="#FFFFFF" />
                    )}
                    <Text style={styles.submitText}>
                      {phase === 'loading'
                        ? 'Creating...'
                        : phase === 'success'
                          ? 'Created!'
                          : 'Create Account'}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </>
          )}

          {phase === 'loading' && feedbackMsg && (
            <View style={[styles.statusBanner, { backgroundColor: '#EEF4FF', borderColor: '#93C5FD' }]}>
              <ActivityIndicator size="small" color="#2563EB" />
              <Text style={[styles.statusText, { color: '#1D4ED8' }]}>{feedbackMsg}</Text>
            </View>
          )}

          {phase === 'success' && feedbackMsg && (
            <VSuccessBanner title="Welcome to FIC VYONEX" subtitle={feedbackMsg} />
          )}

          {phase === 'error' && feedbackMsg && (
            <View
              accessibilityRole="alert"
              style={[styles.statusBanner, { backgroundColor: '#FEECEC', borderColor: '#F5B8B8' }]}
            >
              <Ionicons name="alert-circle" size={19} color="#DC2626" />
              <Text style={[styles.statusText, { color: '#B91C1C' }]}>{feedbackMsg}</Text>
            </View>
          )}
        </View>
      </VFormContainer>

      <View style={styles.dividerFooter}>
        <View style={styles.hairline} />
        <Text style={styles.footerPrefix}>Already have a {VYONEX_BRAND.name} account?</Text>
        <TouchableOpacity onPress={onLogin}>
          <Text style={styles.footerAction}>Sign In</Text>
        </TouchableOpacity>
        <View style={styles.hairline} />
      </View>
    </UserAuthBackdrop>
  );
};

const styles = StyleSheet.create({
  cardHeader: {
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  cardHeading: {
    fontSize: 21,
    fontWeight: '800',
    color: '#111E3C',
  },
  cardSub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
  },
  progressTrack: {
    width: '100%',
    flexDirection: 'row',
    gap: 7,
    marginTop: 6,
  },
  progressSeg: {
    flex: 1,
    height: 5,
    borderRadius: 999,
  },
  formStack: {
    width: '100%',
  },
  formFields: {
    gap: 12,
    width: '100%',
  },
  stepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111E3C',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#14213D',
    marginTop: 4,
  },
  helper: {
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
    marginTop: -4,
  },
  strengthWrap: {
    gap: 5,
  },
  strengthBars: {
    flexDirection: 'row',
    gap: 6,
  },
  strengthSeg: {
    flex: 1,
    height: 4,
    borderRadius: 4,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  roleCardsCol: {
    gap: 8,
  },
  roleSelectCard: {
    borderRadius: RADII.md,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  summaryBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#DCE4F2',
    backgroundColor: '#F4F7FC',
    padding: 12,
    gap: 4,
  },
  summaryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111E3C',
    marginBottom: 2,
  },
  summaryLine: {
    fontSize: 12,
    color: '#475569',
  },
  summaryStrong: {
    color: '#111E3C',
    fontWeight: '700',
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
  },
  consentText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#1E293B',
  },
  navRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    alignItems: 'center',
  },
  submitBtn: {
    minHeight: 48,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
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
