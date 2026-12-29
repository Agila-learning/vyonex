import {
  ACCOUNT_ROLES,
  FeatureEntitlementRule,
  SubscriptionPlanTier,
  TrialStatus,
  UserEntitlementSnapshot,
} from '@vyonex/shared-types';
import { ForbiddenError, AppError } from '../../common/errors/AppError';
import { UserModel } from '../users/user.model';
import {
  SubscriptionEntitlementDocument,
  SubscriptionEntitlementModel,
  SubscriptionPlatformConfigModel,
} from './models/planAndConfig.model';
import { SubscriptionModel, SubscriptionTrialModel } from './models/subscriptionCore.model';

const TIER_RANK: Record<SubscriptionPlanTier, number> = {
  FREE: 0,
  PREMIUM: 1,
  BUSINESS: 2,
  ENTERPRISE: 3,
  ADMIN_ONLY: 99,
};

export const DEFAULT_ENTITLEMENT_SEEDS: Array<{
  featureKey: string;
  name: string;
  module: string;
  description: string;
  requiredTier: SubscriptionPlanTier;
  isEnforced: boolean;
}> = [
  {
    featureKey: 'VIDEO_FEED',
    name: 'Business Video Feed & Uploads',
    module: 'videos',
    description: 'Browse, upload, like, comment, save, and share business videos.',
    requiredTier: 'FREE',
    isEnforced: false,
  },
  {
    featureKey: 'ADVANCED_VIDEO_ANALYTICS',
    name: 'Video Performance Analytics',
    module: 'analytics',
    description: 'Detailed impressions, completion rates, and watch duration analytics.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
  {
    featureKey: 'PROJECT_MARKETPLACE',
    name: 'Project Marketplace & Collaboration',
    module: 'projects',
    description: 'Browse projects, apply with proposals, and participate in workspaces.',
    requiredTier: 'FREE',
    isEnforced: false,
  },
  {
    featureKey: 'DIRECT_MESSAGING',
    name: 'Real-Time Messaging & Project Rooms',
    module: 'messaging',
    description: 'One-to-one business chat and project collaboration group rooms.',
    requiredTier: 'FREE',
    isEnforced: false,
  },
  {
    featureKey: 'SPONSORSHIP_MARKETPLACE',
    name: 'Sponsorship Campaign Discovery',
    module: 'sponsorships',
    description: 'Discover brand sponsorships, creator profiles, and submit applications.',
    requiredTier: 'FREE',
    isEnforced: false,
  },
  {
    featureKey: 'SPONSOR_CAMPAIGN_MANAGEMENT',
    name: 'Sponsor Campaign Creation & Selection',
    module: 'sponsorships',
    description: 'Create campaigns, manage applications, negotiate offers, and configure affiliate programs.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
  {
    featureKey: 'CREATOR_PRO_ANALYTICS',
    name: 'Creator Sponsorship & Earnings Analytics',
    module: 'sponsorships',
    description: 'Full creator earnings, acceptance rate, and referral analytics dashboard.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
  {
    featureKey: 'BRAND_CAMPAIGN_ANALYTICS',
    name: 'Brand Campaign ROI & Reach Analytics',
    module: 'sponsorships',
    description: 'Campaign deliverables, expenditure, and verified creator reach analytics.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
  {
    featureKey: 'AFFILIATE_PRO_TOOLS',
    name: 'Affiliate Referral Links & Commissions',
    module: 'sponsorships',
    description: 'Generate campaign referral links and track commission earnings.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
  {
    featureKey: 'AI_VIDEO_SUBTITLES',
    name: 'AI Multilingual Video Subtitles',
    module: 'videoTranslations',
    description: 'Automated speech transcription and multilingual VTT/SRT subtitle generation.',
    requiredTier: 'FREE',
    isEnforced: false,
  },
  {
    featureKey: 'AI_AUDIO_DUBBING',
    name: 'AI Synthetic Audio Dubbing',
    module: 'videoTranslations',
    description: 'Generate translated synthetic voice audio tracks for uploaded videos.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
  {
    featureKey: 'BUSINESS_LEAD_CRM',
    name: 'Business Lead Management & CRM',
    module: 'leads',
    description: 'Manage customer enquiries, lead pipeline, team assignments, follow-ups, and CRM analytics.',
    requiredTier: 'PREMIUM',
    isEnforced: true,
  },
];

function toEntitlementDTO(doc: SubscriptionEntitlementDocument): FeatureEntitlementRule {
  return {
    id: doc._id.toString(),
    featureKey: doc.featureKey,
    name: doc.name,
    module: doc.module,
    description: doc.description,
    requiredTier: doc.requiredTier,
    isEnforced: doc.isEnforced,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const entitlementService = {
  async ensureDefaultEntitlements(): Promise<void> {
    for (const seed of DEFAULT_ENTITLEMENT_SEEDS) {
      await SubscriptionEntitlementModel.updateOne(
        { featureKey: seed.featureKey },
        { $setOnInsert: seed },
        { upsert: true },
      );
    }
  },

  async listEntitlementRules(): Promise<FeatureEntitlementRule[]> {
    await this.ensureDefaultEntitlements();
    const docs = await SubscriptionEntitlementModel.find().sort({ module: 1, featureKey: 1 });
    return docs.map(toEntitlementDTO);
  },

  async getUserEntitlementSnapshot(userId: string): Promise<UserEntitlementSnapshot> {
    await this.ensureDefaultEntitlements();

    const now = new Date();
    const [user, rules, trialDoc, subDoc, cfgDoc] = await Promise.all([
      UserModel.findById(userId).select('roles status').lean(),
      SubscriptionEntitlementModel.find().lean(),
      SubscriptionTrialModel.findOne({ userId }),
      SubscriptionModel.findOne({ userId }).sort({ createdAt: -1 }),
      SubscriptionPlatformConfigModel.findOne({ singletonKey: 'GLOBAL' }).lean(),
    ]);

    const isSuperAdmin = Boolean(user?.roles?.includes(ACCOUNT_ROLES.SUPER_ADMIN));

    // Evaluate trial state cleanly against UTC clock
    let trialStatus: TrialStatus = trialDoc?.status ?? 'NOT_STARTED';
    if (trialDoc && trialStatus === 'ACTIVE' && trialDoc.expiresAt && trialDoc.expiresAt <= now) {
      trialDoc.status = 'EXPIRED';
      await trialDoc.save();
      trialStatus = 'EXPIRED';
    }

    // Evaluate subscription state & grace period
    const graceDays = cfgDoc?.gracePeriodDays ?? 3;
    let effectiveTier: SubscriptionPlanTier = 'FREE';
    let hasActiveSubscriptionOrTrial = false;
    let inGracePeriod = false;
    let entitlementExpiresAt: Date | undefined;

    if (isSuperAdmin) {
      effectiveTier = 'ADMIN_ONLY';
      hasActiveSubscriptionOrTrial = true;
    } else if (user?.status === 'SUSPENDED' || user?.status === 'BLOCKED') {
      effectiveTier = 'FREE';
      hasActiveSubscriptionOrTrial = false;
    } else {
      // Check active or cancel-pending paid subscription
      if (subDoc) {
        if (subDoc.status === 'ACTIVE' || subDoc.status === 'CANCEL_PENDING') {
          const validUntil = subDoc.entitlementExpiresAt ?? subDoc.currentPeriodEnd;
          if (!validUntil || validUntil > now) {
            effectiveTier = subDoc.planTier;
            hasActiveSubscriptionOrTrial = true;
            entitlementExpiresAt = validUntil;
          }
        } else if (subDoc.status === 'TRIALING') {
          const trialEnd = subDoc.trialExpiresAt ?? subDoc.entitlementExpiresAt;
          if (trialEnd && trialEnd > now) {
            effectiveTier = subDoc.planTier;
            hasActiveSubscriptionOrTrial = true;
            entitlementExpiresAt = trialEnd;
          }
        } else if (
          (subDoc.status === 'PAST_DUE' || subDoc.status === 'PAYMENT_FAILED') &&
          graceDays > 0
        ) {
          const graceEnd =
            subDoc.gracePeriodEndsAt ??
            (subDoc.lastFailedPaymentAt
              ? new Date(subDoc.lastFailedPaymentAt.getTime() + graceDays * 86400_000)
              : undefined);
          if (graceEnd && graceEnd > now) {
            effectiveTier = subDoc.planTier;
            hasActiveSubscriptionOrTrial = true;
            inGracePeriod = true;
            entitlementExpiresAt = graceEnd;
          }
        }
      }

      // Check standalone active trial if no active paid subscription overtook it
      if (!hasActiveSubscriptionOrTrial && trialStatus === 'ACTIVE' && trialDoc?.expiresAt && trialDoc.expiresAt > now) {
        effectiveTier = 'PREMIUM';
        hasActiveSubscriptionOrTrial = true;
        entitlementExpiresAt = trialDoc.expiresAt;
      }
    }

    const features: UserEntitlementSnapshot['features'] = {};
    for (const rule of rules) {
      let allowed = true;
      let reason: string | undefined;
      if (rule.isEnforced && TIER_RANK[effectiveTier] < TIER_RANK[rule.requiredTier]) {
        allowed = false;
        reason =
          rule.requiredTier === 'ADMIN_ONLY'
            ? 'Restricted to Super Admin'
            : `Requires active ${rule.requiredTier} subscription or free trial`;
      }
      features[rule.featureKey] = {
        allowed,
        requiredTier: rule.requiredTier,
        isEnforced: rule.isEnforced,
        reason,
      };
    }

    return {
      userId,
      effectiveTier,
      hasActiveSubscriptionOrTrial,
      trialStatus,
      subscriptionStatus: subDoc?.status,
      inGracePeriod,
      entitlementExpiresAt: entitlementExpiresAt?.toISOString(),
      features,
    };
  },

  async assertFeatureAccess(userId: string, featureKey: string): Promise<void> {
    const snapshot = await this.getUserEntitlementSnapshot(userId);
    const entry = snapshot.features[featureKey.toUpperCase()];
    if (!entry) return;
    if (!entry.allowed) {
      if (entry.requiredTier === 'ADMIN_ONLY') {
        throw new ForbiddenError('Administrative permission required', 'ADMIN_ONLY_FEATURE');
      }
      throw new AppError({
        message: entry.reason || 'Active FIC VYONEX Premium subscription or trial required',
        statusCode: 402,
        code: 'SUBSCRIPTION_ENTITLEMENT_REQUIRED',
      });
    }
  },
};
