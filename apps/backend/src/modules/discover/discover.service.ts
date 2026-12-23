import {
  AccountRole,
  DiscoverResponse,
  ProfessionalProfile,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '@vyonex/shared-types';
import { FollowModel } from '../interactions/follow.model';
import { ProfileDocument, ProfileModel } from '../profiles/profile.model';
import { mergeProfileDTO } from '../profiles/profile.service';
import { UserDocument, UserModel } from '../users/user.model';
import { HashtagModel } from '../videos/hashtag.model';
import { VideoModel } from '../videos/video.model';
import { hydrateVideoItems } from '../videos/video.service';

export const discoverService = {
  async discover(
    query: {
      q?: string;
      type?: 'all' | 'videos' | 'users' | 'companies' | 'hashtags';
      category?: VideoCategory;
      industry?: string;
      location?: string;
      language?: string;
      role?: AccountRole;
      limit: number;
    },
    viewerUserId?: string,
  ): Promise<DiscoverResponse> {
    const escapedQ = query.q ? query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : null;
    const regexQ = escapedQ ? new RegExp(escapedQ, 'i') : null;

    // 1. Video search (STRICTLY PUBLISHED only!)
    const videoFilter: Record<string, unknown> = { status: 'PUBLISHED' };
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

    // 2. Creator / Company search
    const userFilter: Record<string, unknown> = {
      status: 'ACTIVE',
      roles: { $ne: 'SUPER_ADMIN' },
    };
    if (query.role) {
      userFilter.roles = query.role;
    } else if (query.type === 'companies') {
      userFilter.roles = 'COMPANY_OWNER';
    }
    if (query.industry) {
      userFilter.industry = new RegExp(query.industry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    if (query.language) {
      userFilter.preferredLanguage = query.language;
    }
    if (query.location) {
      const locRegex = new RegExp(query.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      userFilter.$or = [
        { 'location.city': locRegex },
        { 'location.state': locRegex },
        { 'location.country': locRegex },
      ];
    }
    if (regexQ) {
      const nameOr = [
        { fullName: regexQ },
        { businessName: regexQ },
        { industry: regexQ },
        { skills: regexQ },
      ];
      if (userFilter.$or) {
        userFilter.$and = [{ $or: userFilter.$or }, { $or: nameOr }];
        delete userFilter.$or;
      } else {
        userFilter.$or = nameOr;
      }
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

    const recommendedFilter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (followedIds.length > 0 || viewerInterests.length > 0) {
      const recOr: Record<string, unknown>[] = [];
      if (followedIds.length > 0) recOr.push({ creatorId: { $in: followedIds } });
      if (viewerInterests.length > 0) {
        const interestRegex = new RegExp(
          viewerInterests.map((i) => i.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
          'i',
        );
        recOr.push({ category: interestRegex }, { title: interestRegex }, { hashtags: interestRegex });
      }
      if (recOr.length > 0) recommendedFilter.$or = recOr;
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
      VideoModel.find({ status: 'PUBLISHED' })
        .sort({ viewsCount: -1, likesCount: -1, publishedAt: -1 })
        .limit(8),
      VideoModel.find({ status: 'PUBLISHED' }).sort({ publishedAt: -1 }).limit(8),
      VideoModel.find(recommendedFilter)
        .sort({ likesCount: -1, publishedAt: -1 })
        .limit(8),
      UserModel.find(userFilter).sort({ isVerified: -1, createdAt: -1 }).limit(query.limit),
      ProfileModel.find().sort({ followersCount: -1, publishedVideosCount: -1 }).limit(8),
      UserModel.find({
        status: 'ACTIVE',
        roles: 'COMPANY_OWNER',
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

    return {
      videos,
      trendingVideos,
      popularCreators: regexQ ? matchedProfiles : popularCreators,
      newBusinesses,
      recommendedVideos,
      recentVideos,
      trendingHashtags: trendingHashtagDocs.map((h) => ({
        tag: h.tag,
        usageCount: h.usageCount,
      })),
      categories: VIDEO_CATEGORIES,
    };
  },
};

async function hydrateProfilesForUsers(
  users: UserDocument[],
  viewerUserId?: string,
): Promise<ProfessionalProfile[]> {
  if (users.length === 0) return [];
  const userIds = users.map((u) => u._id);
  const [profiles, viewerFollows] = await Promise.all([
    ProfileModel.find({ userId: { $in: userIds } }),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: userIds } }).lean()
      : Promise.resolve([]),
  ]);
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const followingSet = new Set(viewerFollows.map((f) => f.followingId.toString()));

  const results: ProfessionalProfile[] = [];
  for (const user of users) {
    const profile = profileMap.get(user._id.toString());
    if (!profile) continue;
    results.push(
      mergeProfileDTO(user, profile, {
        isOwner: viewerUserId === user._id.toString(),
        isFollowing: followingSet.has(user._id.toString()),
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
  const [users, viewerFollows] = await Promise.all([
    UserModel.find({ _id: { $in: userIds }, status: 'ACTIVE', roles: { $ne: 'SUPER_ADMIN' } }),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: userIds } }).lean()
      : Promise.resolve([]),
  ]);
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const followingSet = new Set(viewerFollows.map((f) => f.followingId.toString()));

  const results: ProfessionalProfile[] = [];
  for (const profile of profiles) {
    const user = userMap.get(profile.userId.toString());
    if (!user) continue;
    results.push(
      mergeProfileDTO(user, profile, {
        isOwner: viewerUserId === user._id.toString(),
        isFollowing: followingSet.has(user._id.toString()),
      }),
    );
  }
  return results;
}
