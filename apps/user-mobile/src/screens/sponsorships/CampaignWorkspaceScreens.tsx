import React, { useCallback, useEffect, useState } from 'react';
import {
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
import { VBadge, VButton, VCard, VEmptyState, VHeader, VHeroBanner, VInput, useVToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

/* 1. Collaboration Workspace & Deliverables Screen */
export const CampaignWorkspaceScreen: React.FC<{
  collaborationId: string;
  onBack: () => void;
  onOpenSubmission: (collaborationId: string, deliverableId?: string) => void;
  onOpenPayments: () => void;
  onOpenChat?: (conversationId: string) => void;
}> = ({ collaborationId, onBack, onOpenSubmission, onOpenPayments, onOpenChat }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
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
            {onOpenChat && (
              <VButton
                title="Open Sponsorship Chat"
                variant="outline"
                onPress={async () => {
                  try {
                    const conv = await userApi.sponsorships.openCollaborationChat(collaborationId);
                    onOpenChat(conv.data.id);
                  } catch (err) {
                    showToast('Chat Unavailable', err instanceof Error ? err.message : 'Unable to open chat', 'error');
                  }
                }}
              />
            )}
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
  const { showToast } = useVToast();
  const [deliverables, setDeliverables] = useState<CampaignDeliverableItem[]>([]);
  const [submissions, setSubmissions] = useState<CampaignSubmissionItem[]>([]);
  const [myRole, setMyRole] = useState<'BRAND' | 'CREATOR'>('CREATOR');
  const [selectedDelivId, setSelectedDelivId] = useState(initialDeliverableId ?? '');
  const [submissionType, setSubmissionType] = useState<'VIDEO' | 'IMAGE' | 'DOCUMENT' | 'EXTERNAL_LINK'>('EXTERNAL_LINK');
  const [mediaUrl, setMediaUrl] = useState('');
  const [linkedVideoId, setLinkedVideoId] = useState('');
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
      showToast('Missing Details', 'Select a deliverable and upload media or paste a valid URL.', 'warning');
      return;
    }
    try {
      await userApi.sponsorships.submitContent(collaborationId, {
        deliverableId: selectedDelivId,
        submissionType,
        mediaUrl: mediaUrl.trim(),
        linkedVideoId: linkedVideoId.trim() || undefined,
        caption: caption.trim() || undefined,
      });
      setMediaUrl('');
      setLinkedVideoId('');
      setCaption('');
      await load();
    } catch (err) {
      showToast('Submission Blocked', err instanceof Error ? err.message : 'Unable to submit deliverable', 'error');
    }
  };

  const handleReview = async (
    submissionId: string,
    reviewStatus: 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED',
  ) => {
    if (reviewStatus !== 'APPROVED' && feedback.trim().length < 5) {
      showToast('Feedback Required', 'Enter at least 5 characters explaining revision or rejection.', 'warning');
      return;
    }
    try {
      await userApi.sponsorships.reviewSubmission(submissionId, {
        reviewStatus,
        reviewFeedback: feedback.trim() || undefined,
      });
      setFeedback('');
      await load();
    } catch (err) {
      showToast('Review Error', err instanceof Error ? err.message : 'Unable to review', 'error');
    }
  };

  const handlePublishToPlatform = async (submissionId: string) => {
    try {
      await userApi.sponsorships.publishSubmissionToPlatform(submissionId);
      showToast('Published', 'Sponsored deliverable passed moderation and is marked published.', 'success');
      await load();
    } catch (err) {
      showToast('Moderation Gate', err instanceof Error ? err.message : 'Super Admin video approval required first.', 'warning');
    }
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
            <VInput label="Linked FIC VYONEX Video ID (required for public feed release)" value={linkedVideoId} onChangeText={setLinkedVideoId} placeholder="24-char Video ID (optional)" />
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
            {s.linkedVideoId && (
              <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                FIC VYONEX Video: {s.linkedVideoId} · Moderation Status: {s.linkedVideoStatus || 'PENDING'}
              </Text>
            )}
            {s.adminModerationStatus && s.adminModerationStatus !== 'PENDING' && (
              <VBadge label={`Admin: ${s.adminModerationStatus}`} tone={s.adminModerationStatus === 'APPROVED' ? 'success' : 'danger'} />
            )}
            {s.publishedToPlatformAt && (
              <VBadge label="Published on Platform" tone="success" />
            )}
            {s.caption && <Text style={{ fontSize: 12, color: theme.textSecondary }}>{s.caption}</Text>}
            {s.reviewFeedback && <Text style={{ fontSize: 12, color: theme.danger }}>Feedback: {s.reviewFeedback}</Text>}
            {s.reviewStatus === 'APPROVED' && !s.publishedToPlatformAt && (
              <VButton
                title="Verify Video Moderation & Publish"
                variant="secondary"
                onPress={() => void handlePublishToPlatform(s.id)}
                style={{ height: 36 }}
              />
            )}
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

        <VHeroBanner
          tone={mode === 'creator' ? 'violet' : 'navy'}
          eyebrow={mode === 'creator' ? 'CREATOR PERFORMANCE' : 'SPONSOR ROI & ATTRIBUTION'}
          title={mode === 'creator' ? 'Creator Analytics' : 'Brand Campaign Analytics'}
          subtitle="Gateway/Admin-verified totals are strictly separated from manual external records."
          icon="analytics-outline"
        />

        {creatorStats && (
          <View style={{ gap: 10 }}>
            <View style={styles.kpiGrid}>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#16A34A' }}>{formatCurrencyInr(creatorStats.verifiedPaidEarnings)}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Verified Paid Earnings</Text>
              </VCard>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#356DF3' }}>{formatCurrencyInr(creatorStats.recordedManualEarnings)}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Manual External Recorded</Text>
              </VCard>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#D97706' }}>{formatCurrencyInr(creatorStats.pendingPayments)}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Pending Payouts</Text>
              </VCard>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#8055E8' }}>{creatorStats.applicationSuccessRate}%</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Acceptance ({creatorStats.applicationsAccepted}/{creatorStats.totalCampaignsApplied})</Text>
              </VCard>
            </View>
            <VCard style={{ gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Deliverables &amp; Affiliates</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Active Collabs: {creatorStats.activeCollaborations} · Completed: {creatorStats.completedCampaigns}</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Approved Deliverables: {creatorStats.approvedSubmissions}/{creatorStats.totalSubmissions}</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Referral Clicks: {creatorStats.referralClicks} · Valid Conversions: {creatorStats.referralConversions}</Text>
              <Text style={{ fontSize: 13, color: theme.textPrimary, fontWeight: '600' }}>
                Approved Commissions: {formatCurrencyInr(creatorStats.commissionEarningsApprovedOrPaid)} (Pending/Disputed: {formatCurrencyInr(creatorStats.commissionEarningsPending)})
              </Text>
            </VCard>
          </View>
        )}

        {brandStats && (
          <View style={{ gap: 10 }}>
            <View style={styles.kpiGrid}>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#16A34A' }}>{formatCurrencyInr(brandStats.verifiedPaidExpenditure)}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Verified Paid Spend</Text>
              </VCard>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#356DF3' }}>{formatCurrencyInr(brandStats.manualRecordedExpenditure ?? 0)}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Manual External Spend</Text>
              </VCard>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#8055E8' }}>{brandStats.campaignEnquiriesCount ?? 0}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>CRM Enquiries ({brandStats.campaignLeadConversionsCount ?? 0} Won)</Text>
              </VCard>
              <VCard style={styles.kpiBox}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#D97706' }}>{formatCurrencyInr(brandStats.pendingPaymentsExpenditure ?? 0)}</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>Pending Settlements</Text>
              </VCard>
            </View>
            <VCard style={{ gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Campaign Pipeline &amp; Reach</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Campaigns: {brandStats.totalCampaigns} Total · {brandStats.activeCampaigns} Active · {brandStats.completedCampaigns} Completed</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Creators: {brandStats.acceptedCreators} Accepted · {brandStats.shortlistedCreators} Shortlisted · {brandStats.totalApplicants} Applicants</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Deliverables Approved: {brandStats.approvedDeliverables}/{brandStats.totalDeliverables}</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Committed: {formatCurrencyInr(brandStats.totalCommittedExpenditure)} · Refunded: {formatCurrencyInr(brandStats.refundedExpenditure ?? 0)}</Text>
              <Text style={{ fontSize: 13, color: theme.textSecondary }}>Verified Creator Reach: {brandStats.verifiedCreatorReach.toLocaleString()} (Self-Reported: {brandStats.recordedSelfReportedCreatorReach.toLocaleString()})</Text>
              <Text style={{ fontSize: 13, color: theme.textPrimary, fontWeight: '600' }}>Affiliate Conversions: {brandStats.referralConversions}</Text>
            </VCard>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/* 4. Affiliate Dashboard Screen */
export const AffiliateDashboardScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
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
    showToast('Dispute Logged', 'Super Admin will review this commission.', 'info');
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
                    showToast('Copied', 'Affiliate referral link copied to clipboard.', 'success');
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
  const { showToast } = useVToast();
  const { user } = useAuth();
  const [payments, setPayments] = useState<CampaignPaymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [extModal, setExtModal] = useState<CampaignPaymentItem | null>(null);
  const [extRef, setExtRef] = useState('');
  const [extNote, setExtNote] = useState('');
  const [refundTarget, setRefundTarget] = useState<CampaignPaymentItem | null>(null);
  const [refundAmt, setRefundAmt] = useState('');
  const [refundReason, setRefundReason] = useState('');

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
      showToast('Reference Required', 'External manual settlement requires a transaction reference.', 'warning');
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
                {Number(p.refundedAmount || 0) > 0 && (
                  <Text style={{ fontSize: 11, color: theme.danger }}>
                    Refunded / Requested: {formatCurrencyInr(Number(p.refundedAmount || 0))} {p.refundReason ? `(${p.refundReason})` : ''}
                  </Text>
                )}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {isBrand && p.status !== 'PAID' && p.status !== 'REFUNDED' && (
                    <VButton
                      title="Record Manual External Payment"
                      variant="outline"
                      onPress={() => setExtModal(p)}
                      style={{ flex: 1, height: 36 }}
                    />
                  )}
                  {isBrand && ['PAID', 'PROCESSING', 'PENDING'].includes(p.status) && (
                    <VButton
                      title="Request Refund"
                      variant="outline"
                      onPress={() => {
                        setRefundTarget(p);
                        setRefundAmt(String(p.agreedAmount));
                        setRefundReason('');
                      }}
                      style={{ height: 36, paddingHorizontal: 10 }}
                    />
                  )}
                  {!isBrand && p.status !== 'PAID' && p.status !== 'DISPUTED' && p.status !== 'REFUNDED' && (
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
                      style={{ flex: 1, height: 36 }}
                    />
                  )}
                </View>
              </VCard>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(refundTarget)} transparent animationType="slide" onRequestClose={() => setRefundTarget(null)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Request Sponsorship Refund</Text>
            <VInput label="Refund Amount (INR)" keyboardType="numeric" value={refundAmt} onChangeText={setRefundAmt} />
            <VInput label="Reason *" value={refundReason} onChangeText={setRefundReason} placeholder="Explain cancellation or deliverable issue..." />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setRefundTarget(null)} style={{ flex: 1 }} />
              <VButton
                title="Submit Request"
                onPress={async () => {
                  if (!refundTarget || refundReason.trim().length < 5) {
                    showToast('Reason Required', 'Enter at least 5 characters explaining the refund request.', 'warning');
                    return;
                  }
                  await userApi.sponsorships.requestPaymentRefund(refundTarget.id, {
                    refundAmountInr: Number(refundAmt) || undefined,
                    reason: refundReason.trim(),
                  });
                  setRefundTarget(null);
                  await load();
                }}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>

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
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiBox: { width: '48%', gap: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 33, 61, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
