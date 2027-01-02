import { ACCOUNT_ROLES } from '@vyonex/shared-types';
import { BadRequestError, NotFoundError } from '../../common/errors/AppError';
import { AdminAuditLogModel } from '../admin/adminAuditLog.model';
import { RefreshTokenModel } from '../auth/refreshToken.model';
import { NotificationModel } from '../notifications/notification.model';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { ConnectionModel, ConnectionRequestModel } from '../network/connection.model';
import { ProfileViewModel } from '../network/profileView.model';
import { JobApplicationModel, JobPostingModel } from '../jobs/job.model';
import { FeedPostModel } from '../posts/feedPost.model';
import { RoleVerificationModel } from '../roleVerifications/roleVerification.model';
import { StoryHighlightModel, StoryModel } from '../stories/story.model';
import { ProjectModel } from '../projects/models/project.model';
import {
  RewardRedemptionModel,
  RewardExperienceApplicationModel,
} from '../rewards/models/rewardCatalogAndCoupons.model';
import {
  RewardTransactionModel,
  RewardWalletModel,
} from '../rewards/models/rewardWalletLedger.model';
import {
  SubscriptionPaymentModel,
} from '../subscriptions/models/billingAndEvents.model';
import { SubscriptionModel } from '../subscriptions/models/subscriptionCore.model';
import { cancelUserSubscriptionsForAccountDeletion } from '../subscriptions/subscription.service';
import { VideoModel } from '../videos/video.model';
import { UserModel } from './user.model';

export const POLICY_VERSIONS = {
  privacyPolicy: '2026-12-v1',
  termsAndConditions: '2026-12-v1',
  communityGuidelines: '2026-12-v1',
  refundPolicy: '2026-12-v1',
  aiDisclosure: '2026-12-v1',
} as const;

export const privacyService = {
  getPoliciesSummary() {
    return {
      versions: POLICY_VERSIONS,
      legalReviewNotice:
        'Platform policy drafts align with operational workflows and Indian DPDP principles; obtain formal legal sign-off before public launch.',
      subscriptionTerms:
        'FIC VYONEX Premium is ₹149/month (14900 paise INR) with an eligible 7-day trial, recurring mandate disclosure, and access retention until paid cycle expiry upon cancellation.',
      aiDisclosure:
        'Uploaded videos may optionally be processed for transcription, multilingual translation, and synthetic AI audio dubbing with explicit creator/user opt-in and visible AI-generated attribution.',
      dataRetention:
        'Active account profiles are retained while open. Requested deletions revoke active sessions and schedule PII anonymization within 30 days, while tax invoices, payment ledgers, and safety audit logs are retained per statutory obligations.',
    };
  },

  async recordConsentAcceptance(userId: string, version: string) {
    if (!version || version.trim().length < 2) {
      throw new BadRequestError('Consent version string is required', 'INVALID_CONSENT_VERSION');
    }
    const user = await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          privacyConsentVersion: version.trim(),
          privacyConsentAcceptedAt: new Date(),
        },
      },
      { new: true },
    );
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    return {
      privacyConsentVersion: user.privacyConsentVersion,
      privacyConsentAcceptedAt: user.privacyConsentAcceptedAt?.toISOString(),
    };
  },

  async exportPersonalData(userId: string) {
    const [
      user,
      profile,
      videos,
      projects,
      subscriptions,
      payments,
      rewardWallet,
      rewardTransactions,
      redemptions,
      experienceApps,
      notificationsCount,
    ] = await Promise.all([
      UserModel.findById(userId)
        .select(
          'fullName email phoneNumber businessName industry bio website location preferredLanguage interests skills roles activeRole status isVerified isEmailVerified privacyConsentVersion privacyConsentAcceptedAt createdAt updatedAt',
        )
        .lean(),
      ProfileModel.findOne({ userId }).lean(),
      VideoModel.find({ creatorId: userId })
        .select('title description category status originalLanguage viewsCount likesCount createdAt')
        .lean(),
      ProjectModel.find({ ownerId: userId })
        .select('title category status workMode createdAt')
        .lean(),
      SubscriptionModel.find({ userId })
        .select('status planCode startedAt trialEndsAt currentPeriodEnd cancelledAt')
        .lean(),
      SubscriptionPaymentModel.find({ userId })
        .select('internalPaymentRef amountPaise currency status paidAt')
        .lean(),
      RewardWalletModel.findOne({ userId })
        .select(
          'lifetimeEarnedPoints availablePoints pendingPoints redeemedPoints expiredPoints reversedPoints currentLevel',
        )
        .lean(),
      RewardTransactionModel.find({ userId })
        .select('amount transactionType activitySource description status createdAt')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      RewardRedemptionModel.find({ userId })
        .select('rewardName pointsSpent status createdAt')
        .lean(),
      RewardExperienceApplicationModel.find({ userId })
        .select('rewardName status createdAt')
        .lean(),
      NotificationModel.countDocuments({ recipientId: userId }),
    ]);

    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    return {
      exportedAt: new Date().toISOString(),
      account: user,
      professionalProfile: profile,
      videos,
      projects,
      subscriptions,
      payments,
      rewards: {
        wallet: rewardWallet,
        transactions: rewardTransactions,
        redemptions,
        experienceApplications: experienceApps,
      },
      notificationsCount,
    };
  },

  async requestAccountDeletion(userId: string, reason?: string, ipAddress?: string) {
    const user = await UserModel.findById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    if (user.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
      throw new BadRequestError(
        'Super Admin accounts cannot be deleted or blocked through self-service account deletion',
        'SELF_MODIFICATION_BLOCKED',
      );
    }

    // Cancel active provider recurring billing and revoke active trials/mandates before finalizing deletion.
    // Any gateway failure bubbles up so recurring charges are not silently abandoned and deletion can be retried.
    await cancelUserSubscriptionsForAccountDeletion(userId);

    const now = new Date();
    const scheduledAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    // Immediately revoke all sessions, anonymize public bio/phone while keeping financial/audit compliance keys
    user.status = 'BLOCKED';
    user.deletionRequestedAt = user.deletionRequestedAt ?? now;
    user.deletionScheduledAt = user.deletionScheduledAt ?? scheduledAt;
    user.bio = reason ? `[Account deletion requested]` : '[Account deletion requested]';
    user.website = undefined;
    await user.save();

    await RefreshTokenModel.updateMany(
      { userId: user._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: now, revokedReason: 'ACCOUNT_DELETION_REQUESTED' } },
    );
    await notificationService
      .deactivateAllUserPushTokens(userId, 'ACCOUNT_DELETION_REQUESTED')
      .catch(() => {});

    await AdminAuditLogModel.create({
      actorId: user._id,
      actorEmail: 'self-service@privacy.vyonex.local',
      action: 'USER_ACCOUNT_DELETION_REQUESTED',
      targetType: 'USER',
      targetId: user._id.toString(),
      metadata: {
        reasonProvided: Boolean(reason && reason.trim().length > 0),
        deletionRequestedAt: user.deletionRequestedAt.toISOString(),
        deletionScheduledAt: user.deletionScheduledAt.toISOString(),
        status: user.status,
      },
      ...(ipAddress ? { ipAddress } : {}),
    });

    return {
      requested: true,
      deletionRequestedAt: now.toISOString(),
      deletionScheduledAt: scheduledAt.toISOString(),
      complianceNote:
        'All active login sessions were revoked. Payment receipts, tax invoices, and audit logs are retained where required by law.',
    };
  },

  async processDueAccountDeletions(limit = 50): Promise<number> {
    const now = new Date();
    const dueUsers = await UserModel.find({
      status: 'BLOCKED',
      deletionScheduledAt: { $lte: now },
      privacyAnonymizedAt: { $exists: false },
    })
      .select('_id')
      .limit(limit);

    let anonymizedCount = 0;
    for (const u of dueUsers) {
      const uid = u._id.toString();
      const userUpdate = await UserModel.updateOne(
        { _id: u._id, privacyAnonymizedAt: { $exists: false } },
        {
          $set: {
            fullName: 'Deleted VYONEX User',
            email: `deleted-${uid}@anonymized.vyonex.local`,
            bio: '[Anonymized after DPDP deletion period]',
            skills: [],
            interests: [],
            privacyAnonymizedAt: now,
          },
          $unset: {
            phoneNumber: 1,
            avatarUrl: 1,
            website: 1,
            businessName: 1,
            location: 1,
          },
        },
      );
      if (userUpdate.modifiedCount === 0) {
        continue;
      }
      await ProfileModel.updateOne(
        { userId: u._id },
        {
          $set: {
            username: `deleted_${uid.slice(-10)}`,
            companyDetails: {},
            socialLinks: {},
            portfolio: [],
            servicesOffered: [],
            openToWork: false,
            connectionsCount: 0,
          },
          $unset: {
            coverImageUrl: 1,
            operatingAddress: 1,
            headline: 1,
            about: 1,
            statusMessage: 1,
            statusEmoji: 1,
            statusUpdatedAt: 1,
            statusExpiresAt: 1,
          },
        },
      );
      const userConns = await ConnectionModel.find({
        $or: [{ userAId: u._id }, { userBId: u._id }],
      })
        .select('userAId userBId')
        .lean();
      if (userConns.length > 0) {
        const peerIds = userConns.map((c) =>
          c.userAId.toString() === uid ? c.userBId : c.userAId,
        );
        await ConnectionModel.deleteMany({ $or: [{ userAId: u._id }, { userBId: u._id }] });
        await ProfileModel.updateMany(
          { userId: { $in: peerIds }, connectionsCount: { $gt: 0 } },
          { $inc: { connectionsCount: -1 } },
        );
      }
      await ConnectionRequestModel.deleteMany({ $or: [{ senderId: u._id }, { recipientId: u._id }] });
      await ProfileViewModel.deleteMany({ $or: [{ profileOwnerId: u._id }, { viewerId: u._id }] });
      await JobPostingModel.updateMany(
        { posterId: u._id, status: { $in: ['OPEN', 'PAUSED'] } },
        { $set: { status: 'CLOSED' } },
      );
      await notificationService
        .deactivateAllUserPushTokens(uid, 'DPDP_ANONYMIZED')
        .catch(() => {});
      await JobApplicationModel.updateMany(
        { applicantId: u._id },
        {
          $set: { coverNote: '[Anonymized after DPDP deletion period]', status: 'WITHDRAWN' },
          $unset: {
            portfolioUrl: 1,
            expectedCompensation: 1,
            resumeFileName: 1,
            resumeMimeType: 1,
            resumeSizeBytes: 1,
            resumeStorageKey: 1,
          },
        },
      );
      await FeedPostModel.updateMany(
        { authorId: u._id, status: 'PUBLISHED' },
        { $set: { status: 'REMOVED_BY_ADMIN', moderationReason: 'Account anonymized' } },
      );
      await StoryModel.updateMany(
        { creatorId: u._id, status: { $ne: 'DELETED' } },
        { $set: { status: 'DELETED', isHighlightArchived: false } },
      );
      await StoryHighlightModel.deleteMany({ ownerId: u._id });
      await RoleVerificationModel.updateMany(
        { userId: u._id },
        {
          $set: {
            summary: '[Anonymized after DPDP deletion period]',
            evidenceReferences: [],
          },
          $unset: {
            organizationOrHandle: 1,
            auditMetadata: 1,
          },
        },
      );
      await AdminAuditLogModel.create({
        actorId: u._id,
        actorEmail: 'dpdp-anonymizer@privacy.vyonex.local',
        action: 'USER_ACCOUNT_ANONYMIZED',
        targetType: 'USER',
        targetId: uid,
        metadata: {
          anonymizedAt: now.toISOString(),
          locationCleared: true,
          trigger: 'SCHEDULED_DPDP_ANONYMIZATION',
        },
      });
      anonymizedCount += 1;
    }
    return anonymizedCount;
  },
};
