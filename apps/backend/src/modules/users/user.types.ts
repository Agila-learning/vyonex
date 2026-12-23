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
      country: doc.location?.country,
      state: doc.location?.state,
      city: doc.location?.city,
    },
    preferredLanguage: doc.preferredLanguage,
    interests: doc.interests ?? [],
    skills: doc.skills ?? [],
    roles: doc.roles,
    activeRole: doc.activeRole,
    status: doc.status,
    isVerified: doc.isVerified,
    isEmailVerified: doc.isEmailVerified,
    isPhoneVerified: doc.isPhoneVerified,
    onboardingCompleted: doc.onboardingCompleted,
    projectPublishingSuspended: Boolean(doc.projectPublishingSuspended),
    campaignPublishingSuspended: Boolean(doc.campaignPublishingSuspended),
    messagingSuspended: Boolean(doc.messagingSuspended),
    authProviders: doc.authProviders,
    lastLoginAt: doc.lastLoginAt?.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
