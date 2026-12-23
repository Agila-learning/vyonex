import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import {
  AffiliateCommissionItem,
  AffiliateLinkItem,
  BrandAnalyticsDashboard,
  CampaignAgreementItem,
  CampaignCollaborationItem,
  CampaignDeliverableItem,
  CampaignPaymentItem,
  CampaignSubmissionItem,
  CreatorAnalyticsDashboard,
  SOCIAL_PLATFORMS,
  SocialPlatform,
} from '@vyonex/shared-types';
import { formatCurrencyInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

/* 1. Collaboration Workspace & Deliverables Screen */
export const CampaignWorkspaceScreen: React.FC<{
  collaborationId: string;
  onBack: () => void;
  onOpenSubmission: (collaborationId: string, deliverableId?: string) => void;
  onOpenPayments: () => void;
}> = ({ collaborationId, onBack, onOpenSubmission, onOpenPayments }) => {
  const { theme } = useTheme();
  const [collab, setCollab] = useState<CampaignCollaborationItem | null>(null);
  const [agreement, setAgreement] = useState<CampaignAgreementItem | null>(null);
  const [deliverables, setDeliverables] = useState<CampaignDeliverableItem[]>([]);
  const [submissions, setSubmissions] = useState<CampaignSubmissionItem[]>([]);
  const [payment, setPayment] = useState<CampaignPaymentItem | null>(null);
  const [myRole, setMyRole] = useState<'BRAND' | 'CREATOR'>('CREATOR');
  const [loading, setLoading] = useState(true);

  const [newTask, setNewTask] = useState('');
  const [newUpdate, setNewUpdate] = useState('');
  const [delivTitle, setDelivTitle] = useState('');
  const [delivFormat, setDelivFormat] = useState('Short Video');
  const [delivPlatform, setDelivPlatform] = useState<SocialPlatform>('YOUTUBE');
  const [delivModal, setDelivModal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.getWorkspace(collaborationId);
      setCollab(res.data.collaboration);
      setAgreement(res.data.agreement);
      setDeliverables(res.data.deliverables);
      setSubmissions(res.data.submissions);
      setPayment(res.data.payment);
      setMyRole(res.data.myRole);
    } finally {
      setLoading(false);
    }
  }, [collaborationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddTask = async () => {
    if (!newTask.trim()) return;
    await userApi.sponsorships.addOrToggleTask(collaborationId, { title: newTask.trim() });
    setNewTask('');
    await load();
  };

  const handleToggleTask = async (taskId: string, completed: boolean) => {
    await userApi.sponsorships.addOrToggleTask(collaborationId, { completed: !completed }, taskId);
    await load();
  };

  const handlePostUpdate = async () => {
    if (!newUpdate.trim()) return;
    await userApi.sponsorships.postCollaborationUpdate(collaborationId, newUpdate.trim());
    setNewUpdate('');
    await load();
  };

  const handleCreateDeliverable = async () => {
    if (delivTitle.trim().length < 2) return;
    await userApi.sponsorships.createDeliverable(collaborationId, {
      title: delivTitle.trim(),
      format: delivFormat.trim(),
      platform: delivPlatform,
    });
    setDelivModal(false);
    setDelivTitle('');
    await load();
  };

  const handleCompleteCollab = async () => {
    await userApi.sponsorships.completeCollaboration(collaborationId);
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title={collab?.campaignTitle ?? 'Campaign Workspace'}
          subtitle={`Role: ${myRole} · Private Collaboration Room`}
          onBack={onBack}
        />

        {collab && (
          <VCard style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                {collab.brandName} ↔ {collab.creatorName}
              </Text>
              <VBadge label={collab.status} tone={collab.status === 'COMPLETED' ? 'success' : 'blue'} />
            </View>
            <Text style={{ fontSize: 13, color: theme.secondary, fontWeight: '700' }}>
              Agreed Compensation: {formatCurrencyInr(collab.agreedCompensation)}
            </Text>
            {agreement && (
              <Text style={{ fontSize: 11, color: theme.textMuted }}>{agreement.disclaimerNote}</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <VButton
                title={myRole === 'CREATOR' ? 'Submit Content' : `Review Submissions (${submissions.length})`}
                onPress={() => onOpenSubmission(collaborationId, deliverables[0]?.id)}
                style={{ flex: 1, height: 38 }}
              />
              {payment && (
                <VButton
                  title={`Payment: ${payment.status}`}
                  variant="outline"
                  onPress={onOpenPayments}
                  style={{ flex: 1, height: 38 }}
                />
              )}
            </View>
            {myRole === 'BRAND' && collab.status === 'ACTIVE' && (
              <VButton title="Mark Collaboration Completed" variant="secondary" onPress={() => void handleCompleteCollab()} />
            )}
          </VCard>
        )}

        {/* Deliverables Checklist */}
        <VCard style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Deliverables ({deliverables.length})
            </Text>
            {myRole === 'BRAND' && (
              <VButton title="+ Add" onPress={() => setDelivModal(true)} style={{ height: 32, paddingHorizontal: 10 }} />
            )}
          </View>
          {deliverables.map((d) => (
            <View key={d.id} style={[styles.itemRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }}>{d.title}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                  {d.platform} · {d.format}
                </Text>
              </View>
              <TouchableOpacity onPress={() => onOpenSubmission(collaborationId, d.id)}>
                <VBadge label={d.status} tone={d.status === 'APPROVED' || d.status === 'COMPLETED' ? 'success' : 'blue'} />
              </TouchableOpacity>
            </View>
          ))}
        </VCard>

        {/* Tasks */}
        {collab && (
          <VCard style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Workspace Tasks</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <VInput placeholder="Add checklist task..." value={newTask} onChangeText={setNewTask} style={{ flex: 1 }} />
              <VButton title="Add" onPress={() => void handleAddTask()} style={{ height: 42, paddingHorizontal: 14 }} />
            </View>
            {collab.tasks.map((t) => (
              <TouchableOpacity
                key={t.id}
                onPress={() => void handleToggleTask(t.id, t.completed)}
                style={[styles.itemRow, { borderColor: theme.border }]}
              >
                <Text
                  style={{
                    fontSize: 13,
                    color: t.completed ? theme.textMuted : theme.textPrimary,
                    textDecorationLine: t.completed ? 'line-through' : 'none',
                  }}
                >
                  {t.completed ? '☑ ' : '☐ '}
                  {t.title}
                </Text>
              </TouchableOpacity>
            ))}
          </VCard>
        )}

        {/* Updates */}
        {collab && (
          <VCard style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Collaboration Updates</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <VInput placeholder="Post progress update..." value={newUpdate} onChangeText={setNewUpdate} style={{ flex: 1 }} />
              <VButton title="Post" onPress={() => void handlePostUpdate()} style={{ height: 42, paddingHorizontal: 14 }} />
            </View>
            {collab.updates.map((u) => (
              <View key={u.id} style={[styles.itemRow, { borderColor: theme.border, flexDirection: 'column', alignItems: 'flex-start' }]}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.secondary }}>{u.authorName}</Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>{u.content}</Text>
              </View>
            ))}
          </VCard>
        )}
      </ScrollView>

      <Modal visible={delivModal} transparent animationType="fade" onRequestClose={() => setDelivModal(false)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Add Campaign Deliverable</Text>
            <VInput label="Title *" value={delivTitle} onChangeText={setDelivTitle} placeholder="e.g. Launch Demo Reel" />
            <VInput label="Format" value={delivFormat} onChangeText={setDelivFormat} />
            <View style={styles.wrapRow}>
              {SOCIAL_PLATFORMS.map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => setDelivPlatform(p)}
                  style={[styles.chip, { backgroundColor: delivPlatform === p ? theme.secondary : theme.surface, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 11, color: delivPlatform === p ? '#FFF' : theme.textSecondary }}>{p}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setDelivModal(false)} style={{ flex: 1 }} />
              <VButton title="Create" onPress={() => void handleCreateDeliverable()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

/* 2. Content Submission & Brand Approval Screen */
export const ContentSubmissionScreen: React.FC<{
  collaborationId: string;
  initialDeliverableId?: string;
  onBack: () => void;
}> = ({ collaborationId, initialDeliverableId, onBack }) => {
  const { theme } = useTheme();
  const [deliverables, setDeliverables] = useState<CampaignDeliverableItem[]>([]);
  const [submissions, setSubmissions] = useState<CampaignSubmissionItem[]>([]);
  const [myRole, setMyRole] = useState<'BRAND' | 'CREATOR'>('CREATOR');
  const [selectedDelivId, setSelectedDelivId] = useState(initialDeliverableId ?? '');
  const [submissionType, setSubmissionType] = useState<'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'EXTERNAL_LINK'>('EXTERNAL_LINK');
  const [mediaUrl, setMediaUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.getWorkspace(collaborationId);
      setDeliverables(res.data.deliverables);
      setSubmissions(res.data.submissions);
      setMyRole(res.data.myRole);
      if (!selectedDelivId && res.data.deliverables[0]) {
        setSelectedDelivId(res.data.deliverables[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [collaborationId, selectedDelivId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePickAndUpload = async () => {
    const pick = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      quality: 0.85,
    });
    if (pick.canceled || !pick.assets[0]) return;
    const asset = pick.assets[0];
    setUploading(true);
    try {
      const formData = new FormData();
      const mime = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
      if (Platform.OS === 'web') {
        const blob = await fetch(asset.uri).then((r) => r.blob());
        (formData as unknown as { append: (k: string, v: Blob, f: string) => void }).append(
          'file',
          blob,
          asset.fileName || 'submission_media',
        );
      } else {
        formData.append('file', {
          uri: asset.uri,
          name: asset.fileName || 'submission_media',
          type: mime,
        } as unknown as Blob);
      }
      const res = await userApi.sponsorships.uploadCollaborationMedia(collaborationId, formData);
      setMediaUrl(res.data.url);
      setSubmissionType(asset.type === 'video' ? 'VIDEO' : 'IMAGE');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitContent = async () => {
    if (!selectedDelivId || mediaUrl.trim().length < 5) {
      Alert.alert('Missing Details', 'Select a deliverable and upload media or paste a valid URL.');
      return;
    }
    await userApi.sponsorships.submitContent(collaborationId, {
      deliverableId: selectedDelivId,
      submissionType,
      mediaUrl: mediaUrl.trim(),
      caption: caption.trim() || undefined,
    });
    setMediaUrl('');
    setCaption('');
    await load();
  };

  const handleReview = async (
    submissionId: string,
    reviewStatus: 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED',
  ) => {
    await userApi.sponsorships.reviewSubmission(submissionId, {
      reviewStatus,
      reviewFeedback: feedback.trim() || undefined,
    });
    setFeedback('');
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Content Submissions"
          subtitle="Versioned creator uploads & brand review (never auto-posted externally)"
          onBack={onBack}
        />

        {myRole === 'CREATOR' && (
          <VCard style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Submit New Version</Text>
            <View style={styles.wrapRow}>
              {deliverables.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  onPress={() => setSelectedDelivId(d.id)}
                  style={[
                    styles.chip,
                    { backgroundColor: selectedDelivId === d.id ? theme.secondary : theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={{ fontSize: 11, color: selectedDelivId === d.id ? '#FFF' : theme.textPrimary }}>
                    {d.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <VButton title="Pick Video / Image from Device" variant="outline" loading={uploading} onPress={() => void handlePickAndUpload()} />
            <VInput label="Or Paste Content / Preview URL *" value={mediaUrl} onChangeText={setMediaUrl} placeholder="https://..." />
            <VInput label="Caption / Notes" value={caption} onChangeText={setCaption} multiline />
            <VButton title="Submit Content for Brand Approval" onPress={() => void handleSubmitContent()} />
          </VCard>
        )}

        {myRole === 'BRAND' && (
          <VCard style={{ gap: 8 }}>
            <VInput label="Review Feedback (applied to next action)" value={feedback} onChangeText={setFeedback} placeholder="Optional revision notes..." />
          </VCard>
        )}

        {submissions.map((s) => (
          <VCard key={s.id} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={{ fontWeight: '700', color: theme.textPrimary }}>
                Version #{s.version} · {s.submissionType}
              </Text>
              <VBadge label={s.reviewStatus} tone={s.reviewStatus === 'APPROVED' ? 'success' : 'warning'} />
            </View>
            <Text style={{ fontSize: 12, color: theme.secondary }}>{s.mediaUrl}</Text>
            {s.caption && <Text style={{ fontSize: 12, color: theme.textSecondary }}>{s.caption}</Text>}
            {s.reviewFeedback && <Text style={{ fontSize: 12, color: theme.danger }}>Feedback: {s.reviewFeedback}</Text>}
            {myRole === 'BRAND' && s.reviewStatus === 'SUBMITTED' && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <VButton title="Approve" onPress={() => void handleReview(s.id, 'APPROVED')} style={{ flex: 1, height: 36 }} />
                <VButton title="Revise" variant="outline" onPress={() => void handleReview(s.id, 'REVISION_REQUESTED')} style={{ flex: 1, height: 36 }} />
                <VButton title="Reject" variant="outline" onPress={() => void handleReview(s.id, 'REJECTED')} style={{ flex: 1, height: 36 }} />
              </View>
            )}
          </VCard>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 3. Campaign & Creator/Brand Analytics Screen */
export const CampaignAnalyticsScreen: React.FC<{
  mode: 'creator' | 'brand';
  onBack: () => void;
}> = ({ mode, onBack }) => {
  const { theme } = useTheme();
  const [creatorStats, setCreatorStats] = useState<CreatorAnalyticsDashboard | null>(null);
  const [brandStats, setBrandStats] = useState<BrandAnalyticsDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'creator') {
        const res = await userApi.sponsorships.getCreatorAnalytics();
        setCreatorStats(res.data);
      } else {
        const res = await userApi.sponsorships.getBrandAnalytics();
        setBrandStats(res.data);
      }
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title={mode === 'creator' ? 'Creator Sponsorship Analytics' : 'Brand Campaign Analytics'}
          subtitle="Verified metrics and recorded ledger amounts only"
          onBack={onBack}
        />

        {creatorStats && (
          <VCard style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Performance & Earnings Breakdown</Text>
            <Text style={styles.metricLine}>Applied: {creatorStats.totalCampaignsApplied} · Accepted: {creatorStats.applicationsAccepted} ({creatorStats.applicationSuccessRate}%)</Text>
            <Text style={styles.metricLine}>Active Collabs: {creatorStats.activeCollaborations} · Completed: {creatorStats.completedCampaigns}</Text>
            <Text style={styles.metricLine}>Verified Paid Earnings: {formatCurrencyInr(creatorStats.verifiedPaidEarnings)}</Text>
            <Text style={styles.metricLine}>Manual / External Recorded Earnings: {formatCurrencyInr(creatorStats.recordedManualEarnings)}</Text>
            <Text style={styles.metricLine}>Pending Payments: {formatCurrencyInr(creatorStats.pendingPayments)}</Text>
            <Text style={styles.metricLine}>Submissions: {creatorStats.approvedSubmissions}/{creatorStats.totalSubmissions} approved</Text>
            <Text style={styles.metricLine}>Referral Clicks: {creatorStats.referralClicks} · Conversions: {creatorStats.referralConversions}</Text>
            <Text style={styles.metricLine}>Approved Commissions: {formatCurrencyInr(creatorStats.commissionEarningsApprovedOrPaid)} (Pending: {formatCurrencyInr(creatorStats.commissionEarningsPending)})</Text>
          </VCard>
        )}

        {brandStats && (
          <VCard style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Brand Campaign Overview</Text>
            <Text style={styles.metricLine}>Total Campaigns: {brandStats.totalCampaigns} · Active: {brandStats.activeCampaigns} · Completed: {brandStats.completedCampaigns}</Text>
            <Text style={styles.metricLine}>Applicants: {brandStats.totalApplicants} · Shortlisted: {brandStats.shortlistedCreators} · Accepted: {brandStats.acceptedCreators}</Text>
            <Text style={styles.metricLine}>Deliverables Approved: {brandStats.approvedDeliverables}/{brandStats.totalDeliverables}</Text>
            <Text style={styles.metricLine}>Committed Expenditure: {formatCurrencyInr(brandStats.totalCommittedExpenditure)} · Paid: {formatCurrencyInr(brandStats.verifiedPaidExpenditure)}</Text>
            <Text style={styles.metricLine}>Verified Creator Reach: {brandStats.verifiedCreatorReach.toLocaleString()}</Text>
            <Text style={styles.metricLine}>Self-Reported Creator Reach: {brandStats.recordedSelfReportedCreatorReach.toLocaleString()}</Text>
            <Text style={styles.metricLine}>Referral Conversions: {brandStats.referralConversions}</Text>
          </VCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 4. Affiliate Dashboard Screen */
export const AffiliateDashboardScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const [links, setLinks] = useState<AffiliateLinkItem[]>([]);
  const [commissions, setCommissions] = useState<AffiliateCommissionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.getMyAffiliateDashboard();
      setLinks(res.data.links);
      setCommissions(res.data.commissions);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDispute = async (commissionId: string) => {
    await userApi.sponsorships.disputeCommission(commissionId, 'Creator requested audit review of attributed conversion.');
    await load();
    Alert.alert('Dispute Logged', 'Super Admin will review this commission.');
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Affiliate & Referrals" subtitle="Track referral links, clicks & commission payouts" onBack={onBack} />

        {links.length === 0 && !loading ? (
          <VEmptyState icon="link-outline" title="No referral links yet" description="Open an affiliate-enabled campaign to generate your unique referral link." />
        ) : (
          links.map((l) => (
            <VCard key={l.id} style={{ gap: 6 }}>
              <View style={styles.rowBetween}>
                <Text style={{ fontWeight: '800', color: theme.secondary }}>{l.code}</Text>
                <VButton
                  title="Copy Link"
                  variant="outline"
                  onPress={async () => {
                    await Clipboard.setStringAsync(l.referralUrl);
                    Alert.alert('Copied', l.referralUrl);
                  }}
                  style={{ height: 30, paddingHorizontal: 10 }}
                />
              </View>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Clicks: {l.clicksCount} (Unique: {l.uniqueClicksCount}) · Conversions: {l.conversionsCount}
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                Recorded Commissions: {formatCurrencyInr(l.totalCommissionEarned)}
              </Text>
            </VCard>
          ))
        )}

        {commissions.length > 0 && (
          <VCard style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Commission Ledger</Text>
            {commissions.map((c) => (
              <View key={c.id} style={[styles.itemRow, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: theme.textPrimary }}>
                    {formatCurrencyInr(c.amount)} · {c.status}
                  </Text>
                  {c.fraudFlagged && (
                    <Text style={{ fontSize: 11, color: theme.danger }}>Flagged: {c.fraudReason}</Text>
                  )}
                </View>
                {c.status !== 'DISPUTED' && c.status !== 'PAID' && (
                  <VButton title="Dispute" variant="outline" onPress={() => void handleDispute(c.id)} style={{ height: 32, paddingHorizontal: 10 }} />
                )}
              </View>
            ))}
          </VCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 5. Campaign Payment History Screen */
export const CampaignPaymentHistoryScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const [payments, setPayments] = useState<CampaignPaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [extModal, setExtModal] = useState<CampaignPaymentItem | null>(null);
  const [extRef, setExtRef] = useState('');
  const [extNote, setExtNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.listMyPayments();
      setPayments(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRecordExternalPaid = async () => {
    if (!extModal || extRef.trim().length < 4) {
      Alert.alert('Reference Required', 'External manual settlement requires a transaction reference.');
      return;
    }
    await userApi.sponsorships.updatePaymentRecord(extModal.id, {
      status: 'PAID',
      paymentProvider: 'MANUAL_EXTERNAL',
      verificationSource: 'MANUAL_EXTERNAL_RECORD',
      externalReference: extRef.trim(),
      note: extNote.trim() || 'Recorded external payment transfer by brand sponsor.',
    });
    setExtModal(null);
    setExtRef('');
    setExtNote('');
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title="Sponsorship Payment Ledger"
          subtitle="Auditable payment records (Razorpay-ready; manual transfers clearly labeled)"
          onBack={onBack}
        />

        {payments.length === 0 && !loading ? (
          <VEmptyState icon="card-outline" title="No campaign payments yet" description="Payment ledger records appear automatically once a campaign agreement is confirmed." />
        ) : (
          payments.map((p) => {
            const isBrand = p.brandUserId === user?.id;
            return (
              <VCard key={p.id} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontWeight: '800', color: theme.textPrimary }}>
                    Agreed: {formatCurrencyInr(p.agreedAmount)} (Net: {formatCurrencyInr(p.netCreatorAmount)})
                  </Text>
                  <VBadge label={p.status} tone={p.status === 'PAID' ? 'success' : 'warning'} />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  Verification: {p.verificationSource} · Provider: {p.paymentProvider}
                </Text>
                {p.externalReference && (
                  <Text style={{ fontSize: 11, color: theme.secondary }}>Ref: {p.externalReference}</Text>
                )}
                {isBrand && p.status !== 'PAID' && (
                  <VButton
                    title="Record Manual External Payment"
                    variant="outline"
                    onPress={() => setExtModal(p)}
                    style={{ height: 36 }}
                  />
                )}
                {!isBrand && p.status !== 'PAID' && p.status !== 'DISPUTED' && (
                  <VButton
                    title="Dispute Payment"
                    variant="outline"
                    onPress={async () => {
                      await userApi.sponsorships.updatePaymentRecord(p.id, {
                        status: 'DISPUTED',
                        note: 'Creator flagged payment delay for admin review.',
                        disputeReason: 'Settlement delay',
                      });
                      await load();
                    }}
                    style={{ height: 36 }}
                  />
                )}
              </VCard>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(extModal)} transparent animationType="slide" onRequestClose={() => setExtModal(null)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Record External Payment (Manual)
            </Text>
            <VInput label="External Transaction / UTR Reference *" value={extRef} onChangeText={setExtRef} />
            <VInput label="Audit Note" value={extNote} onChangeText={setExtNote} placeholder="Bank transfer / NEFT confirmation..." />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setExtModal(null)} style={{ flex: 1 }} />
              <VButton title="Save Record" onPress={() => void handleRecordExternalPaid()} style={{ flex: 1 }} />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  metricLine: { fontSize: 13, color: '#334155' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 33, 61, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
