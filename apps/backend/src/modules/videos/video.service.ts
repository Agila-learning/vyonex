import mongoose from 'mongoose';
import {
  CreatorSnippet,
  CursorPaginatedResponse,
  ModerationHistoryEntry,
  PaginatedResponse,
  VideoCategory,
  VideoFeedTab,
  VideoItem,
  VideoStatus,
} from '@vyonex/shared-types';
import { normalizeHashtags } from '@vyonex/shared-utils';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import {
  getStorageAdapter,
  getStorageAdapterForProvider,
} from '../../common/storage/storage.factory';
import { appendLocalMediaTokenIfNeeded } from '../../common/storage/mediaAccessToken';
import { verifySafeMediaMagicBytes } from '../../common/utils/fileValidation';
import { VideoAnalyticsModel } from '../analytics/videoAnalytics.model';
import { FollowModel } from '../interactions/follow.model';
import { blockService } from '../interactions/block.service';
import { LikeModel } from '../interactions/like.model';
import { SavedVideoModel } from '../interactions/savedVideo.model';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { profileService } from '../profiles/profile.service';
import { RewardWalletModel } from '../rewards/models/rewardWalletLedger.model';
import { rewardPointsService } from '../rewards/services/rewardPoints.service';
import { rewardReferralService } from '../rewards/services/rewardReferral.service';
import { rewardScratchCardService } from '../rewards/services/rewardScratchCard.service';
import { UserModel } from '../users/user.model';
import { HashtagModel } from './hashtag.model';
import { ModerationHistoryDocument, ModerationHistoryModel } from './moderationHistory.model';
import { VideoDocument, VideoModel } from './video.model';
import { videoRecommendationService } from './videoRecommendation.service';
import { videoTranslationService } from '../videoTranslations/videoTranslation.service';

const TAB_CATEGORY_MAP: Partial<Record<VideoFeedTab, readonly VideoCategory[]>> = {
  business_ideas: [
    'Startup Ideas',
    'Business Opportunities',
    'Entrepreneurship',
    'Business Case Studies',
    'Franchise Opportunities',
  ],
  technology: ['Technology', 'IT Projects', 'Product Innovation'],
  projects: ['IT Projects', 'Freelancing', 'Manufacturing', 'Agriculture'],
  learning: ['Education', 'Career Development', 'Digital Marketing', 'Finance'],
};

async function syncHashtags(tags: string[]): Promise<void> {
  if (tags.length === 0) return;
  await Promise.all(
    tags.map((tag) =>
      HashtagModel.updateOne(
        { tag },
        { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } },
        { upsert: true },
      ),
    ),
  );
}

export async function hydrateVideoItems(
  docs: VideoDocument[],
  viewerUserId?: string,
  isAdminScope = false,
): Promise<VideoItem[]> {
  if (docs.length === 0) return [];

  const creatorIds = Array.from(new Set(docs.map((d) => d.creatorId.toString())));
  const videoIds = docs.map((d) => d._id);

  const [users, profiles, wallets, likedDocs, savedDocs, followDocs] = await Promise.all([
    UserModel.find({ _id: { $in: creatorIds } }).lean(),
    ProfileModel.find({ userId: { $in: creatorIds } }).lean(),
    RewardWalletModel.find({ userId: { $in: creatorIds } })
      .select('userId currentLevel achievementsVisibleOnProfile')
      .lean(),
    viewerUserId
      ? LikeModel.find({
          userId: viewerUserId,
          targetType: 'VIDEO',
          targetId: { $in: videoIds },
        }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? SavedVideoModel.find({ userId: viewerUserId, videoId: { $in: videoIds } }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: creatorIds } }).lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const walletMap = new Map(wallets.map((w) => [w.userId.toString(), w]));
  const likedSet = new Set(likedDocs.map((l) => l.targetId.toString()));
  const savedSet = new Set(savedDocs.map((s) => s.videoId.toString()));
  const followingSet = new Set(followDocs.map((f) => f.followingId.toString()));

  return docs.map((doc) => {
    const cid = doc.creatorId.toString();
    const user = userMap.get(cid);
    const profile = profileMap.get(cid);
    const wallet = walletMap.get(cid);
    const creator: CreatorSnippet = {
      id: cid,
      userId: cid,
      fullName: user?.fullName ?? 'VYONEX Member',
      username: profile?.username ?? cid.slice(-8),
      avatarUrl: user?.avatarUrl,
      businessName: user?.businessName,
      activeRole: user?.activeRole ?? 'FREELANCER',
      isVerified: Boolean(user?.isVerified),
      rewardLevel: wallet?.currentLevel ?? 'BRONZE',
      rewardBadgeVisible: wallet?.achievementsVisibleOnProfile ?? true,
    };

    const vid = doc._id.toString();
    const shouldSignUnpublished =
      doc.status !== 'PUBLISHED' && (isAdminScope || (viewerUserId && viewerUserId === cid));
    const tokenViewer = shouldSignUnpublished
      ? { userId: viewerUserId, scope: isAdminScope ? ('ADMIN' as const) : ('USER' as const) }
      : undefined;

    return {
      id: vid,
      creatorId: cid,
      creator,
      title: doc.title,
      description: doc.description,
      category: doc.category,
      hashtags: doc.hashtags ?? [],
      originalLanguage: doc.originalLanguage,
      status: doc.status,
      videoUrl: tokenViewer
        ? appendLocalMediaTokenIfNeeded(doc.videoUrl, doc.storageKey, tokenViewer)
        : doc.videoUrl,
      thumbnailUrl: tokenViewer
        ? appendLocalMediaTokenIfNeeded(doc.thumbnailUrl, doc.thumbnailStorageKey, tokenViewer)
        : doc.thumbnailUrl,
      durationSeconds: doc.durationSeconds,
      trimStartSeconds: doc.trimStartSeconds,
      trimEndSeconds: doc.trimEndSeconds,
      processingStatus: doc.processingStatus ?? 'NONE',
      processingError: doc.processingError,
      processingAttempts: doc.processingAttempts ?? 0,
      fileSizeBytes: doc.fileSizeBytes,
      mimeType: doc.mimeType,
      storageKey: doc.storageKey,
      storageProvider: doc.storageProvider,
      likesCount: doc.likesCount,
      commentsCount: doc.commentsCount,
      sharesCount: doc.sharesCount,
      savesCount: doc.savesCount,
      viewsCount: doc.viewsCount,
      impressionsCount: doc.impressionsCount,
      isLiked: likedSet.has(vid),
      isSaved: savedSet.has(vid),
      isFollowingCreator: followingSet.has(cid),
      rejectionReason: doc.rejectionReason,
      moderationNotes: doc.moderationNotes,
      appealMessage: doc.appealMessage,
      enquiriesEnabled: doc.enquiriesEnabled !== false,
      translationEnabled: doc.translationEnabled,
      detectedLanguageCode: doc.detectedLanguageCode,
      availableSubtitleLanguages: doc.availableSubtitleLanguages ?? [],
      availableAudioLanguages: doc.availableAudioLanguages ?? [],
      publishedAt: doc.publishedAt?.toISOString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

function toModerationHistoryDTO(doc: ModerationHistoryDocument): ModerationHistoryEntry {
  return {
    id: doc._id.toString(),
    videoId: doc.videoId.toString(),
    actorId: doc.actorId.toString(),
    actorEmail: doc.actorEmail,
    fromStatus: doc.fromStatus,
    toStatus: doc.toStatus,
    action: doc.action,
    reason: doc.reason,
    notes: doc.notes,
    createdAt: doc.createdAt.toISOString(),
  };
}

export const videoService = {
  async createDraft(
    creatorId: string,
    input: {
      title: string;
      description: string;
      category: VideoCategory;
      hashtags?: string[];
      originalLanguage?: string;
      durationSeconds?: number;
      trimStartSeconds?: number;
      trimEndSeconds?: number;
      enquiriesEnabled?: boolean;
    },
  ): Promise<VideoItem> {
    const user = await UserModel.findById(creatorId);
    if (!user) throw new NotFoundError('Creator account not found', 'USER_NOT_FOUND');
    await profileService.ensureProfileForUser(user);

    const hashtags = normalizeHashtags(input.hashtags ?? []);
    const video = await VideoModel.create({
      creatorId: user._id,
      title: input.title,
      description: input.description,
      category: input.category,
      hashtags,
      originalLanguage: input.originalLanguage ?? 'English',
      durationSeconds: input.durationSeconds ?? 0,
      ...(input.trimStartSeconds !== undefined ? { trimStartSeconds: input.trimStartSeconds } : {}),
      ...(input.trimEndSeconds !== undefined ? { trimEndSeconds: input.trimEndSeconds } : {}),
      enquiriesEnabled: input.enquiriesEnabled ?? true,
      status: 'DRAFT',
    });

    await syncHashtags(hashtags);
    const [hydrated] = await hydrateVideoItems([video], creatorId);
    return hydrated;
  },

  async uploadMediaAndSubmit(params: {
    videoId: string;
    creatorId: string;
    creatorEmail: string;
    videoFile?: Express.Multer.File;
    thumbnailFile?: Express.Multer.File;
    submitForReview?: boolean;
  }): Promise<VideoItem> {
    const video = await VideoModel.findById(params.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    if (video.creatorId.toString() !== params.creatorId) {
      throw new ForbiddenError('You can only upload media to your own video', 'FORBIDDEN');
    }

    if (!['DRAFT', 'FAILED', 'REJECTED', 'UPLOADING'].includes(video.status)) {
      throw new BadRequestError(
        `Cannot upload media while video is in ${video.status} status`,
        'INVALID_VIDEO_STATE',
      );
    }

    if (!params.videoFile && !params.thumbnailFile) {
      throw new BadRequestError('A video file or thumbnail image is required', 'NO_FILE_UPLOADED');
    }

    const storage = getStorageAdapter();
    const prevStatus = video.status;
    video.status = 'UPLOADING';
    await video.save();

    try {
      if (params.videoFile) {
        verifySafeMediaMagicBytes(params.videoFile.buffer, 'video');
        const storedVideo = await storage.saveFile({
          folder: 'videos',
          originalName: params.videoFile.originalname,
          mimeType: params.videoFile.mimetype,
          buffer: params.videoFile.buffer,
        });
        video.videoUrl = storedVideo.url;
        video.storageKey = storedVideo.key;
        video.storageProvider = storedVideo.provider;
        video.fileSizeBytes = storedVideo.sizeBytes;
        video.mimeType = storedVideo.mimeType;
      }

      if (params.thumbnailFile) {
        verifySafeMediaMagicBytes(params.thumbnailFile.buffer, 'image');
        const storedThumb = await storage.saveFile({
          folder: 'thumbnails',
          originalName: params.thumbnailFile.originalname,
          mimeType: params.thumbnailFile.mimetype,
          buffer: params.thumbnailFile.buffer,
        });
        video.thumbnailUrl = storedThumb.url;
        video.thumbnailStorageKey = storedThumb.key;
      }

      // Transition through PROCESSING -> PENDING_REVIEW if video media exists and submit requested
      if (video.videoUrl && params.submitForReview !== false) {
        video.status = 'PROCESSING';
        await video.save();

        video.status = 'PENDING_REVIEW';
        video.rejectionReason = undefined;
        await video.save();

        await ModerationHistoryModel.create({
          videoId: video._id,
          actorId: params.creatorId,
          actorEmail: params.creatorEmail,
          fromStatus: prevStatus,
          toStatus: 'PENDING_REVIEW',
          action: 'SUBMIT',
          notes: 'Media uploaded and entered Super Admin moderation queue',
        });

        await notificationService
          .notifySuperAdmins({
            actorId: params.creatorId,
            actorName: params.creatorEmail,
            type: 'ADMIN_MODERATION',
            title: 'New Video Pending Review',
            message: `"${video.title}" was uploaded and needs moderation verification.`,
            entityType: 'VIDEO',
            entityId: video._id.toString(),
            idempotencyKey: `admin-video-review:${video._id.toString()}:${video.updatedAt.getTime()}`,
          })
          .catch(() => {});
      } else {
        video.status = 'DRAFT';
        await video.save();
      }

      const [hydrated] = await hydrateVideoItems([video], params.creatorId);
      return hydrated;
    } catch (error) {
      video.status = 'FAILED';
      await video.save();
      throw error;
    }
  },

  async submitForReview(
    videoId: string,
    creatorId: string,
    creatorEmail: string,
  ): Promise<VideoItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    if (video.creatorId.toString() !== creatorId) {
      throw new ForbiddenError('Only the video owner can submit for review', 'FORBIDDEN');
    }

    if (!video.videoUrl) {
      throw new BadRequestError('Upload a video file before submitting for review', 'MISSING_VIDEO_MEDIA');
    }

    if (!['DRAFT', 'PROCESSING', 'REJECTED'].includes(video.status)) {
      throw new BadRequestError(
        `Video in status ${video.status} cannot be submitted for review`,
        'INVALID_VIDEO_STATE',
      );
    }

    const fromStatus = video.status;
    video.status = 'PENDING_REVIEW';
    video.rejectionReason = undefined;
    await video.save();

    await ModerationHistoryModel.create({
      videoId: video._id,
      actorId: creatorId,
      actorEmail: creatorEmail,
      fromStatus,
      toStatus: 'PENDING_REVIEW',
      action: 'SUBMIT',
    });

    await notificationService
      .notifySuperAdmins({
        actorId: creatorId,
        actorName: creatorEmail,
        type: 'ADMIN_MODERATION',
        title: 'Video Submitted for Verification',
        message: `"${video.title}" was submitted for Super Admin approval.`,
        entityType: 'VIDEO',
        entityId: video._id.toString(),
        idempotencyKey: `admin-video-submit:${video._id.toString()}:${video.updatedAt.getTime()}`,
      })
      .catch(() => {});

    const [hydrated] = await hydrateVideoItems([video], creatorId);
    return hydrated;
  },

  async appealRejectedVideo(
    videoId: string,
    creatorId: string,
    creatorEmail: string,
    appealMessage: string,
  ): Promise<VideoItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    if (video.creatorId.toString() !== creatorId) {
      throw new ForbiddenError('Only the video owner can appeal moderation', 'FORBIDDEN');
    }

    if (video.status !== 'REJECTED') {
      throw new BadRequestError('Only rejected videos can be appealed', 'INVALID_VIDEO_STATE');
    }

    video.appealMessage = appealMessage;
    video.status = 'PENDING_REVIEW';
    await video.save();

    await ModerationHistoryModel.create({
      videoId: video._id,
      actorId: creatorId,
      actorEmail: creatorEmail,
      fromStatus: 'REJECTED',
      toStatus: 'PENDING_REVIEW',
      action: 'APPEAL',
      reason: appealMessage,
    });

    await notificationService
      .notifySuperAdmins({
        actorId: creatorId,
        actorName: creatorEmail,
        type: 'ADMIN_MODERATION',
        title: 'Video Appeal Pending Review',
        message: `"${video.title}" was appealed by the creator and needs moderation review.`,
        entityType: 'VIDEO',
        entityId: video._id.toString(),
        idempotencyKey: `admin-video-appeal:${video._id.toString()}:${video.updatedAt.getTime()}`,
      })
      .catch(() => {});

    const [hydrated] = await hydrateVideoItems([video], creatorId);
    return hydrated;
  },

  async getFeed(
    query: {
      tab: VideoFeedTab;
      cursor?: string;
      limit: number;
      category?: VideoCategory;
      language?: string;
    },
    viewerUserId?: string,
  ): Promise<CursorPaginatedResponse<VideoItem>> {
    // STRICT MODERATION RULE: Public feeds NEVER return unapproved/pending/rejected videos.
    const filter: Record<string, unknown> = { status: 'PUBLISHED' };

    if (query.category) {
      filter.category = query.category;
    } else if (TAB_CATEGORY_MAP[query.tab]) {
      filter.category = { $in: TAB_CATEGORY_MAP[query.tab] };
    }

    if (query.language) {
      filter.originalLanguage = query.language;
    }

    const blockedCreatorIds = await blockService.getBlockedUserIdsFor(viewerUserId);

    if (query.tab === 'following') {
      if (!viewerUserId) {
        return { items: [], nextCursor: null, hasMore: false };
      }
      const blockedSet = new Set(blockedCreatorIds);
      const followed = await FollowModel.find({ followerId: viewerUserId }).select('followingId').lean();
      const followedIds = followed
        .map((f) => f.followingId)
        .filter((fid) => !blockedSet.has(fid.toString()));
      if (followedIds.length === 0) {
        return { items: [], nextCursor: null, hasMore: false };
      }
      filter.creatorId = { $in: followedIds };
    } else if (blockedCreatorIds.length > 0) {
      filter.creatorId = { $nin: blockedCreatorIds };
    }

    if (query.tab === 'for_you') {
      const { docs, nextCursor, hasMore } = await videoRecommendationService.getForYouPage({
        baseFilter: filter,
        viewerUserId,
        cursor: query.cursor,
        limit: query.limit,
      });
      const items = await hydrateVideoItems(docs, viewerUserId);
      return { items, nextCursor, hasMore };
    }

    if (query.tab === 'trending') {
      const skip = query.cursor ? Math.max(0, Number(query.cursor) || 0) : 0;
      const docs = await VideoModel.find(filter)
        .sort({ viewsCount: -1, likesCount: -1, publishedAt: -1 })
        .skip(skip)
        .limit(query.limit + 1);
      const hasMore = docs.length > query.limit;
      const sliced = hasMore ? docs.slice(0, query.limit) : docs;
      const items = await hydrateVideoItems(sliced, viewerUserId);
      return {
        items,
        nextCursor: hasMore ? String(skip + query.limit) : null,
        hasMore,
      };
    }

    if (query.cursor) {
      const [dateStr, idStr] = query.cursor.split('|');
      const cursorDate = new Date(dateStr);
      if (!Number.isNaN(cursorDate.getTime()) && mongoose.isValidObjectId(idStr)) {
        const cursorObjId = new mongoose.Types.ObjectId(idStr);
        filter.$or = [
          { publishedAt: { $lt: cursorDate } },
          { publishedAt: cursorDate, _id: { $lt: cursorObjId } },
        ];
      }
    }

    const docs = await VideoModel.find(filter)
      .sort({ publishedAt: -1, _id: -1 })
      .limit(query.limit + 1);

    const hasMore = docs.length > query.limit;
    const sliced = hasMore ? docs.slice(0, query.limit) : docs;
    const items = await hydrateVideoItems(sliced, viewerUserId);
    const last = sliced[sliced.length - 1];
    const nextCursor =
      hasMore && last
        ? `${(last.publishedAt ?? last.createdAt).toISOString()}|${last._id.toString()}`
        : null;

    return { items, nextCursor, hasMore };
  },

  async getTrending(limit = 10, viewerUserId?: string): Promise<VideoItem[]> {
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const filter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (blockedIds.length > 0) {
      filter.creatorId = { $nin: blockedIds };
    }
    const docs = await VideoModel.find(filter)
      .sort({ viewsCount: -1, likesCount: -1, publishedAt: -1 })
      .limit(limit);
    return hydrateVideoItems(docs, viewerUserId);
  },

  async getCreatorVideos(
    creatorId: string,
    page = 1,
    limit = 20,
    onlyPublished = false,
    viewerUserId?: string,
  ): Promise<PaginatedResponse<VideoItem>> {
    const filter: Record<string, unknown> = { creatorId };
    if (onlyPublished) {
      filter.status = 'PUBLISHED';
    } else {
      filter.status = { $ne: 'REMOVED' };
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      VideoModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      VideoModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateVideoItems(docs, viewerUserId),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getSavedVideos(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<VideoItem>> {
    const skip = (page - 1) * limit;
    const [savedDocs, total] = await Promise.all([
      SavedVideoModel.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SavedVideoModel.countDocuments({ userId }),
    ]);

    const videoIds = savedDocs.map((s) => s.videoId);
    const videos = await VideoModel.find({ _id: { $in: videoIds }, status: 'PUBLISHED' });
    const videoMap = new Map(videos.map((v) => [v._id.toString(), v]));
    const ordered = videoIds
      .map((id) => videoMap.get(id.toString()))
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    return {
      items: await hydrateVideoItems(ordered, userId),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getVideoById(
    videoId: string,
    viewer?: { userId: string; isAdmin: boolean },
  ): Promise<VideoItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    const isOwner = viewer?.userId === video.creatorId.toString();
    const isAdmin = Boolean(viewer?.isAdmin);

    if (video.status !== 'PUBLISHED' && !isOwner && !isAdmin) {
      throw new ForbiddenError(
        'This video is not published or is pending moderation review',
        'VIDEO_NOT_PUBLIC',
      );
    }

    const [hydrated] = await hydrateVideoItems([video], viewer?.userId, isAdmin);
    return hydrated;
  },

  async updateVideo(
    videoId: string,
    creatorId: string,
    input: {
      title?: string;
      description?: string;
      category?: VideoCategory;
      hashtags?: string[];
      originalLanguage?: string;
      trimStartSeconds?: number;
      trimEndSeconds?: number;
      status?: 'ARCHIVED';
      enquiriesEnabled?: boolean;
    },
  ): Promise<VideoItem> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== creatorId) {
      throw new ForbiddenError('You can only edit your own videos', 'FORBIDDEN');
    }

    if (input.title !== undefined) video.title = input.title;
    if (input.description !== undefined) video.description = input.description;
    if (input.category !== undefined) video.category = input.category;
    if (input.originalLanguage !== undefined) video.originalLanguage = input.originalLanguage;
    if (input.trimStartSeconds !== undefined) video.trimStartSeconds = input.trimStartSeconds;
    if (input.trimEndSeconds !== undefined) video.trimEndSeconds = input.trimEndSeconds;
    if (input.enquiriesEnabled !== undefined) video.enquiriesEnabled = input.enquiriesEnabled;
    if (input.hashtags !== undefined) {
      const normalized = normalizeHashtags(input.hashtags);
      video.hashtags = normalized;
      await syncHashtags(normalized);
    }

    if (input.status === 'ARCHIVED') {
      const wasPublished = video.status === 'PUBLISHED';
      video.status = 'ARCHIVED';
      if (wasPublished) {
        await ProfileModel.updateOne(
          { userId: video.creatorId, publishedVideosCount: { $gt: 0 } },
          { $inc: { publishedVideosCount: -1 } },
        );
      }
    }

    await video.save();
    const [hydrated] = await hydrateVideoItems([video], creatorId);
    return hydrated;
  },

  async deleteVideo(videoId: string, creatorId: string): Promise<void> {
    const video = await VideoModel.findById(videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');
    if (video.creatorId.toString() !== creatorId) {
      throw new ForbiddenError('You can only delete your own videos', 'FORBIDDEN');
    }

    const wasPublished = video.status === 'PUBLISHED';
    const storage = getStorageAdapterForProvider(video.storageProvider);
    if (video.storageKey) await storage.deleteObject(video.storageKey);
    if (video.thumbnailStorageKey) await storage.deleteObject(video.thumbnailStorageKey);

    await videoTranslationService.deleteDerivedAssetsForVideo(video._id.toString());
    await VideoModel.deleteOne({ _id: video._id });
    if (wasPublished) {
      await ProfileModel.updateOne(
        { userId: video.creatorId, publishedVideosCount: { $gt: 0 } },
        { $inc: { publishedVideosCount: -1 } },
      );
    }
  },

  // --- Admin Moderation Operations ---
  async listVideosForAdmin(
    status?: VideoStatus,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResponse<VideoItem>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      VideoModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      VideoModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateVideoItems(docs, undefined, true),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getModerationHistory(videoId: string): Promise<ModerationHistoryEntry[]> {
    const docs = await ModerationHistoryModel.find({ videoId }).sort({ createdAt: -1 });
    return docs.map(toModerationHistoryDTO);
  },

  async approveVideo(params: {
    videoId: string;
    adminId: string;
    adminEmail: string;
    notes?: string;
    publishImmediately?: boolean;
  }): Promise<VideoItem> {
    const video = await VideoModel.findById(params.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    if (!['PENDING_REVIEW', 'APPROVED'].includes(video.status)) {
      throw new BadRequestError(
        `Video in status ${video.status} cannot be approved`,
        'INVALID_VIDEO_STATE',
      );
    }

    const fromStatus = video.status;
    const publishNow = params.publishImmediately !== false;
    video.status = publishNow ? 'PUBLISHED' : 'APPROVED';
    video.moderationNotes = params.notes;
    video.rejectionReason = undefined;
    if (publishNow && !video.publishedAt) {
      video.publishedAt = new Date();
    }
    await video.save();

    if (publishNow && fromStatus !== 'PUBLISHED') {
      await ProfileModel.updateOne(
        { userId: video.creatorId },
        { $inc: { publishedVideosCount: 1 } },
      );
      await VideoAnalyticsModel.updateOne(
        { videoId: video._id },
        { $setOnInsert: { videoId: video._id } },
        { upsert: true },
      );
    }

    await ModerationHistoryModel.create({
      videoId: video._id,
      actorId: params.adminId,
      actorEmail: params.adminEmail,
      fromStatus,
      toStatus: video.status,
      action: 'APPROVE',
      notes: params.notes,
    });

    await notificationService.notify({
      recipientId: video.creatorId.toString(),
      actorId: params.adminId,
      actorName: 'FIC VYONEX Moderation',
      type: publishNow ? 'VIDEO_PUBLISHED' : 'VIDEO_APPROVED',
      title: publishNow ? 'Video Published!' : 'Video Approved',
      message: publishNow
        ? `Your video "${video.title}" has passed review and is now live on FIC VYONEX.`
        : `Your video "${video.title}" was approved by moderation.`,
      entityType: 'VIDEO',
      entityId: video._id.toString(),
    });

    if (publishNow) {
      const educationalCats = new Set([
        'Education',
        'Career Development',
        'Finance',
        'Digital Marketing',
      ]);
      const source = educationalCats.has(video.category)
        ? 'EDUCATIONAL_VIDEO_PUBLISHED'
        : 'VIDEO_PUBLISHED';
      await rewardPointsService
        .awardActivityPoints({
          userId: video.creatorId.toString(),
          activitySource: source,
          entityType: 'VIDEO',
          entityId: video._id.toString(),
          claimKey: `vid-pub:${video._id.toString()}`,
          description: `Approved video published: "${video.title}"`,
          achievementCondition: 'VIDEOS_PUBLISHED',
          achievementIncrement: 1,
        })
        .catch(() => {});

      await rewardReferralService
        .qualifyReferralIfEligible({
          referredUserId: video.creatorId.toString(),
          qualifyingActivitySummary: 'Published first approved video',
        })
        .catch(() => {});

      await rewardScratchCardService
        .triggerAutomatedCardsForEvent({
          userId: video.creatorId.toString(),
          triggerType: 'MILESTONE_VIDEO',
          uniqueEventKey: video._id.toString(),
          reason: `Video published: "${video.title}"`,
        })
        .catch(() => {});
    }

    const [hydrated] = await hydrateVideoItems([video]);
    return hydrated;
  },

  async rejectVideo(params: {
    videoId: string;
    adminId: string;
    adminEmail: string;
    reason: string;
    notes?: string;
  }): Promise<VideoItem> {
    const video = await VideoModel.findById(params.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    if (!['PENDING_REVIEW', 'APPROVED'].includes(video.status)) {
      throw new BadRequestError(
        `Video in status ${video.status} cannot be rejected`,
        'INVALID_VIDEO_STATE',
      );
    }

    const fromStatus = video.status;
    video.status = 'REJECTED';
    video.rejectionReason = params.reason;
    video.moderationNotes = params.notes;
    await video.save();

    await ModerationHistoryModel.create({
      videoId: video._id,
      actorId: params.adminId,
      actorEmail: params.adminEmail,
      fromStatus,
      toStatus: 'REJECTED',
      action: 'REJECT',
      reason: params.reason,
      notes: params.notes,
    });

    await notificationService.notify({
      recipientId: video.creatorId.toString(),
      actorId: params.adminId,
      actorName: 'VYONEX Moderation',
      type: 'VIDEO_REJECTED',
      title: 'Video Requires Attention',
      message: `Your video "${video.title}" was rejected: ${params.reason}`,
      entityType: 'VIDEO',
      entityId: video._id.toString(),
    });

    const [hydrated] = await hydrateVideoItems([video]);
    return hydrated;
  },

  async removePublishedVideo(params: {
    videoId: string;
    adminId: string;
    adminEmail: string;
    reason: string;
  }): Promise<VideoItem> {
    const video = await VideoModel.findById(params.videoId);
    if (!video) throw new NotFoundError('Video not found', 'VIDEO_NOT_FOUND');

    const fromStatus = video.status;
    if (fromStatus === 'REMOVED') {
      throw new BadRequestError('Video is already removed', 'ALREADY_REMOVED');
    }

    video.status = 'REMOVED';
    video.rejectionReason = params.reason;
    await video.save();

    if (fromStatus === 'PUBLISHED') {
      await ProfileModel.updateOne(
        { userId: video.creatorId, publishedVideosCount: { $gt: 0 } },
        { $inc: { publishedVideosCount: -1 } },
      );
    }

    await ModerationHistoryModel.create({
      videoId: video._id,
      actorId: params.adminId,
      actorEmail: params.adminEmail,
      fromStatus,
      toStatus: 'REMOVED',
      action: 'REMOVE',
      reason: params.reason,
    });

    await notificationService.notify({
      recipientId: video.creatorId.toString(),
      actorId: params.adminId,
      actorName: 'VYONEX Moderation',
      type: 'ADMIN_MODERATION',
      title: 'Video Removed by Moderation',
      message: `Your video "${video.title}" was removed: ${params.reason}`,
      entityType: 'VIDEO',
      entityId: video._id.toString(),
    });

    const [hydrated] = await hydrateVideoItems([video]);
    return hydrated;
  },
};
