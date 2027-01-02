import {
  AccountRole,
  BusinessProfileType,
  DiscoverResponse,
  ProfessionalProfile,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '@vyonex/shared-types';
import { FollowModel } from '../interactions/follow.model';
import { blockService } from '../interactions/block.service';
import { buildConnectionPairKey, ConnectionModel } from '../network/connection.model';
import { platformService } from '../platform/platform.service';
import { ProfileDocument, ProfileModel } from '../profiles/profile.model';
import { mergeProfileDTO } from '../profiles/profile.service';
import { UserDocument, UserModel } from '../users/user.model';
import { HashtagModel } from '../videos/hashtag.model';
import { VideoModel } from '../videos/video.model';
import { hydrateVideoItems } from '../videos/video.service';
import { videoRecommendationService } from '../videos/videoRecommendation.service';

export const discoverService = {
  async discover(
    query: {
      q?: string;
      type?: 'all' | 'videos' | 'users' | 'companies' | 'hashtags' | 'businesses';
      category?: VideoCategory;
      businessCategory?: string;
      businessProfileType?: BusinessProfileType;
      productOrService?: string;
      industry?: string;
      location?: string;
      state?: string;
      district?: string;
      city?: string;
      pinCode?: string;
      indiaOnly?: boolean;
      language?: string;
      role?: AccountRole;
      limit: number;
    },
    viewerUserId?: string,
  ): Promise<DiscoverResponse> {
    const escapedQ = query.q ? query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : null;
    const regexQ = escapedQ ? new RegExp(escapedQ, 'i') : null;

    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const blockedObjectIds = blockedIds;

    // 1. Video search (STRICTLY PUBLISHED only!)
    const publishedPublicFilter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (blockedObjectIds.length > 0) {
      publishedPublicFilter.creatorId = { $nin: blockedObjectIds };
    }

    const videoFilter: Record<string, unknown> = { ...publishedPublicFilter };
    if (query.category) videoFilter.category = query.category;
    if (query.language) videoFilter.originalLanguage = query.language;
    if (regexQ) {
      const normalizedTag = query.q!.trim().replace(/^#+/, '').toLowerCase();
      videoFilter.$or = [
        { title: regexQ },
        { description: regexQ },
        { category: regexQ },
        { hashtags: normalizedTag },
      ];
    }

    // 2. Creator / Business / Company search
    const userFilter: Record<string, unknown> = {
      status: 'ACTIVE',
      roles: { $ne: 'SUPER_ADMIN' },
      ...(blockedObjectIds.length > 0 ? { _id: { $nin: blockedObjectIds } } : {}),
    };
    if (query.role) {
      userFilter.roles = query.role;
    } else if (query.type === 'companies') {
      userFilter.roles = 'COMPANY_OWNER';
    } else if (query.type === 'businesses') {
      userFilter.roles = { $in: ['COMPANY_OWNER', 'PROJECT_OWNER', 'FREELANCER', 'SPONSOR'] };
    }
    if (query.indiaOnly) {
      userFilter['location.country'] = /^india$/i;
    }
    if (query.industry) {
      userFilter.industry = new RegExp(query.industry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    if (query.language) {
      userFilter.preferredLanguage = query.language;
    }

    const andClauses: Record<string, unknown>[] = [];
    if (query.state) {
      andClauses.push({
        'location.state': new RegExp(query.state.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
      });
    }
    if (query.district) {
      andClauses.push({
        'location.district': new RegExp(query.district.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
      });
    }
    if (query.city) {
      andClauses.push({
        'location.city': new RegExp(query.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
      });
    }
    if (query.pinCode) {
      andClauses.push({
        'location.pinCode': query.pinCode.trim(),
      });
    }
    if (query.location) {
      const locRegex = new RegExp(query.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      andClauses.push({
        $or: [
          { 'location.city': locRegex },
          { 'location.district': locRegex },
          { 'location.state': locRegex },
          { 'location.country': locRegex },
          { 'location.pinCode': locRegex },
        ],
      });
    }

    // Optional profile-level business filters (category, profile type, products & services)
    if (query.businessCategory || query.businessProfileType || query.productOrService) {
      const profFilter: Record<string, unknown> = {};
      if (query.businessCategory) {
        profFilter.businessCategorySlug = query.businessCategory.trim().toLowerCase();
      }
      if (query.businessProfileType) {
        profFilter.businessProfileType = query.businessProfileType;
      }
      if (query.productOrService) {
        const psRx = new RegExp(
          query.productOrService.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          'i',
        );
        profFilter.productsAndServices = psRx;
      }
      const matchingProfUserIds = await ProfileModel.find(profFilter).distinct('userId');
      andClauses.push({ _id: { $in: matchingProfUserIds } });
    }

    if (regexQ) {
      const matchingProdUserIds = await ProfileModel.find({
        $or: [{ productsAndServices: regexQ }, { businessSubcategory: regexQ }],
      }).distinct('userId');
      andClauses.push({
        $or: [
          { fullName: regexQ },
          { businessName: regexQ },
          { industry: regexQ },
          { skills: regexQ },
          { _id: { $in: matchingProdUserIds } },
        ],
      });
    }

    if (andClauses.length > 0) {
      userFilter.$and = andClauses;
    }

    // Recommendation context from viewer's interests + followed creators
    let viewerInterests: string[] = [];
    let followedIds: unknown[] = [];
    if (viewerUserId) {
      const [viewer, follows] = await Promise.all([
        UserModel.findById(viewerUserId).select('interests industry').lean(),
        FollowModel.find({ followerId: viewerUserId }).select('followingId').lean(),
      ]);
      viewerInterests = [
        ...(viewer?.interests ?? []),
        ...(viewer?.industry ? [viewer.industry] : []),
      ];
      followedIds = follows.map((f) => f.followingId);
    }

    const recommendedOr: Record<string, unknown>[] = [];
    if (followedIds.length > 0) recommendedOr.push({ creatorId: { $in: followedIds } });
    if (viewerInterests.length > 0) {
      const interestRegex = new RegExp(
        viewerInterests.map((i) => i.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
        'i',
      );
      recommendedOr.push({ category: interestRegex }, { title: interestRegex }, { hashtags: interestRegex });
    }

    const [
      matchedVideoDocs,
      trendingVideoDocs,
      recentVideoDocs,
      recommendedVideoDocs,
      matchedUsers,
      popularProfiles,
      newCompanyUsers,
      trendingHashtagDocs,
    ] = await Promise.all([
      VideoModel.find(videoFilter)
        .sort({ viewsCount: -1, publishedAt: -1 })
        .limit(query.limit),
      VideoModel.find(publishedPublicFilter)
        .sort({ viewsCount: -1, likesCount: -1, publishedAt: -1 })
        .limit(8),
      VideoModel.find(publishedPublicFilter).sort({ publishedAt: -1 }).limit(8),
      // Keep explicit Discover search (`?q=...`) unrestricted; apply cooldown only to recommendation strip when browsing without search query
      !regexQ
        ? videoRecommendationService.getDiscoverRecommended({
            baseFilter: publishedPublicFilter,
            preferredOrClauses: recommendedOr,
            viewerUserId,
            limit: 8,
          })
        : VideoModel.find({
            ...publishedPublicFilter,
            ...(recommendedOr.length > 0 ? { $or: recommendedOr } : {}),
          })
            .sort({ likesCount: -1, publishedAt: -1 })
            .limit(8),
      UserModel.find(userFilter).sort({ isVerified: -1, createdAt: -1 }).limit(query.limit),
      ProfileModel.find(
        blockedObjectIds.length > 0 ? { userId: { $nin: blockedObjectIds } } : {},
      )
        .sort({ followersCount: -1, publishedVideosCount: -1 })
        .limit(8),
      UserModel.find({
        status: 'ACTIVE',
        roles: 'COMPANY_OWNER',
        ...(blockedObjectIds.length > 0 ? { _id: { $nin: blockedObjectIds } } : {}),
      })
        .sort({ createdAt: -1 })
        .limit(6),
      HashtagModel.find().sort({ usageCount: -1, lastUsedAt: -1 }).limit(12).lean(),
    ]);

    const [videos, trendingVideos, recentVideos, recommendedVideos] = await Promise.all([
      hydrateVideoItems(matchedVideoDocs, viewerUserId),
      hydrateVideoItems(trendingVideoDocs, viewerUserId),
      hydrateVideoItems(recentVideoDocs, viewerUserId),
      hydrateVideoItems(recommendedVideoDocs, viewerUserId),
    ]);

    const matchedProfiles = await hydrateProfilesForUsers(matchedUsers, viewerUserId);
    const popularCreators = await hydrateProfilesFromProfileDocs(popularProfiles, viewerUserId);
    const newBusinesses = await hydrateProfilesForUsers(newCompanyUsers, viewerUserId);
    const businessCategories = await platformService.listBusinessCategories({});

    return {
      videos,
      trendingVideos,
      popularCreators: regexQ ? matchedProfiles : popularCreators,
      newBusinesses,
      matchedBusinesses: matchedProfiles,
      recommendedVideos,
      recentVideos,
      trendingHashtags: trendingHashtagDocs.map((h) => ({
        tag: h.tag,
        usageCount: h.usageCount,
      })),
      categories: VIDEO_CATEGORIES,
      businessCategories,
    };
  },
};

async function hydrateProfilesForUsers(
  users: UserDocument[],
  viewerUserId?: string,
): Promise<ProfessionalProfile[]> {
  if (users.length === 0) return [];
  const userIds = users.map((u) => u._id);
  const strIds = users.map((u) => u._id.toString());
  const [profiles, viewerFollows, viewerConns] = await Promise.all([
    ProfileModel.find({ userId: { $in: userIds } }),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: userIds } }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? ConnectionModel.find({
          pairKey: { $in: strIds.map((id) => buildConnectionPairKey(viewerUserId, id)) },
        }).lean()
      : Promise.resolve([]),
  ]);
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const followingSet = new Set(viewerFollows.map((f) => f.followingId.toString()));
  const connPairSet = new Set(viewerConns.map((c) => c.pairKey));

  const results: ProfessionalProfile[] = [];
  for (const user of users) {
    const uid = user._id.toString();
    const isOwner = viewerUserId === uid;
    const profile = profileMap.get(uid);
    if (!profile) continue;
    if (!isOwner && profile.privacy?.profileVisibility === 'PRIVATE') {
      continue;
    }
    const isConnected = Boolean(
      viewerUserId && connPairSet.has(buildConnectionPairKey(viewerUserId, uid)),
    );
    results.push(
      mergeProfileDTO(user, profile, {
        isOwner,
        isFollowing: followingSet.has(uid),
        ...(viewerUserId && !isOwner
          ? { connectionStatus: isConnected ? 'CONNECTED' : 'NONE' }
          : {}),
      }),
    );
  }
  return results;
}

async function hydrateProfilesFromProfileDocs(
  profiles: ProfileDocument[],
  viewerUserId?: string,
): Promise<ProfessionalProfile[]> {
  if (profiles.length === 0) return [];
  const userIds = profiles.map((p) => p.userId);
  const strIds = userIds.map((id) => id.toString());
  const [users, viewerFollows, viewerConns] = await Promise.all([
    UserModel.find({ _id: { $in: userIds }, status: 'ACTIVE', roles: { $ne: 'SUPER_ADMIN' } }),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: userIds } }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? ConnectionModel.find({
          pairKey: { $in: strIds.map((id) => buildConnectionPairKey(viewerUserId, id)) },
        }).lean()
      : Promise.resolve([]),
  ]);
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const followingSet = new Set(viewerFollows.map((f) => f.followingId.toString()));
  const connPairSet = new Set(viewerConns.map((c) => c.pairKey));

  const results: ProfessionalProfile[] = [];
  for (const profile of profiles) {
    const uid = profile.userId.toString();
    const isOwner = viewerUserId === uid;
    if (!isOwner && profile.privacy?.profileVisibility === 'PRIVATE') {
      continue;
    }
    const user = userMap.get(uid);
    if (!user) continue;
    const isConnected = Boolean(
      viewerUserId && connPairSet.has(buildConnectionPairKey(viewerUserId, uid)),
    );
    results.push(
      mergeProfileDTO(user, profile, {
        isOwner,
        isFollowing: followingSet.has(uid),
        ...(viewerUserId && !isOwner
          ? { connectionStatus: isConnected ? 'CONNECTED' : 'NONE' }
          : {}),
      }),
    );
  }
  return results;
}
