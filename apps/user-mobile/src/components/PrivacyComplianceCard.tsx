import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { AccountDeletionResponse, BlockedUserItem, PlatformPoliciesSummary } from '@vyonex/shared-types';
import { RADII } from '@vyonex/design-tokens';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { VBadge, VButton, VCard, VConfirmModal, VInput, useVToast } from './ui';

function formatExportCounts(data: Record<string, unknown>): string {
  const videos = Array.isArray(data.videos) ? data.videos.length : 0;
  const projects = Array.isArray(data.projects) ? data.projects.length : 0;
  const subs = Array.isArray(data.subscriptions) ? data.subscriptions.length : 0;
  const notifs = typeof data.notificationsCount === 'number' ? data.notificationsCount : 0;
  return `${videos} videos · ${projects} projects · ${subs} subscriptions · ${notifs} notifications`;
}

export const PrivacyComplianceCard: React.FC = () => {
  const { user, refreshSession, logout } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [policies, setPolicies] = useState<PlatformPoliciesSummary | null>(null);
  const [loadingPolicies, setLoadingPolicies] = useState(true);
  const [showPolicyDetails, setShowPolicyDetails] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);

  const [exportBusy, setExportBusy] = useState(false);
  const [exportData, setExportData] = useState<Record<string, unknown> | null>(null);

  const [deleteReason, setDeleteReason] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deletionResult, setDeletionResult] = useState<AccountDeletionResponse | null>(null);

  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([]);
  const [showBlocked, setShowBlocked] = useState(false);
  const [loadingBlocked, setLoadingBlocked] = useState(false);

  const loadBlockedUsers = useCallback(async () => {
    setLoadingBlocked(true);
    try {
      const res = await userApi.social.getBlockedUsers(1, 25);
      setBlockedUsers(res.data.items);
    } catch {
      // Non-fatal
    } finally {
      setLoadingBlocked(false);
    }
  }, []);

  const loadPolicies = useCallback(async () => {
    setLoadingPolicies(true);
    try {
      const res = await userApi.users.getPolicies();
      setPolicies(res.data);
    } catch {
      // Keep UI usable even if offline
    } finally {
      setLoadingPolicies(false);
    }
  }, []);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  const handleAcceptConsent = async () => {
    const targetVersion = policies?.versions.privacyPolicy ?? '2026-12-v1';
    setConsentBusy(true);
    try {
      await userApi.users.acceptConsent(targetVersion);
      await refreshSession();
      showToast('Consent Recorded', `Accepted policy version ${targetVersion}.`, 'success');
    } catch (err) {
      showToast('Consent Error', err instanceof Error ? err.message : 'Unable to record consent', 'error');
    } finally {
      setConsentBusy(false);
    }
  };

  const handleExportData = async () => {
    setExportBusy(true);
    try {
      const res = await userApi.users.exportMyData();
      setExportData(res.data);
      const jsonString = JSON.stringify(res.data, null, 2);

      const webDoc = (
        globalThis as unknown as {
          document?: {
            createElement?: (tag: string) => { href: string; download: string; click: () => void };
          };
        }
      ).document;
      if (Platform.OS === 'web' && webDoc?.createElement) {
        const anchor = webDoc.createElement('a');
        anchor.href = `data:application/json;charset=utf-8,${encodeURIComponent(jsonString)}`;
        anchor.download = `vyonex-data-export-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click();
      } else {
        await Share.share({
          title: 'FIC VYONEX Personal Data Export',
          message: jsonString.slice(0, 12000),
        }).catch(() => {});
      }
      showToast('Data Export Ready', 'Your personal DPDP data export has been compiled.', 'success');
    } catch (err) {
      showToast('Export Failed', err instanceof Error ? err.message : 'Unable to export data', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleteBusy(true);
    try {
      const res = await userApi.users.deleteMyAccount(deleteReason.trim() || undefined);
      setDeletionResult(res.data);
      setConfirmDeleteOpen(false);
      showToast(
        'Deletion Scheduled',
        'Active sessions revoked. Signing out shortly.',
        'info',
      );
      setTimeout(() => {
        void logout();
      }, 1200);
    } catch (err) {
      showToast(
        'Deletion Error',
        err instanceof Error ? err.message : 'Unable to submit deletion request',
        'error',
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const latestPolicyVersion = policies?.versions.privacyPolicy ?? '2026-12-v1';
  const consentUpToDate = user?.privacyConsentVersion === latestPolicyVersion;
  const scheduledDeletionAt = deletionResult?.deletionScheduledAt ?? user?.deletionScheduledAt;
  const requestedDeletionAt = deletionResult?.deletionRequestedAt ?? user?.deletionRequestedAt;

  return (
    <VCard style={styles.card}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Privacy, Consent &amp; DPDP Rights
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]}>
            Policy disclosures, consent history, personal data export, and account deletion.
          </Text>
        </View>
        <VBadge
          label={consentUpToDate ? 'Consent Active' : 'Review Due'}
          tone={consentUpToDate ? 'success' : 'warning'}
        />
      </View>

      <View style={[styles.infoBox, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
        <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
          Recorded Consent: {user?.privacyConsentVersion ?? 'Not yet recorded'}
        </Text>
        <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>
          {user?.privacyConsentAcceptedAt
            ? `Accepted on ${new Date(user.privacyConsentAcceptedAt).toLocaleString()}`
            : `Latest platform policy version: ${latestPolicyVersion}`}
        </Text>
      </View>

      <View style={styles.actionsRow}>
        <VButton
          title={consentUpToDate ? 'Re-confirm Consent' : `Accept ${latestPolicyVersion}`}
          onPress={() => void handleAcceptConsent()}
          loading={consentBusy}
          style={{ flex: 1 }}
        />
        <VButton
          title={showPolicyDetails ? 'Hide Policies' : 'View Policies'}
          variant="outline"
          onPress={() => setShowPolicyDetails((v) => !v)}
          disabled={loadingPolicies && !policies}
          style={{ flex: 1 }}
        />
      </View>

      {showPolicyDetails && policies && (
        <View style={[styles.policyBox, { borderColor: theme.border, backgroundColor: theme.background }]}>
          <Text style={[styles.policyHeading, { color: theme.textPrimary }]}>
            Policy Versions (v{policies.versions.privacyPolicy})
          </Text>
          <Text style={[styles.policyText, { color: theme.textSecondary }]}>
            Privacy: {policies.versions.privacyPolicy} · Terms: {policies.versions.termsAndConditions} · Refund: {policies.versions.refundPolicy}
          </Text>
          <Text style={[styles.policyText, { color: theme.textSecondary }]}>
            {policies.subscriptionTerms}
          </Text>
          <Text style={[styles.policyText, { color: theme.textSecondary }]}>
            {policies.aiDisclosure}
          </Text>
          <Text style={[styles.policyText, { color: theme.textSecondary }]}>
            {policies.dataRetention}
          </Text>
          <Text style={[styles.policyNotice, { color: theme.textMuted }]}>
            {policies.legalReviewNotice}
          </Text>
        </View>
      )}

      <View style={styles.divider} />

      <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
        Personal Data Export
      </Text>
      <VButton
        title="Export My Data (JSON)"
        variant="outline"
        loading={exportBusy}
        onPress={() => void handleExportData()}
      />
      {exportData && (
        <View style={[styles.infoBox, { backgroundColor: theme.infoSoft, borderColor: theme.secondary }]}>
          <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '700' }}>
            Compiled {typeof exportData.exportedAt === 'string' ? new Date(exportData.exportedAt).toLocaleString() : 'just now'}
          </Text>
          <Text style={{ color: theme.textPrimary, fontSize: 11, marginTop: 2 }}>
            {formatExportCounts(exportData)}
          </Text>
        </View>
      )}

      <View style={styles.divider} />

      <Text style={[styles.sectionLabel, { color: theme.danger }]}>
        Account Deletion Request
      </Text>
      {scheduledDeletionAt ? (
        <View style={[styles.infoBox, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}>
          <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '700' }}>
            Deletion Scheduled for {new Date(scheduledDeletionAt).toLocaleDateString()}
          </Text>
          {requestedDeletionAt && (
            <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>
              Requested: {new Date(requestedDeletionAt).toLocaleString()}
            </Text>
          )}
          <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 4 }}>
            {deletionResult?.complianceNote ??
              'Active sessions revoked. Financial ledgers & tax invoices are retained per statutory obligations.'}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <VInput
            label="Reason for deletion (optional)"
            placeholder="Optional feedback for compliance record"
            value={deleteReason}
            onChangeText={setDeleteReason}
          />
          <VButton
            title="Request Account Deletion"
            variant="danger"
            onPress={() => setConfirmDeleteOpen(true)}
          />
        </View>
      )}

      <View style={styles.divider} />

      <View style={styles.row}>
        <Text style={[styles.sectionLabel, { color: theme.textPrimary }]}>
          Blocked Accounts ({blockedUsers.length})
        </Text>
        <VButton
          title={showBlocked ? 'Hide' : 'Manage'}
          variant="outline"
          loading={loadingBlocked}
          onPress={() => {
            const next = !showBlocked;
            setShowBlocked(next);
            if (next) void loadBlockedUsers();
          }}
        />
      </View>

      {showBlocked && (
        <View style={{ gap: 8 }}>
          {blockedUsers.length === 0 ? (
            <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
              You have not blocked any accounts.
            </Text>
          ) : (
            blockedUsers.map((bu) => (
              <View
                key={bu.userId}
                style={[
                  styles.infoBox,
                  {
                    backgroundColor: theme.surfaceSubtle,
                    borderColor: theme.border,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {bu.fullName}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11 }}>@{bu.username}</Text>
                </View>
                <VButton
                  title="Unblock"
                  variant="outline"
                  onPress={async () => {
                    await userApi.social.unblock(bu.userId);
                    setBlockedUsers((prev) => prev.filter((item) => item.userId !== bu.userId));
                    showToast('Unblocked', `${bu.fullName} has been unblocked.`, 'info');
                  }}
                />
              </View>
            ))
          )}
        </View>
      )}

      <VConfirmModal
        visible={confirmDeleteOpen}
        title="Schedule Account Deletion?"
        description="This immediately blocks logins and revokes all active sessions. Public profile bio/website fields are anonymized and PII deletion completes within 30 days. Statutory tax invoices and audit records are retained as required by law."
        confirmLabel="Confirm Deletion Request"
        destructive
        loading={deleteBusy}
        onConfirm={() => void handleConfirmDeleteAccount()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </VCard>
  );
};

const styles = StyleSheet.create({
  card: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  infoBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: 10,
  },
  actionsRow: { flexDirection: 'row', gap: 8 },
  policyBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: 12,
    gap: 6,
  },
  policyHeading: { fontSize: 13, fontWeight: '700' },
  policyText: { fontSize: 12, lineHeight: 17 },
  policyNotice: { fontSize: 11, fontStyle: 'italic', marginTop: 2 },
  divider: { height: 1, backgroundColor: '#E5EAF3', marginVertical: 2 },
  sectionLabel: { fontSize: 13, fontWeight: '700' },
});
