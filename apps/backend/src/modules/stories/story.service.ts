import path from 'path';
import mongoose from 'mongoose';
import {
  PaginatedResponse,
  StoryCreatorSummary,
  StoryFeedGroup,
  StoryHighlightItem,
  StoryItem,
  StoryMediaType,
  StoryStatus,
  StoryViewerItem,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { getStorageAdapter, getStorageAdapterForProvider } from '../../common/storage/storage.factory';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
  verifySafeMediaMagicBytes,
} from '../../common/utils/fileValidation';
import { assertSafeExternalUrl } from '../../common/utils/ssrfGuard';
import { adminService, AuditActor } from '../admin/admin.service';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { UserModel } from '../users/user.model';
import {
  StoryDocument,
  StoryHighlightDocument,
  StoryHighlightModel,
  StoryLikeModel,
  StoryModel,
  StoryViewModel,
} from './story.model';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const ALLOWED_STORY_VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const ALLOWED_STORY_VIDEO_MIME = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);

async function buildCreatorMap(
  creatorIds: string[],
): Promise<Map<string, StoryCreatorSummary>> {
  const uniqueIds = Array.from(new Set(creatorIds));
  const map = new Map<string, StoryCreatorSummary>();
  if (uniqueIds.length === 0) return map;

  const [users, profiles] = await Promise.all([
    UserModel.find({ _id: { $in: uniqueIds }, status: 'ACTIVE' })
      .select('fullName avatarUrl isVerified activeRole')
      .lean(),
    ProfileModel.find({ userId: { $in: uniqueIds } })
      .select('userId username')
      .lean(),
  ]);

  const profMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  for (const u of users) {
    const id = u._id.toString();
    const p = profMap.get(id);
    map.set(id, {
      userId: id,
      username: p?.username ?? `user_${id.slice(-6)}`,
      fullName: u.fullName,
      avatarUrl: u.avatarUrl,
      isVerified: Boolean(u.isVerified),
      activeRole: u.activeRole,
    });
  }
  return map;
}

async function hydrateStories(
  docs: StoryDocument[],
  viewerUserId?: string,
  creatorMapOverride?: Map<string, StoryCreatorSummary>,
): Promise<StoryItem[]> {
  if (docs.length === 0) return [];
  const storyIds = docs.map((d) => d._id);
  const creatorIds = docs.map((d) => d.creatorId.toString());

  const [creatorMap, viewedIds, likedIds] = await Promise.all([
    creatorMapOverride ?? buildCreatorMap(creatorIds),
    viewerUserId
      ? StoryViewModel.find({ storyId: { $in: storyIds }, viewerId: viewerUserId })
          .select('storyId')
          .lean()
      : Promise.resolve([]),
    viewerUserId
      ? StoryLikeModel.find({ storyId: { $in: storyIds }, userId: viewerUserId })
          .select('storyId')
          .lean()
      : Promise.resolve([]),
  ]);

  const viewedSet = new Set(viewedIds.map((v) => v.storyId.toString()));
  const likedSet = new Set(likedIds.map((l) => l.storyId.toString()));

  return docs.map((d) => {
    const id = d._id.toString();
    const cid = d.creatorId.toString();
    return {
      id,
      creatorId: cid,
      creator: creatorMap.get(cid),
      mediaType: d.mediaType,
      mediaUrl: d.mediaUrl,
      thumbnailUrl: d.thumbnailUrl,
      caption: d.caption,
      category: d.category,
      originalLanguage: d.originalLanguage,
      linkUrl: d.linkUrl,
      privacy: d.privacy,
      status: d.status,
      viewsCount: d.viewsCount,
      likesCount: d.likesCount,
      hasViewed: viewedSet.has(id),
      isLiked: likedSet.has(id),
      isHighlightArchived: Boolean(d.isHighlightArchived),
      ...(d.moderationReason ? { moderationReason: d.moderationReason } : {}),
      expiresAt: d.expiresAt.toISOString(),
      createdAt: d.createdAt.toISOString(),
    };
  });
}

async function assertCanViewStory(
  story: StoryDocument,
  viewerUserId?: string,
  allowHighlighted = false,
): Promise<void> {
  if (story.status === 'DELETED' || story.status === 'HIDDEN_BY_ADMIN') {
    throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');
  }

  const isOwner = Boolean(viewerUserId && story.creatorId.toString() === viewerUserId);
  const now = new Date();
  const expired = story.status === 'EXPIRED' || story.expiresAt <= now;
  if (expired && !isOwner && !(allowHighlighted && story.isHighlightArchived)) {
    throw new NotFoundError('Story has expired', 'STORY_EXPIRED');
  }

  if (viewerUserId && !isOwner) {
    const blocked = await blockService.getBlockedUserIdsFor(viewerUserId);
    if (blocked.includes(story.creatorId.toString())) {
      throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');
    }
  }

  if (story.privacy === 'FOLLOWERS' && !isOwner) {
    if (!viewerUserId) {
      throw new ForbiddenError('Follow this creator to view their story', 'STORY_FOLLOWERS_ONLY');
    }
    const following = await FollowModel.exists({
      followerId: viewerUserId,
      followingId: story.creatorId,
    });
    if (!following) {
      throw new ForbiddenError('Follow this creator to view their story', 'STORY_FOLLOWERS_ONLY');
    }
  }
}

export const storyService = {
  async uploadStoryMedia(
    userId: string,
    file: Express.Multer.File,
  ): Promise<{
    storageKey: string;
    storageProvider: 'local' | 's3' | 'cloudinary';
    mediaUrl: string;
    mediaType: StoryMediaType;
  }> {
    if (!file || !file.buffer) {
      throw new BadRequestError('Story media file is required', 'NO_FILE_UPLOADED');
    }
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    const isImage = ALLOWED_IMAGE_EXTENSIONS.has(ext) && ALLOWED_IMAGE_MIME_TYPES.has(mime);
    const isVideo = ALLOWED_STORY_VIDEO_EXT.has(ext) && ALLOWED_STORY_VIDEO_MIME.has(mime);

    if (!isImage && !isVideo) {
      throw new BadRequestError(
        'Unsupported story media format. Upload JPG, PNG, WEBP, MP4, MOV, or WEBM.',
        'UNSUPPORTED_STORY_MEDIA',
      );
    }

    const maxBytes = (isVideo ? 40 : 10) * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      throw new BadRequestError(
        `Story ${isVideo ? 'video' : 'image'} must be <= ${isVideo ? 40 : 10} MB`,
        'INVALID_FILE_SIZE',
      );
    }

    verifySafeMediaMagicBytes(file.buffer, isVideo ? 'video' : 'image');

    const storage = getStorageAdapter();
    const saved = await storage.saveFile({
      folder: 'stories',
      originalName: `${userId}-${file.originalname}`,
      mimeType: mime,
      buffer: file.buffer,
    });

    return {
      storageKey: saved.key,
      storageProvider: saved.provider,
      mediaUrl: saved.url,
      mediaType: isVideo ? 'VIDEO' : 'IMAGE',
    };
  },

  async createStory(
    userId: string,
    input: {
      mediaType: StoryMediaType;
      storageKey?: string;
      storageProvider?: 'local' | 's3' | 'cloudinary';
      mediaUrl?: string;
      thumbnailUrl?: string;
      caption?: string;
      category?: StoryDocument['category'];
      originalLanguage?: string;
      linkUrl?: string;
      privacy: 'PUBLIC' | 'FOLLOWERS';
    },
  ): Promise<StoryItem> {
    const recentCount = await StoryModel.countDocuments({
      creatorId: userId,
      status: 'ACTIVE',
      expiresAt: { $gt: new Date() },
    });
    if (recentCount >= 15) {
      throw new BadRequestError(
        'Maximum 15 active 24-hour stories allowed at once.',
        'STORY_DAILY_LIMIT_REACHED',
      );
    }

    let resolvedUrl = input.mediaUrl?.trim();
    if (input.storageKey) {
      if (!input.storageKey.startsWith('stories/')) {
        throw new BadRequestError('Invalid story storage key', 'INVALID_STORAGE_KEY');
      }
      resolvedUrl =
        resolvedUrl ||
        (await getStorageAdapterForProvider(input.storageProvider ?? getStorageAdapter().provider).getReadUrl(
          input.storageKey,
        ));
    } else if (resolvedUrl) {
      assertSafeExternalUrl(resolvedUrl);
    } else {
      throw new BadRequestError(
        'Upload story media or supply a valid mediaUrl.',
        'STORY_MEDIA_REQUIRED',
      );
    }

    if (input.thumbnailUrl) assertSafeExternalUrl(input.thumbnailUrl);
    if (input.linkUrl) assertSafeExternalUrl(input.linkUrl);

    const now = new Date();
    const doc = await StoryModel.create({
      creatorId: userId,
      mediaType: input.mediaType,
      storageKey: input.storageKey,
      storageProvider: input.storageProvider ?? getStorageAdapter().provider,
      mediaUrl: resolvedUrl,
      thumbnailUrl: input.thumbnailUrl,
      caption: input.caption,
      category: input.category,
      originalLanguage: input.originalLanguage,
      linkUrl: input.linkUrl,
      privacy: input.privacy,
      status: 'ACTIVE',
      expiresAt: new Date(now.getTime() + STORY_TTL_MS),
    });

    const hydrated = await hydrateStories([doc], userId);
    return hydrated[0];
  },

  async getStoryFeed(viewerUserId?: string): Promise<StoryFeedGroup[]> {
    const now = new Date();
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const followingIds = viewerUserId
      ? (await FollowModel.find({ followerId: viewerUserId }).select('followingId').lean()).map(
          (f) => f.followingId,
        )
      : [];

    const privacyFilter: Record<string, unknown> = viewerUserId
      ? {
          $or: [
            { privacy: 'PUBLIC' },
            { creatorId: viewerUserId },
            ...(followingIds.length > 0
              ? [{ privacy: 'FOLLOWERS', creatorId: { $in: followingIds } }]
              : []),
          ],
        }
      : { privacy: 'PUBLIC' };

    const docs = await StoryModel.find({
      status: 'ACTIVE',
      expiresAt: { $gt: now },
      ...(blockedIds.length > 0 ? { creatorId: { $nin: blockedIds } } : {}),
      ...privacyFilter,
    })
      .sort({ createdAt: 1 })
      .limit(120);

    if (docs.length === 0) return [];
    const hydrated = await hydrateStories(docs, viewerUserId);

    const groupMap = new Map<string, StoryFeedGroup>();
    for (const s of hydrated) {
      if (!s.creator) continue;
      const existing = groupMap.get(s.creatorId);
      if (!existing) {
        groupMap.set(s.creatorId, {
          creator: s.creator,
          hasUnseen: !s.hasViewed,
          latestCreatedAt: s.createdAt,
          stories: [s],
        });
      } else {
        existing.stories.push(s);
        if (!s.hasViewed) existing.hasUnseen = true;
        if (s.createdAt > existing.latestCreatedAt) existing.latestCreatedAt = s.createdAt;
      }
    }

    const groups = Array.from(groupMap.values());
    groups.sort((a, b) => {
      if (viewerUserId && a.creator.userId === viewerUserId) return -1;
      if (viewerUserId && b.creator.userId === viewerUserId) return 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
    });
    return groups;
  },

  async recordView(
    storyId: string,
    viewerUserId?: string,
  ): Promise<{ viewed: boolean; viewsCount: number }> {
    const story = await StoryModel.findById(storyId);
    if (!story) throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');
    await assertCanViewStory(story, viewerUserId, true);

    if (!viewerUserId || story.creatorId.toString() === viewerUserId) {
      return { viewed: true, viewsCount: story.viewsCount };
    }

    let isNewView = false;
    try {
      const existing = await StoryViewModel.findOne({ storyId: story._id, viewerId: viewerUserId }).lean();
      if (!existing) {
        await StoryViewModel.create({
          storyId: story._id,
          viewerId: viewerUserId,
          viewedAt: new Date(),
        });
        isNewView = true;
      }
    } catch (err: unknown) {
      if (typeof err !== 'object' || err === null || (err as { code?: number }).code !== 11000) {
        throw err;
      }
    }

    if (isNewView) {
      const updated = await StoryModel.findByIdAndUpdate(
        story._id,
        { $inc: { viewsCount: 1 } },
        { new: true },
      );
      return { viewed: true, viewsCount: updated?.viewsCount ?? story.viewsCount + 1 };
    }
    return { viewed: true, viewsCount: story.viewsCount };
  },

  async toggleLike(
    storyId: string,
    userId: string,
  ): Promise<{ liked: boolean; likesCount: number }> {
    const story = await StoryModel.findById(storyId);
    if (!story) throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');
    await assertCanViewStory(story, userId, true);

    const existing = await StoryLikeModel.findOne({ storyId: story._id, userId });
    if (existing) {
      await StoryLikeModel.deleteOne({ _id: existing._id });
      const updated = await StoryModel.findOneAndUpdate(
        { _id: story._id, likesCount: { $gt: 0 } },
        { $inc: { likesCount: -1 } },
        { new: true },
      );
      return { liked: false, likesCount: updated?.likesCount ?? Math.max(0, story.likesCount - 1) };
    }

    try {
      await StoryLikeModel.create({ storyId: story._id, userId });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
        return { liked: true, likesCount: story.likesCount };
      }
      throw err;
    }

    const updated = await StoryModel.findByIdAndUpdate(
      story._id,
      { $inc: { likesCount: 1 } },
      { new: true },
    );

    if (story.creatorId.toString() !== userId) {
      const actor = await UserModel.findById(userId).select('fullName avatarUrl').lean();
      void notificationService
        .notify({
          recipientId: story.creatorId.toString(),
          actorId: userId,
          actorName: actor?.fullName,
          actorAvatarUrl: actor?.avatarUrl,
          type: 'STORY_LIKE',
          title: 'Someone liked your story',
          message: `${actor?.fullName ?? 'A member'} liked your business story.`,
          entityType: 'STORY',
          entityId: story._id.toString(),
          idempotencyKey: `story-like:${story._id.toString()}:${userId}`,
        })
        .catch(() => {});
    }

    return { liked: true, likesCount: updated?.likesCount ?? story.likesCount + 1 };
  },

  async getViewers(storyId: string, requesterUserId: string): Promise<StoryViewerItem[]> {
    const story = await StoryModel.findById(storyId);
    if (!story || story.status === 'DELETED') {
      throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');
    }
    if (story.creatorId.toString() !== requesterUserId) {
      throw new ForbiddenError('Only the story owner can inspect viewers', 'FORBIDDEN');
    }

    const views = await StoryViewModel.find({ storyId: story._id })
      .sort({ viewedAt: -1 })
      .limit(200)
      .lean();
    if (views.length === 0) return [];

    const viewerIds = views.map((v) => v.viewerId.toString());
    const [creatorMap, likes] = await Promise.all([
      buildCreatorMap(viewerIds),
      StoryLikeModel.find({ storyId: story._id, userId: { $in: viewerIds } })
        .select('userId')
        .lean(),
    ]);
    const likedSet = new Set(likes.map((l) => l.userId.toString()));

    return views.map((v) => {
      const vid = v.viewerId.toString();
      const meta = creatorMap.get(vid);
      return {
        viewerId: vid,
        fullName: meta?.fullName ?? 'Member',
        username: meta?.username,
        avatarUrl: meta?.avatarUrl,
        isVerified: meta?.isVerified ?? false,
        liked: likedSet.has(vid),
        viewedAt: v.viewedAt.toISOString(),
      };
    });
  },

  async deleteStory(storyId: string, userId: string): Promise<{ deleted: boolean }> {
    const story = await StoryModel.findById(storyId);
    if (!story || story.status === 'DELETED') {
      throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');
    }
    if (story.creatorId.toString() !== userId) {
      throw new ForbiddenError('Only the story owner can delete this story', 'FORBIDDEN');
    }

    story.status = 'DELETED';
    story.isHighlightArchived = false;
    await story.save();

    await StoryHighlightModel.updateMany(
      { ownerId: userId, storyIds: story._id },
      { $pull: { storyIds: story._id } },
    );

    if (story.storageKey) {
      await getStorageAdapterForProvider(story.storageProvider)
        .deleteObject(story.storageKey)
        .catch(() => {});
    }
    return { deleted: true };
  },

  async listUserHighlights(
    ownerUserId: string,
    viewerUserId?: string,
  ): Promise<StoryHighlightItem[]> {
    if (viewerUserId && ownerUserId !== viewerUserId) {
      const blocked = await blockService.getBlockedUserIdsFor(viewerUserId);
      if (blocked.includes(ownerUserId)) {
        return [];
      }
    }

    const isOwner = Boolean(viewerUserId && ownerUserId === viewerUserId);
    const docs = await StoryHighlightModel.find({
      ownerId: ownerUserId,
      ...(isOwner ? {} : { isVisible: true }),
    })
      .sort({ sortOrder: 1, updatedAt: -1 })
      .limit(30);

    if (docs.length === 0) return [];

    const allStoryIds = docs.flatMap((h) => h.storyIds);
    const storyDocs = await StoryModel.find({
      _id: { $in: allStoryIds },
      status: { $nin: ['HIDDEN_BY_ADMIN', 'DELETED'] },
    });

    const accessible: StoryDocument[] = [];
    for (const s of storyDocs) {
      try {
        await assertCanViewStory(s, viewerUserId, true);
        accessible.push(s);
      } catch {
        // Skip private follower-only story for non-followers
      }
    }
    const hydrated = await hydrateStories(accessible, viewerUserId);
    const byId = new Map(hydrated.map((s) => [s.id, s]));

    return docs
      .map((h: StoryHighlightDocument) => {
        const stories = h.storyIds
          .map((id) => byId.get(id.toString()))
          .filter((item): item is StoryItem => Boolean(item));
        return {
          id: h._id.toString(),
          ownerId: h.ownerId.toString(),
          title: h.title,
          coverUrl: h.coverUrl ?? stories[0]?.thumbnailUrl ?? stories[0]?.mediaUrl,
          storyIds: h.storyIds.map((id) => id.toString()),
          stories,
          sortOrder: h.sortOrder,
          isVisible: h.isVisible,
          createdAt: h.createdAt.toISOString(),
          updatedAt: h.updatedAt.toISOString(),
        };
      })
      .filter((h) => isOwner || h.stories.length > 0);
  },

  async createHighlight(
    userId: string,
    input: { title: string; coverUrl?: string; storyIds: string[]; isVisible: boolean },
  ): Promise<StoryHighlightItem> {
    const ownedStories = await StoryModel.find({
      _id: { $in: input.storyIds },
      creatorId: userId,
      status: { $nin: ['HIDDEN_BY_ADMIN', 'DELETED'] },
    });
    if (ownedStories.length === 0) {
      throw new BadRequestError('Select at least one valid story you own', 'INVALID_HIGHLIGHT_STORIES');
    }

    if (input.coverUrl) assertSafeExternalUrl(input.coverUrl);

    const validIds = ownedStories.map((s) => s._id);
    await StoryModel.updateMany(
      { _id: { $in: validIds } },
      { $set: { isHighlightArchived: true } },
    );

    const created = await StoryHighlightModel.create({
      ownerId: userId,
      title: input.title,
      coverUrl: input.coverUrl,
      storyIds: validIds,
      isVisible: input.isVisible,
    });

    const list = await this.listUserHighlights(userId, userId);
    return list.find((item) => item.id === created._id.toString())!;
  },

  async updateHighlight(
    highlightId: string,
    userId: string,
    patch: Partial<{
      title: string;
      coverUrl?: string;
      storyIds: string[];
      isVisible: boolean;
      sortOrder: number;
    }>,
  ): Promise<StoryHighlightItem> {
    const doc = await StoryHighlightModel.findById(highlightId);
    if (!doc) throw new NotFoundError('Highlight not found', 'HIGHLIGHT_NOT_FOUND');
    if (doc.ownerId.toString() !== userId) {
      throw new ForbiddenError('Not authorized to edit this highlight', 'FORBIDDEN');
    }

    if (patch.title !== undefined) doc.title = patch.title;
    if (patch.coverUrl !== undefined) {
      if (patch.coverUrl) assertSafeExternalUrl(patch.coverUrl);
      doc.coverUrl = patch.coverUrl || undefined;
    }
    if (patch.isVisible !== undefined) doc.isVisible = patch.isVisible;
    if (patch.sortOrder !== undefined) doc.sortOrder = patch.sortOrder;

    if (patch.storyIds) {
      const owned = await StoryModel.find({
        _id: { $in: patch.storyIds },
        creatorId: userId,
        status: { $nin: ['HIDDEN_BY_ADMIN', 'DELETED'] },
      }).select('_id');
      doc.storyIds = owned.map((s) => s._id);
      await StoryModel.updateMany(
        { _id: { $in: doc.storyIds } },
        { $set: { isHighlightArchived: true } },
      );
    }

    await doc.save();
    const list = await this.listUserHighlights(userId, userId);
    return list.find((item) => item.id === doc._id.toString())!;
  },

  async deleteHighlight(highlightId: string, userId: string): Promise<{ deleted: boolean }> {
    const doc = await StoryHighlightModel.findById(highlightId);
    if (!doc) throw new NotFoundError('Highlight not found', 'HIGHLIGHT_NOT_FOUND');
    if (doc.ownerId.toString() !== userId) {
      throw new ForbiddenError('Not authorized to delete this highlight', 'FORBIDDEN');
    }
    const referencedStoryIds = doc.storyIds;
    await StoryHighlightModel.deleteOne({ _id: doc._id });

    // Clear archive flag for stories no longer in any highlight
    if (referencedStoryIds.length > 0) {
      const remainingHighlights = await StoryHighlightModel.find({
        ownerId: userId,
        storyIds: { $in: referencedStoryIds },
      })
        .select('storyIds')
        .lean();
      const stillPinned = new Set(
        remainingHighlights.flatMap((h) => h.storyIds.map((id) => id.toString())),
      );
      const unpinned = referencedStoryIds.filter((id) => !stillPinned.has(id.toString()));
      if (unpinned.length > 0) {
        await StoryModel.updateMany({ _id: { $in: unpinned } }, { $set: { isHighlightArchived: false } });
      }
    }
    return { deleted: true };
  },

  async runStoryExpirySweep(limit = 200): Promise<{ expiredCount: number; cleanedMediaCount: number }> {
    const now = new Date();
    const expRes = await StoryModel.updateMany(
      { status: 'ACTIVE', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } },
    );

    // Purge media objects for unhighlighted expired stories older than 48h after expiry
    const cleanupCutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const staleExpired = await StoryModel.find({
      status: 'EXPIRED',
      isHighlightArchived: false,
      expiresAt: { $lte: cleanupCutoff },
      storageKey: { $exists: true, $ne: '' },
    }).limit(limit);

    let cleanedMediaCount = 0;
    for (const st of staleExpired) {
      if (st.storageKey) {
        await getStorageAdapterForProvider(st.storageProvider)
          .deleteObject(st.storageKey)
          .catch(() => {});
        st.storageKey = undefined;
        st.status = 'DELETED';
        await st.save();
        cleanedMediaCount += 1;
      }
    }

    return {
      expiredCount: expRes.modifiedCount ?? 0,
      cleanedMediaCount,
    };
  },

  async adminListStories(
    status?: StoryStatus,
    page = 1,
    limit = 25,
    q?: string,
  ): Promise<PaginatedResponse<StoryItem>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    if (q?.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ caption: rx }, { category: rx }, { originalLanguage: rx }];
    }
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      StoryModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      StoryModel.countDocuments(filter),
    ]);
    return {
      items: await hydrateStories(docs),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async adminModerateStory(
    storyId: string,
    payload: { status: 'ACTIVE' | 'HIDDEN_BY_ADMIN'; reason: string },
    actor: AuditActor,
  ): Promise<StoryItem> {
    const doc = await StoryModel.findById(storyId);
    if (!doc) throw new NotFoundError('Story not found', 'STORY_NOT_FOUND');

    const prevStatus = doc.status;
    doc.status = payload.status;
    doc.moderationReason = payload.reason;
    doc.moderatedBy = new mongoose.Types.ObjectId(actor.userId);
    await doc.save();

    await adminService.recordAuditLog({
      actor,
      action: 'ADMIN_STORY_MODERATED',
      targetType: 'STORY',
      targetId: doc._id.toString(),
      metadata: {
        creatorId: doc.creatorId.toString(),
        fromStatus: prevStatus,
        toStatus: payload.status,
        reason: payload.reason,
      },
    });

    await notificationService
      .notify({
        recipientId: doc.creatorId.toString(),
        actorId: actor.userId,
        actorName: 'FIC VYONEX Moderation',
        type: 'STORY_ADMIN_ACTION',
        title:
          payload.status === 'HIDDEN_BY_ADMIN' ? 'Story Removed by Moderation' : 'Story Restored',
        message: payload.reason,
        entityType: 'STORY',
        entityId: doc._id.toString(),
      })
      .catch(() => {});

    const hydrated = await hydrateStories([doc]);
    return hydrated[0];
  },
};
