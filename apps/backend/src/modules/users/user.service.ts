import { UpdateProfileInput } from '@vyonex/validation';
import { NotFoundError } from '../../common/errors/AppError';
import { assertSafeExternalUrl } from '../../common/utils/ssrfGuard';
import { UserModel } from './user.model';
import { UserProfileDTO, toUserProfileDTO } from './user.types';
import { roleVerificationService } from '../roleVerifications/roleVerification.service';

export const userService = {
  async getProfileById(userId: string): Promise<UserProfileDTO> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User profile not found', 'USER_NOT_FOUND');
    }
    const roleVerificationsMap = await roleVerificationService.getPublicSummariesForUsers([user._id.toString()]);
    return {
      ...toUserProfileDTO(user),
      roleVerifications: roleVerificationsMap.get(user._id.toString()) ?? [],
    };
  },

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserProfileDTO> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User profile not found', 'USER_NOT_FOUND');
    }

    if (input.fullName !== undefined) user.fullName = input.fullName;
    if (input.phoneNumber !== undefined) user.phoneNumber = input.phoneNumber;
    if (input.businessName !== undefined) user.businessName = input.businessName;
    if (input.industry !== undefined) user.industry = input.industry;
    if (input.bio !== undefined) user.bio = input.bio;
    if (input.website !== undefined) {
      if (input.website) assertSafeExternalUrl(input.website);
      user.website = input.website;
    }
    if (input.preferredLanguage !== undefined) user.preferredLanguage = input.preferredLanguage;
    if (input.interests !== undefined) user.interests = input.interests;
    if (input.skills !== undefined) user.skills = input.skills;
    if (input.onboardingCompleted !== undefined) {
      user.onboardingCompleted = input.onboardingCompleted;
    }

    if (input.location !== undefined) {
      user.location = {
        country: input.location.country ?? user.location?.country,
        state: input.location.state ?? user.location?.state,
        district: input.location.district ?? user.location?.district,
        city: input.location.city ?? user.location?.city,
        pinCode: input.location.pinCode ?? user.location?.pinCode,
      };
    }

    await user.save();
    const roleVerificationsMap = await roleVerificationService.getPublicSummariesForUsers([user._id.toString()]);
    return {
      ...toUserProfileDTO(user),
      roleVerifications: roleVerificationsMap.get(user._id.toString()) ?? [],
    };
  },
};
