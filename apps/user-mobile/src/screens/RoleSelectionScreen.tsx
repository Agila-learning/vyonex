import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  AccountRole,
  ROLE_METADATA,
  USER_ASSIGNABLE_ROLES,
} from '@vyonex/shared-types';
import { VButton, VCard, VHeader, VInput, VTintedBand } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface RoleSelectionScreenProps {
  onComplete: () => void;
  onBack?: () => void;
}

export const RoleSelectionScreen: React.FC<RoleSelectionScreenProps> = ({
  onComplete,
  onBack,
}) => {
  const { user, assignRoles, refreshSession } = useAuth();
  const { theme } = useTheme();
  const [selected, setSelected] = useState<AccountRole[]>(
    user?.roles.filter((r) => r !== 'SUPER_ADMIN') ?? ['FREELANCER'],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpMsg, setOtpMsg] = useState<string | null>(null);
  const [otpErr, setOtpErr] = useState<string | null>(null);
  const [otpDismissed, setOtpDismissed] = useState(false);

  const toggleRole = (role: AccountRole) => {
    setSelected((prev) =>
      prev.includes(role) ? (prev.length > 1 ? prev.filter((r) => r !== role) : prev) : [...prev, role],
    );
  };

  const handleSave = async () => {
    setError(null);
    setLoading(true);
    try {
      await assignRoles(selected);
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save roles');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <VHeader
          title="Choose Your Professional Roles"
          subtitle="Select one or more account-level business identities"
          onBack={onBack}
        />

        {user && !user.isEmailVerified && !otpDismissed && (
          <VCard style={{ gap: 10, borderColor: theme.secondary, borderWidth: 1.5 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="mail-unread-outline" size={16} color={theme.secondary} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                  Quick Email OTP Verification (Optional)
                </Text>
              </View>
              <TouchableOpacity onPress={() => setOtpDismissed(true)}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textMuted }}>
                  Skip for now
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
              Check {user.email} for your 6-digit verification code or send a fresh OTP. You can also verify later anytime from Settings or Profile.
            </Text>
            <VInput
              label="6-Digit Email OTP"
              placeholder="Enter 6-digit code"
              keyboardType="number-pad"
              maxLength={6}
              value={otpInput}
              error={otpErr ?? undefined}
              onChangeText={(v) => {
                setOtpInput(v.replace(/\D+/g, '').slice(0, 6));
                if (otpErr) setOtpErr(null);
              }}
            />
            {otpMsg && (
              <Text style={{ fontSize: 12, fontWeight: '600', color: theme.success }}>{otpMsg}</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <VButton
                title="Send / Resend OTP"
                variant="outline"
                loading={otpSending}
                disabled={otpBusy || otpSending}
                onPress={async () => {
                  setOtpErr(null);
                  setOtpMsg(null);
                  setOtpSending(true);
                  try {
                    const res = await userApi.auth.requestEmailOtp();
                    setOtpMsg(
                      res.data.cooldownActive
                        ? 'Code recently sent — check inbox or wait 60s.'
                        : '6-digit OTP sent to your email.',
                    );
                  } catch (e) {
                    setOtpErr(e instanceof Error ? e.message : 'Unable to send OTP.');
                  } finally {
                    setOtpSending(false);
                  }
                }}
                style={{ flex: 1 }}
              />
              <VButton
                title="Verify OTP"
                loading={otpBusy}
                disabled={otpBusy || otpSending || otpInput.trim().length !== 6}
                onPress={async () => {
                  setOtpErr(null);
                  setOtpMsg(null);
                  setOtpBusy(true);
                  try {
                    await userApi.auth.verifyEmailOtp(otpInput.trim());
                    await refreshSession().catch(() => {});
                    setOtpMsg('Email verified!');
                  } catch (e) {
                    setOtpErr(e instanceof Error ? e.message : 'Invalid or expired OTP.');
                  } finally {
                    setOtpBusy(false);
                  }
                }}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        )}

        <VTintedBand tone="blue" style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="information-circle-outline" size={16} color={theme.secondary} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
              Account Roles vs Project Participation
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
            Account-level professional roles describe how you appear across FIC VYONEX and never grant Super Admin or moderation permissions.
          </Text>
          <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
            Project participation roles (such as Developer, Designer, Investor, or Consultant) are selected separately when posting or joining a project.
          </Text>
        </VTintedBand>

        <View style={styles.list}>
          {USER_ASSIGNABLE_ROLES.map((roleKey) => {
            const meta = ROLE_METADATA[roleKey];
            const isSelected = selected.includes(roleKey);
            return (
              <TouchableOpacity
                key={roleKey}
                activeOpacity={0.85}
                onPress={() => toggleRole(roleKey)}
              >
                <VCard
                  style={{
                    borderColor: isSelected ? theme.secondary : theme.border,
                    borderWidth: isSelected ? 2 : 1,
                  }}
                >
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.roleTitle, { color: theme.textPrimary }]}>
                        {meta.label}
                      </Text>
                      <Text style={[styles.roleDesc, { color: theme.textSecondary }]}>
                        {meta.description}
                      </Text>
                    </View>
                    <Ionicons
                      name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={isSelected ? theme.secondary : theme.textMuted}
                    />
                  </View>
                </VCard>
              </TouchableOpacity>
            );
          })}
        </View>

        {error && <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text>}

        <VButton title="Save Roles & Continue" onPress={handleSave} loading={loading} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 16 },
  list: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roleTitle: { fontSize: 16, fontWeight: '700' },
  roleDesc: { fontSize: 13, marginTop: 4, lineHeight: 18 },
});
