import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  CreatorSnippet,
  CursorPaginatedResponse,
  FeedPostAttachment,
  FeedPostCommentItem,
  FeedPostFormat,
  FeedPostItem,
  FeedPostStatus,
  PaginatedResponse,
} from '@vyonex/shared-types';
import { isSafeHttpUrl } from '@vyonex/validation';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { appendLocalMediaTokenIfNeeded } from '../../common/storage/mediaAccessToken';
import { getStorageAdapter } from '../../common/storage/storage.factory';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_EXTENSIONS,
  ALLOWED_VIDEO_MIME_TYPES,
  validateUploadedMediaFile,
} from '../../common/utils/fileValidation';
import { assertSafeExternalUrl } from '../../common/utils/ssrfGuard';
import { getEnv } from '../../config/env';
import { AdminAuditLogModel } from '../admin/adminAuditLog.model';
import { blockService } from '../interactions/block.service';
import { FollowModel } from '../interactions/follow.model';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { UserModel } from '../users/user.model';
import {
  FeedPostCommentDocument,
  FeedPostCommentModel,
  FeedPostDocument,
  FeedPostLikeModel,
  FeedPostModel,
} from './feedPost.model';

function validateExternalUrl(url?: string): void {
  if (!url) return;
  if (!isSafeHttpUrl(url)) {
    throw new BadRequestError('Only http:// and https:// URLs are allowed', 'UNSAFE_URL_SCHEME');
  }
  assertSafeExternalUrl(url);
}

export async function hydrateFeedPosts(
  docs: FeedPostDocument[],
  viewerUserId?: string,
): Promise<FeedPostItem[]> {
  if (docs.length === 0) return [];
  const authorIds = Array.from(new Set(docs.map((d) => d.authorId.toString())));
  const postIds = docs.map((d) => d._id);

  const [users, profiles, likes, follows] = await Promise.all([
    UserModel.find({ _id: { $in: authorIds } }).lean(),
    ProfileModel.find({ userId: { $in: authorIds } }).lean(),
    viewerUserId
      ? FeedPostLikeModel.find({ postId: { $in: postIds }, userId: viewerUserId }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: authorIds } }).lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const likedSet = new Set(likes.map((l) => l.postId.toString()));
  const followSet = new Set(follows.map((f) => f.followingId.toString()));
  const env = getEnv();

  return docs.map((d) => {
    const aid = d.authorId.toString();
    const u = userMap.get(aid);
    const prof = profileMap.get(aid);
    const author: CreatorSnippet = {
      id: aid,
      userId: aid,
      fullName: u?.fullName ?? 'FIC VYONEX Member',
      username: prof?.username ?? aid.slice(-8),
      avatarUrl: u?.avatarUrl,
      businessName: u?.businessName,
      activeRole: u?.activeRole ?? 'FREELANCER',
      isVerified: Boolean(u?.isVerified),
    };

    const attachments: FeedPostAttachment[] = (d.attachments ?? []).map((att) => {
      const signedUrl =
        att.storageProvider === 'local'
          ? appendLocalMediaTokenIfNeeded(
              `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}${env.API_PREFIX}/media/${att.storageKey}`,
              att.storageKey,
              viewerUserId ? { userId: viewerUserId, scope: 'USER' } : undefined,
            ) ?? att.url
          : att.url;
      return {
        id: att.id,
        mediaType: att.mediaType,
        storageKey: att.storageKey,
        storageProvider: att.storageProvider,
        url: signedUrl,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
      };
    });

    return {
      id: d._id.toString(),
      authorId: aid,
      author,
      format: d.format,
      title: d.title,
      content: d.content,
      category: d.category,
      hashtags: d.hashtags ?? [],
      externalUrl: d.externalUrl,
      attachments,
      likesCount: d.likesCount ?? 0,
      commentsCount: d.commentsCount ?? 0,
      sharesCount: d.sharesCount ?? 0,
      isLiked: likedSet.has(d._id.toString()),
      isFollowingAuthor: followSet.has(aid),
      status: d.status,
      moderationReason: d.moderationReason,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });
}

async function hydratePostComments(docs: FeedPostCommentDocument[]): Promise<FeedPostCommentItem[]> {
  if (docs.length === 0) return [];
  const authorIds = Array.from(new Set(docs.map((d) => d.authorId.toString())));
  const [users, profiles] = await Promise.all([
    UserModel.find({ _id: { $in: authorIds } }).lean(),
    ProfileModel.find({ userId: { $in: authorIds } }).lean(),
  ]);
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

  return docs.map((d) => {
    const aid = d.authorId.toString();
    const u = userMap.get(aid);
    const p = profileMap.get(aid);
    return {
      id: d._id.toString(),
      postId: d.postId.toString(),
      authorId: aid,
      author: {
        id: aid,
        fullName: u?.fullName ?? 'FIC VYONEX Member',
        username: p?.username ?? aid.slice(-8),
        avatarUrl: u?.avatarUrl,
        isVerified: Boolean(u?.isVerified),
      },
      content: d.isDeleted ? '[Comment deleted]' : d.content,
      isDeleted: d.isDeleted,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });
}

export const feedPostService = {
  async uploadPostMedia(file?: Express.Multer.File): Promise<FeedPostAttachment> {
    if (!file) {
      throw new BadRequestError('Media file is required', 'NO_FILE_UPLOADED');
    }

    const mime = (file.mimetype || '').toLowerCase();
    const isImage = ALLOWED_IMAGE_MIME_TYPES.has(mime);
    const isVideo = ALLOWED_VIDEO_MIME_TYPES.has(mime);
    if (!isImage && !isVideo) {
      throw new BadRequestError(
        'Only JPEG/PNG/WEBP images and MP4/MOV/WEBM videos are supported for posts',
        'INVALID_POST_MEDIA_TYPE',
      );
    }

    if (isImage) {
      validateUploadedMediaFile(file, {
        allowedExtensions: ALLOWED_IMAGE_EXTENSIONS,
        allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
        maxSizeBytes: 10 * 1024 * 1024,
        expectedKind: 'image',
      });
    } else {
      validateUploadedMediaFile(file, {
        allowedExtensions: ALLOWED_VIDEO_EXTENSIONS,
        allowedMimeTypes: ALLOWED_VIDEO_MIME_TYPES,
        maxSizeBytes: 60 * 1024 * 1024,
        expectedKind: 'video',
      });
    }

    const storage = getStorageAdapter();
    const stored = await storage.saveFile({
      folder: 'posts',
      originalName: file.originalname || `post-${Date.now()}${isImage ? '.jpg' : '.mp4'}`,
      mimeType: file.mimetype,
      buffer: file.buffer,
    });

    return {
      id: crypto.randomUUID(),
      mediaType: isImage ? 'IMAGE' : 'VIDEO',
      storageKey: stored.key,
      storageProvider: stored.provider,
      url: stored.url,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    };
  },

  async createPost(
    authorId: string,
    input: {
      format: FeedPostFormat;
      title?: string;
      content: string;
      category?: string;
      hashtags?: string[];
      externalUrl?: string;
      attachments?: FeedPostAttachment[];
    },
  ): Promise<FeedPostItem> {
    const user = await UserModel.findById(authorId);
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenError('Active user account required to publish posts', 'USER_UNAVAILABLE');
    }

    validateExternalUrl(input.externalUrl);

    const safeAttachments = (input.attachments ?? []).slice(0, 6);
    for (const att of safeAttachments) {
      if (!att.storageKey.startsWith('posts/') || att.storageKey.includes('..')) {
        throw new BadRequestError('Invalid post media storage key', 'INVALID_MEDIA_KEY');
      }
      const reused = await FeedPostModel.exists({
        'attachments.storageKey': att.storageKey,
        authorId: { $ne: authorId },
      });
      if (reused) {
        throw new ForbiddenError('Unauthorized media attachment reference', 'FORBIDDEN_MEDIA_KEY');
      }
    }

    if (input.format === 'MEDIA' && safeAttachments.length === 0) {
      throw new BadRequestError('Media posts require at least one attachment', 'MEDIA_REQUIRED');
    }

    const normalizedTags = Array.from(
      new Set(
        (input.hashtags ?? [])
          .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
          .filter(Boolean),
      ),
    ).slice(0, 15);

    const doc = await FeedPostModel.create({
      authorId,
      format: input.format,
      title: input.title,
      content: input.content,
      category: input.category,
      hashtags: normalizedTags,
      externalUrl: input.externalUrl,
      attachments: safeAttachments,
      status: 'PUBLISHED',
    });

    const [hydrated] = await hydrateFeedPosts([doc], authorId);
    return hydrated;
  },

  async getPostFeed(
    query: {
      tab?: 'for_you' | 'following' | 'trending';
      format?: FeedPostFormat;
      category?: string;
      authorId?: string;
      q?: string;
      cursor?: string;
      limit: number;
    },
    viewerUserId?: string,
  ): Promise<CursorPaginatedResponse<FeedPostItem>> {
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const filter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (blockedIds.length > 0) {
      filter.authorId = { $nin: blockedIds };
    }
    if (query.authorId) {
      if (blockedIds.some((id) => id.toString() === query.authorId)) {
        return { items: [], nextCursor: null, hasMore: false };
      }
      filter.authorId = query.authorId;
    } else if (query.tab === 'following' && viewerUserId) {
      const followingIds = await FollowModel.find({ followerId: viewerUserId }).distinct('followingId');
      filter.authorId = {
        $in: followingIds.filter((id) => !blockedIds.some((b) => b.toString() === id.toString())),
      };
    }

    if (query.format) filter.format = query.format;
    if (query.category) filter.category = query.category;
    if (query.q) {
      const rx = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { content: rx }, { hashtags: rx }];
    }
    if (query.cursor) {
      const dt = new Date(query.cursor);
      if (!Number.isNaN(dt.getTime())) {
        filter.createdAt = { $lt: dt };
      }
    }

    const sortSpec: Record<string, 1 | -1> =
      query.tab === 'trending'
        ? { likesCount: -1, commentsCount: -1, createdAt: -1 }
        : { createdAt: -1 };

    const docs = await FeedPostModel.find(filter)
      .sort(sortSpec)
      .limit(query.limit + 1);

    const hasMore = docs.length > query.limit;
    const sliced = hasMore ? docs.slice(0, query.limit) : docs;
    const items = await hydrateFeedPosts(sliced, viewerUserId);
    const last = sliced[sliced.length - 1];

    return {
      items,
      nextCursor: hasMore && last ? last.createdAt.toISOString() : null,
      hasMore,
    };
  },

  async getPostById(postId: string, viewerUserId?: string): Promise<FeedPostItem> {
    if (!mongoose.isValidObjectId(postId)) {
      throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    }
    const post = await FeedPostModel.findById(postId);
    if (!post || post.status === 'REMOVED_BY_ADMIN') {
      throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    }
    if (viewerUserId && post.authorId.toString() !== viewerUserId) {
      const blocked = await blockService.isBlockedEitherWay(
        viewerUserId,
        post.authorId.toString(),
      );
      if (blocked) throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    }
    const [hydrated] = await hydrateFeedPosts([post], viewerUserId);
    return hydrated;
  },

  async deletePost(postId: string, actorId: string): Promise<{ deleted: boolean }> {
    const post = await FeedPostModel.findById(postId);
    if (!post) throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    if (post.authorId.toString() !== actorId) {
      throw new ForbiddenError('You can only delete your own posts', 'FORBIDDEN');
    }
    await FeedPostModel.deleteOne({ _id: post._id });
    await Promise.all([
      FeedPostLikeModel.deleteMany({ postId: post._id }),
      FeedPostCommentModel.deleteMany({ postId: post._id }),
    ]);
    return { deleted: true };
  },

  async toggleLike(
    postId: string,
    userId: string,
    shouldLike: boolean,
  ): Promise<{ liked: boolean; likesCount: number }> {
    const post = await FeedPostModel.findById(postId);
    if (!post || post.status !== 'PUBLISHED') {
      throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    }
    await blockService.assertNotBlocked(
      userId,
      post.authorId.toString(),
      'Cannot interact with this post due to a block',
    );

    if (shouldLike) {
      const res = await FeedPostLikeModel.updateOne(
        { postId: post._id, userId },
        { $setOnInsert: { postId: post._id, userId } },
        { upsert: true },
      );
      let nextCount = post.likesCount;
      if (res.upsertedCount > 0) {
        const updated = await FeedPostModel.findByIdAndUpdate(
          post._id,
          { $inc: { likesCount: 1 } },
          { new: true },
        );
        nextCount = updated?.likesCount ?? post.likesCount + 1;
        const actor = await UserModel.findById(userId).select('fullName avatarUrl').lean();
        if (actor && post.authorId.toString() !== userId) {
          await notificationService.notify({
            recipientId: post.authorId.toString(),
            actorId: userId,
            actorName: actor.fullName,
            actorAvatarUrl: actor.avatarUrl,
            type: 'POST_LIKE',
            title: 'Post Liked',
            message: `${actor.fullName} liked your post on FIC VYONEX`,
            entityType: 'POST',
            entityId: post._id.toString(),
          });
        }
      }
      return { liked: true, likesCount: nextCount };
    }

    const removed = await FeedPostLikeModel.findOneAndDelete({ postId: post._id, userId });
    let nextCount = post.likesCount;
    if (removed) {
      const updated = await FeedPostModel.findOneAndUpdate(
        { _id: post._id, likesCount: { $gt: 0 } },
        { $inc: { likesCount: -1 } },
        { new: true },
      );
      nextCount = updated?.likesCount ?? Math.max(0, post.likesCount - 1);
    }
    return { liked: false, likesCount: nextCount };
  },

  async listComments(
    postId: string,
    page = 1,
    limit = 20,
    viewerUserId?: string,
  ): Promise<PaginatedResponse<FeedPostCommentItem>> {
    const post = await FeedPostModel.findById(postId).select('authorId status').lean();
    if (!post || post.status !== 'PUBLISHED') {
      throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    }
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const filter: Record<string, unknown> = {
      postId,
      isDeleted: false,
      ...(blockedIds.length > 0 ? { authorId: { $nin: blockedIds } } : {}),
    };
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      FeedPostCommentModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      FeedPostCommentModel.countDocuments(filter),
    ]);

    return {
      items: await hydratePostComments(docs),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async addComment(postId: string, authorId: string, content: string): Promise<FeedPostCommentItem> {
    const post = await FeedPostModel.findById(postId);
    if (!post || post.status !== 'PUBLISHED') {
      throw new NotFoundError('Post not found', 'POST_NOT_FOUND');
    }
    await blockService.assertNotBlocked(
      authorId,
      post.authorId.toString(),
      'Cannot comment on this post due to a block',
    );
    const actor = await UserModel.findById(authorId).select('fullName avatarUrl status').lean();
    if (!actor || actor.status !== 'ACTIVE') {
      throw new ForbiddenError('Active account required to comment', 'USER_UNAVAILABLE');
    }

    const doc = await FeedPostCommentModel.create({ postId: post._id, authorId, content });
    await FeedPostModel.updateOne({ _id: post._id }, { $inc: { commentsCount: 1 } });

    if (post.authorId.toString() !== authorId) {
      await notificationService.notify({
        recipientId: post.authorId.toString(),
        actorId: authorId,
        actorName: actor.fullName,
        actorAvatarUrl: actor.avatarUrl,
        type: 'POST_COMMENT',
        title: 'New Post Comment',
        message: `${actor.fullName} commented on your post`,
        entityType: 'POST',
        entityId: post._id.toString(),
      });
    }

    const [hydrated] = await hydratePostComments([doc]);
    return hydrated;
  },

  async adminListPosts(
    status?: FeedPostStatus,
    page = 1,
    limit = 25,
    q?: string,
  ): Promise<PaginatedResponse<FeedPostItem>> {
    const filter: Record<string, unknown> = status ? { status } : {};
    if (q?.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { content: rx }, { category: rx }, { hashtags: rx }];
    }
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      FeedPostModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      FeedPostModel.countDocuments(filter),
    ]);
    return {
      items: await hydrateFeedPosts(docs),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async adminModeratePost(
    postId: string,
    input: { action: 'REMOVE' | 'RESTORE'; reason: string },
    actor: { userId: string; email: string; ipAddress?: string },
  ): Promise<FeedPostItem> {
    const post = await FeedPostModel.findById(postId);
    if (!post) throw new NotFoundError('Post not found', 'POST_NOT_FOUND');

    const prevStatus = post.status;
    post.status = input.action === 'REMOVE' ? 'REMOVED_BY_ADMIN' : 'PUBLISHED';
    post.moderationReason = input.reason;
    post.moderatedBy = new mongoose.Types.ObjectId(actor.userId);
    post.moderatedAt = new Date();
    await post.save();

    await AdminAuditLogModel.create({
      actorId: actor.userId,
      actorEmail: actor.email,
      action: input.action === 'REMOVE' ? 'ADMIN_POST_REMOVED' : 'ADMIN_POST_RESTORED',
      targetType: 'POST',
      targetId: post._id.toString(),
      metadata: { previousStatus: prevStatus, newStatus: post.status, reason: input.reason },
      ...(actor.ipAddress ? { ipAddress: actor.ipAddress } : {}),
    });

    await notificationService.notify({
      recipientId: post.authorId.toString(),
      type: 'POST_ADMIN_ACTION',
      title: input.action === 'REMOVE' ? 'Post Removed by Moderation' : 'Post Restored',
      message:
        input.action === 'REMOVE'
          ? `Your post was removed by moderation: ${input.reason}`
          : 'Your post was restored to the feed.',
      entityType: 'POST',
      entityId: post._id.toString(),
    });

    const [hydrated] = await hydrateFeedPosts([post]);
    return hydrated;
  },
};
