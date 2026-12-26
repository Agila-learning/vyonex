import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CampaignAgreementItem,
  CampaignApplicationItem,
  CampaignInvitationItem,
  CampaignNegotiationItem,
} from '@vyonex/shared-types';
import { formatCompactCount, formatCurrencyInr } from '@vyonex/shared-utils';
import { VBadge, VButton, VCard, VEmptyState, VHeader, VInput, useVToast } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { userApi } from '../../lib/api';

/* 1. Application Submission Screen */
export const CampaignApplyScreen: React.FC<{
  campaignId: string;
  onBack: () => void;
  onSubmitted: () => void;
}> = ({ campaignId, onBack, onSubmitted }) => {
  const { theme } = useTheme();
  const { showToast } = useVToast();
  const [introduction, setIntroduction] = useState('');
  const [suitabilityReason, setSuitabilityReason] = useState('');
  const [proposedPrice, setProposedPrice] = useState('15000');
  const [deliverablesText, setDeliverablesText] = useState('1 Dedicated Video, 2 Short Reels');
  const [portfolioLink, setPortfolioLink] = useState('');
  const [previousWorkNotes, setPreviousWorkNotes] = useState('');
  const [availability, setAvailability] = useState('Available within 7 days');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    if (introduction.trim().length < 15 || suitabilityReason.trim().length < 15) {
      setError('Introduction and suitability pitch must each be at least 15 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await userApi.sponsorships.submitApplication(campaignId, {
        introduction: introduction.trim(),
        suitabilityReason: suitabilityReason.trim(),
        proposedPrice: Number(proposedPrice) || 0,
        currency: 'INR',
        expectedDeliverables: deliverablesText.split(',').map((s) => s.trim()).filter(Boolean),
        portfolioLinks: portfolioLink.trim() ? [portfolioLink.trim()] : [],
        previousWorkNotes: previousWorkNotes.trim() || undefined,
        availability: availability.trim(),
      });
      showToast('Application Sent', 'Your campaign proposal has been submitted.', 'success');
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit application');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <VHeader title="Apply to Campaign" subtitle="Pitch your creative plan & pricing" onBack={onBack} />
        {error && <Text style={{ color: theme.danger, fontSize: 12 }}>{error}</Text>}
        <VCard style={{ gap: 12 }}>
          <VInput label="Introduction *" value={introduction} onChangeText={setIntroduction} multiline />
          <VInput label="Why You Fit This Campaign *" value={suitabilityReason} onChangeText={setSuitabilityReason} multiline />
          <VInput label="Proposed Compensation (INR) *" keyboardType="numeric" value={proposedPrice} onChangeText={setProposedPrice} />
          <VInput label="Expected Deliverables *" value={deliverablesText} onChangeText={setDeliverablesText} />
          <VInput label="Portfolio Link (https://...)" value={portfolioLink} onChangeText={setPortfolioLink} />
          <VInput label="Previous Similar Work" value={previousWorkNotes} onChangeText={setPreviousWorkNotes} multiline />
          <VInput label="Availability *" value={availability} onChangeText={setAvailability} />
        </VCard>
        <VButton title="Submit Campaign Application" loading={submitting} onPress={() => void handleSubmit()} />
      </ScrollView>
    </SafeAreaView>
  );
};

/* 2. Campaign Applications Screen (Brand Management OR Creator My Applications/Invitations) */
export const CampaignApplicationsScreen: React.FC<{
  campaignId?: string;
  onBack: () => void;
  onOpenNegotiation: (applicationId: string) => void;
  onOpenCreatorProfile: (creatorUserId: string) => void;
}> = ({ campaignId, onBack, onOpenNegotiation, onOpenCreatorProfile }) => {
  const { theme } = useTheme();
  const isBrandMode = Boolean(campaignId);
  const [applications, setApplications] = useState<CampaignApplicationItem[]>([]);
  const [invitations, setInvitations] = useState<CampaignInvitationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectTarget, setRejectTarget] = useState<CampaignApplicationItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (isBrandMode && campaignId) {
        const res = await userApi.sponsorships.listCampaignApplications(campaignId, 1, 30);
        setApplications(res.data.items);
      } else {
        const [aRes, iRes] = await Promise.all([
          userApi.sponsorships.getMyApplications(1, 30),
          userApi.sponsorships.getMyInvitations(),
        ]);
        setApplications(aRes.data.items);
        setInvitations(iRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, [campaignId, isBrandMode]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = async (
    applicationId: string,
    status: CampaignApplicationItem['status'],
    extra?: { rejectionReason?: string; requestedInfoMessage?: string },
  ) => {
    await userApi.sponsorships.updateApplicationStatus(applicationId, { status, ...extra });
    await load();
  };

  const handleRespondInvite = async (invitationId: string, accept: boolean) => {
    await userApi.sponsorships.respondInvitation(invitationId, accept);
    await load();
  };

  const handleWithdraw = async (applicationId: string) => {
    await userApi.sponsorships.withdrawApplication(applicationId);
    await load();
  };

  const handleRespondOffer = async (applicationId: string, accept: boolean) => {
    await userApi.sponsorships.respondToDirectOffer(applicationId, { accept });
    await load();
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader
          title={isBrandMode ? 'Campaign Applicants' : 'My Campaign Applications'}
          subtitle={isBrandMode ? 'Compare creators, shortlist, negotiate & accept' : 'Track statuses & invitations'}
          onBack={onBack}
        />

        {!isBrandMode && invitations.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Brand Invitations</Text>
            {invitations.map((inv) => (
              <VCard key={inv.id} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontWeight: '700', color: theme.textPrimary, flex: 1 }}>
                    {inv.campaignTitle}
                  </Text>
                  <VBadge label={inv.status} tone={inv.status === 'PENDING' ? 'blue' : 'success'} />
                </View>
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                  From: {inv.brandName} · Offer: {formatCurrencyInr(inv.proposedCompensation ?? 0)}
                </Text>
                {inv.status === 'PENDING' && (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <VButton
                      title="Accept & Negotiate"
                      onPress={() => void handleRespondInvite(inv.id, true)}
                      style={{ flex: 1, height: 36 }}
                    />
                    <VButton
                      title="Decline"
                      variant="outline"
                      onPress={() => void handleRespondInvite(inv.id, false)}
                      style={{ flex: 1, height: 36 }}
                    />
                  </View>
                )}
              </VCard>
            ))}
          </View>
        )}

        {applications.length === 0 && !loading ? (
          <VEmptyState
            icon="document-text-outline"
            title="No applications yet"
            description={isBrandMode ? 'Creator proposals for this campaign appear here.' : 'Apply to approved sponsorship campaigns in the marketplace.'}
          />
        ) : (
          applications.map((a) => (
            <VCard key={a.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <TouchableOpacity onPress={() => onOpenCreatorProfile(a.creatorUserId)} style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                    {isBrandMode ? `${a.creatorName} (@${a.creatorUsername})` : a.campaignTitle}
                  </Text>
                </TouchableOpacity>
                <VBadge label={a.status} tone={a.status === 'ACCEPTED' ? 'success' : 'blue'} />
              </View>

              {isBrandMode && (
                <Text style={{ fontSize: 12, color: theme.secondary }}>
                  Reach: {formatCompactCount(a.creatorFollowers)} · Engagement: {a.creatorEngagementRate}%{' '}
                  {a.creatorIsVerified ? '· Verified' : '(Self-reported)'}
                </Text>
              )}

              <Text style={{ fontSize: 12, color: theme.textSecondary }}>{a.suitabilityReason}</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                Proposed: {formatCurrencyInr(a.proposedPrice)} · Availability: {a.availability}
              </Text>

              {a.rejectionReason && (
                <Text style={{ fontSize: 11, color: theme.danger }}>Reason: {a.rejectionReason}</Text>
              )}

              <View style={{ flexDirection: 'row', gap: 8 }}>
                {['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'NEGOTIATION', 'OFFER_SENT', 'ACCEPTED'].includes(a.status) && (
                  <VButton
                    title="Negotiation & Terms"
                    variant="secondary"
                    onPress={() => onOpenNegotiation(a.id)}
                    style={{ flex: 1, height: 36 }}
                  />
                )}
                {!isBrandMode && !['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(a.status) && (
                  <VButton
                    title="Withdraw"
                    variant="outline"
                    onPress={() => void handleWithdraw(a.id)}
                    style={{ flex: 1, height: 36 }}
                  />
                )}
              </View>

              {!isBrandMode && a.status === 'OFFER_SENT' && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <VButton
                    title="Accept Agreement & Start"
                    onPress={() => void handleRespondOffer(a.id, true)}
                    style={{ flex: 1, height: 36 }}
                  />
                  <VButton
                    title="Decline Offer"
                    variant="outline"
                    onPress={() => void handleRespondOffer(a.id, false)}
                    style={{ height: 36, paddingHorizontal: 12 }}
                  />
                </View>
              )}

              {isBrandMode && !['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(a.status) && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {a.status !== 'SHORTLISTED' && a.status !== 'OFFER_SENT' && (
                    <VButton
                      title="Shortlist"
                      variant="outline"
                      onPress={() => void handleStatusChange(a.id, 'SHORTLISTED')}
                      style={{ flex: 1, height: 34 }}
                    />
                  )}
                  {a.status !== 'OFFER_SENT' && (
                    <VButton
                      title="Send Formal Offer"
                      onPress={() => void handleStatusChange(a.id, 'OFFER_SENT')}
                      style={{ flex: 1, height: 34 }}
                    />
                  )}
                  <VButton
                    title="Reject"
                    variant="outline"
                    onPress={() => {
                      setRejectTarget(a);
                      setRejectReason('');
                    }}
                    style={{ flex: 1, height: 34 }}
                  />
                </View>
              )}
            </VCard>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(rejectTarget)} transparent animationType="fade" onRequestClose={() => setRejectTarget(null)}>
        <View style={styles.modalBackdrop}>
          <VCard style={{ width: '90%', gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Reject Application</Text>
            <VInput label="Optional Reason" value={rejectReason} onChangeText={setRejectReason} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <VButton title="Cancel" variant="outline" onPress={() => setRejectTarget(null)} style={{ flex: 1 }} />
              <VButton
                title="Confirm Reject"
                onPress={async () => {
                  if (!rejectTarget) return;
                  await handleStatusChange(rejectTarget.id, 'REJECTED', {
                    rejectionReason: rejectReason.trim() || undefined,
                  });
                  setRejectTarget(null);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </VCard>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

/* 3. Brand-Creator Negotiation & Agreement Confirmation Screen */
export const CampaignNegotiationScreen: React.FC<{
  applicationId: string;
  onBack: () => void;
  onOpenCollaboration: (collaborationId: string) => void;
}> = ({ applicationId, onBack, onOpenCollaboration }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const [negotiation, setNegotiation] = useState<CampaignNegotiationItem | null>(null);
  const [agreement, setAgreement] = useState<CampaignAgreementItem | null>(null);
  const [collabId, setCollabId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [counterPrice, setCounterPrice] = useState('');
  const [counterDeliverables, setCounterDeliverables] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userApi.sponsorships.getOrStartNegotiation(applicationId);
      setNegotiation(res.data.negotiation);
      setAgreement(res.data.agreement ?? null);
      setCounterPrice(String(res.data.negotiation.currentProposedPrice));
      setCounterDeliverables(res.data.negotiation.currentDeliverables.join(', '));

      const myCollabs = await userApi.sponsorships.listMyCollaborations();
      const match = myCollabs.data.find((c) => c.applicationId === applicationId);
      if (match) setCollabId(match.id);
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSendRevision = async (isCounteroffer: boolean) => {
    if (!negotiation || !message.trim()) return;
    const res = await userApi.sponsorships.postNegotiationMessage(negotiation.id, {
      message: message.trim(),
      isCounteroffer,
      proposedPrice: isCounteroffer && counterPrice ? Number(counterPrice) : undefined,
      proposedDeliverables:
        isCounteroffer && counterDeliverables.trim()
          ? counterDeliverables.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
    });
    setNegotiation(res.data);
    setMessage('');
  };

  const handleAcceptTerms = async () => {
    if (!negotiation) return;
    const res = await userApi.sponsorships.acceptNegotiationTerms(negotiation.id, { accept: true });
    setNegotiation(res.data.negotiation);
    if (res.data.agreement) setAgreement(res.data.agreement);
    if (res.data.collaborationId) setCollabId(res.data.collaborationId);
  };

  const isBrand = negotiation?.brandUserId === user?.id;
  const iAccepted = isBrand ? negotiation?.brandAcceptedTerms : negotiation?.creatorAcceptedTerms;

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <VHeader title="Campaign Negotiation" subtitle="Counteroffers, revisions & collaboration agreement" onBack={onBack} />
        {negotiation && (
          <>
            <VCard style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Current Terms</Text>
                <VBadge label={negotiation.status} tone={negotiation.status === 'AGREED' ? 'success' : 'blue'} />
              </View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: theme.secondary }}>
                Proposed Compensation: {formatCurrencyInr(negotiation.currentProposedPrice)}
              </Text>
              <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                Deliverables: {negotiation.currentDeliverables.join(' · ')}
              </Text>
              <Text style={{ fontSize: 11, color: theme.textMuted }}>
                Brand Accepted: {negotiation.brandAcceptedTerms ? 'Yes' : 'Pending'} · Creator Accepted:{' '}
                {negotiation.creatorAcceptedTerms ? 'Yes' : 'Pending'}
              </Text>

              {negotiation.status === 'OPEN' && !iAccepted && (
                <VButton title="Explicitly Accept Final Terms" onPress={() => void handleAcceptTerms()} />
              )}
              {collabId && (
                <VButton title="Open Collaboration Workspace" variant="secondary" onPress={() => onOpenCollaboration(collabId)} />
              )}
            </VCard>

            {agreement && (
              <VCard style={{ gap: 6, borderColor: '#16A34A', borderWidth: 1.5 }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#16A34A' }}>
                  Collaboration Agreement v{agreement.agreementVersion ?? 1}{' '}
                  {agreement.isFullyAccepted ? '· Confirmed' : '· Awaiting Creator Acceptance'}
                </Text>
                <Text style={{ fontSize: 12, color: theme.textPrimary }}>
                  {agreement.brandCompanyName} ↔ {agreement.creatorDisplayName} · {formatCurrencyInr(agreement.finalCompensation)}
                </Text>
                {agreement.ownershipAndUsageRights && (
                  <Text style={{ fontSize: 11, color: theme.secondary }}>
                    Rights: {agreement.ownershipAndUsageRights.usageLicense.replace(/_/g, ' ')}
                  </Text>
                )}
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>{agreement.approvalRequirements}</Text>
                <Text style={{ fontSize: 10, color: theme.textMuted }}>{agreement.disclaimerNote}</Text>
              </VCard>
            )}

            {negotiation.revisions.map((r) => (
              <VCard key={r.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                    {r.actorName} ({r.actorRole})
                  </Text>
                  {r.isCounteroffer && <VBadge label="Counteroffer" tone="violet" />}
                </View>
                <Text style={{ fontSize: 13, color: theme.textSecondary }}>{r.message}</Text>
                {r.proposedPrice !== undefined && (
                  <Text style={{ fontSize: 11, color: theme.secondary }}>
                    Offer Price: {formatCurrencyInr(r.proposedPrice)}
                  </Text>
                )}
              </VCard>
            ))}

            {negotiation.status === 'OPEN' && (
              <VCard style={{ gap: 10 }}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Send Message or Counteroffer</Text>
                <VInput label="Message *" value={message} onChangeText={setMessage} multiline />
                <VInput label="Counteroffer Price (INR)" keyboardType="numeric" value={counterPrice} onChangeText={setCounterPrice} />
                <VInput label="Updated Deliverables (comma-separated)" value={counterDeliverables} onChangeText={setCounterDeliverables} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <VButton title="Send Note" variant="outline" onPress={() => void handleSendRevision(false)} style={{ flex: 1 }} />
                  <VButton title="Send Counteroffer" onPress={() => void handleSendRevision(true)} style={{ flex: 1 }} />
                </View>
              </VCard>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 33, 61, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
