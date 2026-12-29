import { UserProfile } from '@vyonex/shared-types';
import { UserDocument } from './user.model';

export type UserProfileDTO = UserProfile;

export function toUserProfileDTO(doc: UserDocument): UserProfileDTO {
  return {
    id: doc._id.toString(),
    fullName: doc.fullName,
    email: doc.email,
    phoneNumber: doc.phoneNumber,
    avatarUrl: doc.avatarUrl,
    businessName: doc.businessName,
    industry: doc.industry,
    bio: doc.bio,
    website: doc.website,
    location: {
      country: doc.location?.country ?? 'India',
      state: doc.location?.state,
      district: doc.location?.district,
      city: doc.location?.city,
      pinCode: doc.location?.pinCode,
    },
    indiaEligibilityStatus: doc.indiaEligibilityStatus ?? 'REVIEW_REQUIRED',
    preferredLanguage: doc.preferredLanguage,
    interests: doc.interests ?? [],
    skills: doc.skills ?? [],
    roles: doc.roles,
    activeRole: doc.activeRole,
    status: doc.status,
    isVerified: doc.isVerified,
    identityVerificationStatus: doc.identityVerificationStatus ?? (doc.isVerified ? 'VERIFIED' : 'UNVERIFIED'),
    isEmailVerified: doc.isEmailVerified,
    isPhoneVerified: doc.isPhoneVerified,
    onboardingCompleted: doc.onboardingCompleted,
    projectPublishingSuspended: Boolean(doc.projectPublishingSuspended),
    campaignPublishingSuspended: Boolean(doc.campaignPublishingSuspended),
    messagingSuspended: Boolean(doc.messagingSuspended),
    privacyConsentVersion: doc.privacyConsentVersion,
    privacyConsentAcceptedAt: doc.privacyConsentAcceptedAt?.toISOString(),
    deletionRequestedAt: doc.deletionRequestedAt?.toISOString(),
    deletionScheduledAt: doc.deletionScheduledAt?.toISOString(),
    adminMfaEnabled: Boolean(doc.adminMfaEnabled),
    authProviders: doc.authProviders,
    lastLoginAt: doc.lastLoginAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
