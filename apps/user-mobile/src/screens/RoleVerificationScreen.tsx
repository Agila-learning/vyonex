import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  AccountRole,
  EVIDENCE_TYPE_LABELS,
  ROLE_VERIFICATION_POLICIES,
  RoleVerificationDisplayStatus,
  RoleVerificationEvidenceRef,
  RoleVerificationEvidenceType,
  RoleVerificationPolicy,
  RoleVerificationRecordItem,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import { isSafeHttpUrl, normalizeHttpUrlString } from '@vyonex/validation';
import {
  VBadge,
  VButton,
  VCard,
  VCardSkeleton,
  VHeader,
  VInput,
  VTintedBand,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';

interface RoleVerificationScreenProps {
  initialRole?: AccountRole;
  onBack: () => void;
}

const STATUS_BADGE_META: Record<
  RoleVerificationDisplayStatus,
  { label: string; tone: 'navy' | 'blue' | 'violet' | 'cyan' | 'success' | 'warning' | 'danger' }
> = {
  NOT_SUBMITTED: { label: 'Not submitted', tone: 'navy' },
  DRAFT: { label: 'Draft saved', tone: 'cyan' },
  SUBMITTED: { label: 'Pending review', tone: 'warning' },
  UNDER_REVIEW: { label: 'Under review', tone: 'violet' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  EXPIRED: { label: 'Expired', tone: 'warning' },
};

export const RoleVerificationScreen: React.FC<RoleVerificationScreenProps> = ({
  initialRole,
  onBack,
}) => {
  const { user, refreshSession } = useAuth();
  const { theme } = useTheme();
  const assignedRoles: AccountRole[] = (user?.roles ?? []).filter((r) => r !== 'SUPER_ADMIN');

  const [selectedRole, setSelectedRole] = useState<AccountRole>(
    initialRole && assignedRoles.includes(initialRole)
      ? initialRole
      : assignedRoles[0] ?? 'FREELANCER',
  );
  const [policies, setPolicies] = useState<RoleVerificationPolicy[]>([]);
  const [identityStatus, setIdentityStatus] = useState<string>('UNVERIFIED');
  const [records, setRecords] = useState<RoleVerificationRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [evidenceType, setEvidenceType] = useState<RoleVerificationEvidenceType>('PORTFOLIO_SAMPLE');
  const [summary, setSummary] = useState('');
  const [organizationOrHandle, setOrganizationOrHandle] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [uploadedRefs, setUploadedRefs] = useState<RoleVerificationEvidenceRef[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [polRes, mineRes] = await Promise.all([
        userApi.roleVerifications.getPolicies(),
        userApi.roleVerifications.listMine(),
      ]);
      setPolicies(polRes.data);
      setIdentityStatus(mineRes.data.identityVerificationStatus);
      setRecords(mineRes.data.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activePolicy =
    policies.find((p) => p.accountRole === selectedRole) ?? ROLE_VERIFICATION_POLICIES[selectedRole];
  const activeRecord = records.find((r) => r.accountRole === selectedRole) ?? null;
  const activeStatus: RoleVerificationDisplayStatus =
    activeRecord?.verificationStatus ?? 'NOT_SUBMITTED';

  const getRoleFieldHints = (role: AccountRole) => {
    switch (role) {
      case 'INFLUENCER':
        return {
          orgLabel: 'Primary Creator Handle / Channel Name *',
          orgPlaceholder: 'e.g., @techfounder_in',
          urlLabel: 'Public Creator Channel URL *',
          urlPlaceholder: 'https://youtube.com/@handle or instagram.com/...',
          requireOrg: true,
          requireUrl: true,
          requireUrlOrFile: true,
        };
      case 'CONTENT_CREATOR':
        return {
          orgLabel: 'Creator Brand / Channel Name *',
          orgPlaceholder: 'e.g., FinTech Weekly Studio',
          urlLabel: 'Channel or Portfolio URL * (or attach file)',
          urlPlaceholder: 'https://...',
          requireOrg: true,
          requireUrl: false,
          requireUrlOrFile: true,
        };
      case 'FREELANCER':
        return {
          orgLabel: 'Practice Name / Domain Specialty (Optional)',
          orgPlaceholder: 'e.g., Full-Stack React & Node Consultant',
          urlLabel: 'Portfolio / GitHub / LinkedIn URL * (or attach sample)',
          urlPlaceholder: 'https://github.com/username or portfolio site',
          requireOrg: false,
          requireUrl: false,
          requireUrlOrFile: true,
        };
      case 'COMPANY_OWNER':
        return {
          orgLabel: 'Registered Company / Trade Name *',
          orgPlaceholder: 'e.g., Forge India Connect Pvt. Ltd.',
          urlLabel: 'Official Company Website URL * (or attach GST/CIN)',
          urlPlaceholder: 'https://www.company.com',
          requireOrg: true,
          requireUrl: false,
          requireUrlOrFile: true,
        };
      case 'BRAND_ADVERTISER':
      case 'SPONSOR':
        return {
          orgLabel: 'Brand or Sponsoring Organization *',
          orgPlaceholder: 'e.g., Acme Enterprises India',
          urlLabel: 'Official Brand / Domain URL * (or attach doc)',
          urlPlaceholder: 'https://www.brand.com',
          requireOrg: true,
          requireUrl: false,
          requireUrlOrFile: true,
        };
      default:
        return {
          orgLabel: 'Organization, Agency, or Initiative Name *',
          orgPlaceholder: 'e.g., Apex Growth Partners',
          urlLabel: 'Supporting Website or Case Study URL * (or attach file)',
          urlPlaceholder: 'https://...',
          requireOrg: true,
          requireUrl: false,
          requireUrlOrFile: true,
        };
    }
  };
  const roleHints = getRoleFieldHints(selectedRole);

  // Populate editor cleanly whenever the selected role or fetched record changes
  useEffect(() => {
    const rec = records.find((r) => r.accountRole === selectedRole);
    const pol =
      policies.find((p) => p.accountRole === selectedRole) ?? ROLE_VERIFICATION_POLICIES[selectedRole];
    const allowed = pol?.acceptedEvidenceTypes ?? ['PORTFOLIO_SAMPLE'];

    if (rec) {
      setEvidenceType(allowed.includes(rec.evidenceType) ? rec.evidenceType : allowed[0]);
      setSummary(rec.summary);
      setOrganizationOrHandle(rec.organizationOrHandle ?? '');
      const urlRef = rec.evidenceReferences.find((e) => e.externalUrl);
      setExternalUrl(urlRef?.externalUrl ?? '');
      setUploadedRefs(rec.evidenceReferences.filter((e) => Boolean(e.storageKey)));
    } else {
      setEvidenceType(allowed[0]);
      setSummary('');
      setOrganizationOrHandle('');
      setExternalUrl('');
      setUploadedRefs([]);
    }
    setNotice(null);
    setError(null);
  }, [selectedRole, records, policies]);

  const handleUploadEvidenceImage = async () => {
    setError(null);
    setNotice(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted && Platform.OS !== 'web') {
        setError('Media library permission is required to upload supporting evidence.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      setUploading(true);
      const fileName = asset.fileName || `evidence-${Date.now()}.jpg`;
      const mimeType = asset.mimeType || 'image/jpeg';

      let uploadRes;
      if (Platform.OS === 'web' && asset.uri) {
        const blob = await fetch(asset.uri).then((r) => r.blob());
        uploadRes = await userApi.roleVerifications.uploadEvidence({
          file: blob,
          name: fileName,
          mimeType: blob.type || mimeType,
        });
      } else {
        uploadRes = await userApi.roleVerifications.uploadEvidence({
          uri: asset.uri,
          name: fileName,
          mimeType,
        });
      }

      setUploadedRefs((prev) => [...prev, uploadRes.data]);
      setNotice(`Uploaded "${uploadRes.data.fileName}" privately for reviewer access only.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload verification file');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (submitForReview: boolean) => {
    setError(null);
    setNotice(null);
    if (summary.trim().length < 10) {
      setError('Provide at least 10 characters summarizing your role verification evidence.');
      return;
    }

    const refs: Array<{
      id?: string;
      fileName?: string;
      mimeType?: string;
      sizeBytes?: number;
      storageKey?: string;
      externalUrl?: string;
      note?: string;
    }> = uploadedRefs.map((r) => ({
      id: r.id,
      fileName: r.fileName,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      storageKey: r.storageKey,
      note: r.note,
    }));

    const normalizedExtUrl = externalUrl.trim() ? normalizeHttpUrlString(externalUrl.trim()) : '';
    if (normalizedExtUrl) {
      if (!isSafeHttpUrl(normalizedExtUrl)) {
        setError('Enter a valid http:// or https:// reference URL.');
        return;
      }
      refs.push({ externalUrl: normalizedExtUrl, fileName: 'Supporting Web Reference' });
    }

    if (submitForReview) {
      if (roleHints.requireOrg && organizationOrHandle.trim().length < 2) {
        setError(`${roleHints.orgLabel.replace(' *', '')} is required for ${getRoleLabel(selectedRole)}.`);
        return;
      }
      if (roleHints.requireUrl && !normalizedExtUrl) {
        setError(`${roleHints.urlLabel.replace(' *', '')} is required for ${getRoleLabel(selectedRole)}.`);
        return;
      }
      if (roleHints.requireUrlOrFile && uploadedRefs.length === 0 && !normalizedExtUrl) {
        setError(
          `Attach at least one private evidence file or enter a valid public URL for ${getRoleLabel(selectedRole)}.`,
        );
        return;
      }
    }

    setBusy(true);
    try {
      const res = await userApi.roleVerifications.submitOrUpdate({
        accountRole: selectedRole,
        evidenceType,
        summary: summary.trim(),
        ...(organizationOrHandle.trim()
          ? { organizationOrHandle: organizationOrHandle.trim() }
          : {}),
        evidenceReferences: refs,
        submitForReview,
      });

      setRecords((prev) => {
        const next = prev.filter((r) => r.accountRole !== res.data.accountRole);
        return [res.data, ...next];
      });
      await refreshSession().catch(() => {});
      setNotice(
        submitForReview
          ? `${getRoleLabel(selectedRole)} verification submitted for review.`
          : 'Verification draft saved.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save verification');
    } finally {
      setBusy(false);
    }
  };

  const canEdit =
    activeStatus === 'NOT_SUBMITTED' ||
    activeStatus === 'DRAFT' ||
    activeStatus === 'REJECTED' ||
    activeStatus === 'EXPIRED';

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Role Verification"
          subtitle="Independent verification per professional role"
          onBack={onBack}
        />

        {/* Layer 1: Account Identity & Email Distinction */}
        <VTintedBand tone="navy" style={{ gap: 6 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Account Verification Overview
            </Text>
            <VBadge
              label={`Identity: ${identityStatus}`}
              tone={identityStatus === 'VERIFIED' ? 'success' : 'blue'}
            />
          </View>
          <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
            Email confirmation ({user?.isEmailVerified ? 'Confirmed' : 'Pending'}) is separate
            from per-role professional verification. Verifying one business role never
            automatically verifies another role or grants Super Admin access.
          </Text>
        </VTintedBand>

        {loading && records.length === 0 ? (
          <View style={{ gap: 10 }}>
            <VCardSkeleton />
            <VCardSkeleton />
          </View>
        ) : null}

        {error && (
          <VCard style={{ borderColor: theme.danger, borderWidth: 1 }}>
            <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>{error}</Text>
          </VCard>
        )}

        {notice && (
          <VCard style={{ borderColor: theme.success, borderWidth: 1 }}>
            <Text style={{ color: theme.success, fontSize: 12, fontWeight: '600' }}>{notice}</Text>
          </VCard>
        )}

        {/* Selected Professional Roles with Independent Status Pills */}
        <VCard style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Your Professional Roles
          </Text>
          <Text style={{ fontSize: 12, color: theme.textSecondary }}>
            Select a role below to inspect requirements, status, or submit evidence. Switching
            account roles never deletes existing verification history.
          </Text>

          <View style={{ gap: 8 }}>
            {assignedRoles.map((role) => {
              const rec = records.find((r) => r.accountRole === role);
              const status: RoleVerificationDisplayStatus = rec?.verificationStatus ?? 'NOT_SUBMITTED';
              const meta = STATUS_BADGE_META[status];
              const isSelected = selectedRole === role;

              const ctaLabel =
                status === 'NOT_SUBMITTED'
                  ? 'Submit'
                  : status === 'DRAFT'
                    ? 'Continue'
                    : status === 'REJECTED'
                      ? 'Resubmit'
                      : status === 'EXPIRED'
                        ? 'Renew'
                        : 'Details';

              return (
                <TouchableOpacity
                  key={role}
                  onPress={() => setSelectedRole(role)}
                  activeOpacity={0.85}
                  style={[
                    styles.roleCard,
                    {
                      borderColor: isSelected ? theme.secondary : theme.border,
                      backgroundColor: isSelected ? theme.infoSoft : theme.surfaceSubtle,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                      {getRoleLabel(role)}
                    </Text>
                    {rec?.expiryDate && status === 'VERIFIED' && (
                      <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                        Valid until {new Date(rec.expiryDate).toLocaleDateString()}
                      </Text>
                    )}
                    {rec?.rejectionReason && status === 'REJECTED' && (
                      <Text style={{ fontSize: 11, color: theme.danger }}>
                        Feedback: {rec.rejectionReason}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <VBadge label={meta.label} tone={meta.tone} />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>
                      {ctaLabel} →
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </VCard>

        {/* Active Role Policy + Submission / Status Panel */}
        {activePolicy && (
          <VCard style={{ gap: 12 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {activePolicy.title}
              </Text>
              <VBadge
                label={STATUS_BADGE_META[activeStatus].label}
                tone={STATUS_BADGE_META[activeStatus].tone}
              />
            </View>

            <View style={[styles.policyBox, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
              <Text style={[styles.policyHeading, { color: theme.textPrimary }]}>
                Why verification is requested
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
                {activePolicy.whyNeeded} {activePolicy.capabilityNote}
              </Text>

              <Text style={[styles.policyHeading, { color: theme.textPrimary, marginTop: 8 }]}>
                Required &amp; optional evidence
              </Text>
              {activePolicy.requiredInfo.map((line) => (
                <Text key={line} style={{ fontSize: 12, color: theme.textSecondary }}>
                  • Required: {line}
                </Text>
              ))}
              {activePolicy.optionalInfo.map((line) => (
                <Text key={line} style={{ fontSize: 12, color: theme.textMuted }}>
                  • Optional: {line}
                </Text>
              ))}

              <Text style={[styles.policyHeading, { color: theme.textPrimary, marginTop: 8 }]}>
                Privacy &amp; review notice
              </Text>
              <Text style={{ fontSize: 11, color: theme.textSecondary, lineHeight: 16 }}>
                {activePolicy.privacyExplanation} {activePolicy.reviewExpectationNotice}
              </Text>
            </View>

            {activeRecord && (
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                  Submission Version #{activeRecord.verificationVersion}
                </Text>
                {activeRecord.submittedAt && (
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                    Submitted: {new Date(activeRecord.submittedAt).toLocaleString()}
                  </Text>
                )}
                {activeRecord.reviewedAt && (
                  <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                    Reviewed: {new Date(activeRecord.reviewedAt).toLocaleString()}
                  </Text>
                )}
              </View>
            )}

            {canEdit ? (
              <View style={{ gap: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                  Evidence Type
                </Text>
                <View style={{ gap: 6 }}>
                  {activePolicy.acceptedEvidenceTypes.map((et) => {
                    const chosen = evidenceType === et;
                    return (
                      <TouchableOpacity
                        key={et}
                        onPress={() => setEvidenceType(et)}
                        style={[
                          styles.choiceRow,
                          {
                            borderColor: chosen ? theme.secondary : theme.border,
                            backgroundColor: chosen ? theme.infoSoft : theme.surface,
                          },
                        ]}
                      >
                        <Ionicons
                          name={chosen ? 'radio-button-on' : 'radio-button-off'}
                          size={18}
                          color={chosen ? theme.secondary : theme.textMuted}
                        />
                        <Text style={{ fontSize: 12, fontWeight: '600', color: theme.textPrimary, flex: 1 }}>
                          {EVIDENCE_TYPE_LABELS[et]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <VInput
                  label={roleHints.orgLabel}
                  value={organizationOrHandle}
                  onChangeText={setOrganizationOrHandle}
                  placeholder={roleHints.orgPlaceholder}
                />

                <VInput
                  label="Verification Summary *"
                  value={summary}
                  onChangeText={setSummary}
                  multiline
                  placeholder="Explain your business, portfolio credentials, or channel ownership..."
                />

                <VInput
                  label={roleHints.urlLabel}
                  value={externalUrl}
                  onChangeText={setExternalUrl}
                  placeholder={roleHints.urlPlaceholder}
                  autoCapitalize="none"
                />

                <View style={{ gap: 6 }}>
                  <VButton
                    title={uploading ? 'Uploading Privately...' : 'Attach Private Evidence Image'}
                    variant="outline"
                    loading={uploading}
                    onPress={() => void handleUploadEvidenceImage()}
                    leftIcon={<Ionicons name="cloud-upload-outline" size={16} color={theme.secondary} />}
                  />
                  {uploadedRefs.map((ref) => (
                    <View
                      key={ref.id}
                      style={[
                        styles.fileChip,
                        { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                      ]}
                    >
                      <Ionicons name="document-lock-outline" size={15} color={theme.secondary} />
                      <Text style={{ fontSize: 12, color: theme.textPrimary, flex: 1 }} numberOfLines={1}>
                        {ref.fileName || 'Private evidence attachment'}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          setUploadedRefs((prev) => prev.filter((item) => item.id !== ref.id))
                        }
                      >
                        <Ionicons name="close-circle" size={18} color={theme.textMuted} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>

                <View style={styles.btnRow}>
                  <VButton
                    title="Save Draft"
                    variant="outline"
                    disabled={busy}
                    onPress={() => void handleSubmit(false)}
                    style={{ flex: 1 }}
                  />
                  <VButton
                    title={
                      activeStatus === 'REJECTED'
                        ? 'Resubmit for Review'
                        : activeStatus === 'EXPIRED'
                          ? 'Renew Verification'
                          : 'Submit for Review'
                    }
                    loading={busy}
                    onPress={() => void handleSubmit(true)}
                    style={{ flex: 1.5 }}
                  />
                </View>
              </View>
            ) : (
              <VTintedBand tone={activeStatus === 'VERIFIED' ? 'blue' : 'navy'} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {busy && <ActivityIndicator size="small" color={theme.secondary} />}
                  <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>
                    {activeStatus === 'VERIFIED'
                      ? `${getRoleLabel(selectedRole)} is Verified`
                      : 'Application currently under administrative review'}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  {activeStatus === 'VERIFIED'
                    ? 'Your verified badge is shown strictly on this role across FIC VYONEX.'
                    : 'Duplicate submissions for this role are locked until review finishes.'}
                </Text>
              </VTintedBand>
            )}
          </VCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.2,
  },
  policyBox: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 3 },
  policyHeading: { fontSize: 12, fontWeight: '700' },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
