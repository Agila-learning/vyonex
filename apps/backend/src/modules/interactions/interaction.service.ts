import {
  FollowUserItem,
  PaginatedResponse,
  VideoCommentItem,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { profileService } from '../profiles/profile.service';
import { UserModel } from '../users/user.model';
import { VideoModel } from '../videos/video.model';
import { CommentDocument, CommentModel } from './comment.model';
import { blockService } from './block.service';
import { FollowModel } from './follow.model';
import { LikeModel } from './like.model';
import { SavedVideoModel } from './savedVideo.model';

async function assertPublishedVideo(videoId: string) {
  const video = await VideoModel.findById(videoId);
  if (!video || video.status !== 'PUBLISHED') {
    throw new NotFoundError('Published video not found', 'VIDEO_NOT_FOUND');
  }
  return video;
}

async function hydrateComments(
  docs: CommentDocument[],
  viewerUserId?: string,
): Promise<VideoCommentItem[]> {
  if (docs.length === 0) return [];
  const authorIds = Array.from(new Set(docs.map((d) => d.authorId.toString())));
  const commentIds = docs.map((d) => d._id);

  const [users, profiles, likes] = await Promise.all([
    UserModel.find({ _id: { $in: authorIds } }).lean(),
    ProfileModel.find({ userId: { $in: authorIds } }).lean(),
    viewerUserId
      ? LikeModel.find({
          userId: viewerUserId,
          targetType: 'COMMENT',
          targetId: { $in: commentIds },
        }).lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const likedSet = new Set(likes.map((l) => l.targetId.toString()));

  return docs.map((doc) => {
    const aid = doc.authorId.toString();
    const user = userMap.get(aid);
    const profile = profileMap.get(aid);
    return {
      id: doc._id.toString(),
      videoId: doc.videoId.toString(),
      authorId: aid,
      author: {
        id: aid,
        fullName: user?.fullName ?? 'VYONEX Member',
        username: profile?.username ?? aid.slice(-8),
        avatarUrl: user?.avatarUrl,
        isVerified: Boolean(user?.isVerified),
      },
      parentCommentId: doc.parentCommentId ? doc.parentCommentId.toString() : null,
      content: doc.content,
      likesCount: doc.likesCount,
      repliesCount: doc.repliesCount,
      isLiked: likedSet.has(doc._id.toString()),
      isEdited: doc.isEdited,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  });
}

export const interactionService = {
  // --- Video Likes ---
  async likeVideo(
    videoId: string,
    userId: string,
  ): Promise<{ liked: boolean; likesCount: number }> {
    const video = await assertPublishedVideo(videoId);
    const existing = await LikeModel.findOne({
      userId,
      targetType: 'VIDEO',
      targetId: video._id,
    });

    if (existing) {
      return { liked: true, likesCount: video.likesCount };
    }

    await LikeModel.create({ userId, targetType: 'VIDEO', targetId: video._id });
    const updated = await VideoModel.findByIdAndUpdate(
      video._id,
      { $inc: { likesCount: 1 } },
      { new: true },
    );

    const actor = await UserModel.findById(userId).lean();
    await notificationService.notify({
      recipientId: video.creatorId.toString(),
      actorId: userId,
      actorName: actor?.fullName,
      actorAvatarUrl: actor?.avatarUrl,
      type: 'VIDEO_LIKE',
      title: 'New Video Like',
      message: `${actor?.fullName ?? 'Someone'} liked your video "${video.title}"`,
      entityType: 'VIDEO',
      entityId: video._id.toString(),
    });

    return { liked: true, likesCount: updated?.likesCount ?? video.likesCount + 1 };
  },

  async unlikeVideo(
    videoId: string,
    userId: string,
  ): Promise<{ liked: boolean; likesCount: number }> {
    const video = await assertPublishedVideo(videoId);
    const removed = await LikeModel.findOneAndDelete({
      userId,
      targetType: 'VIDEO',
      targetId: video._id,
    });

    if (!removed) {
      return { liked: false, likesCount: video.likesCount };
    }

    const updated = await VideoModel.findOneAndUpdate(
      { _id: video._id, likesCount: { $gt: 0 } },
      { $inc: { likesCount: -1 } },
      { new: true },
    );
    return { liked: false, likesCount: updated?.likesCount ?? Math.max(0, video.likesCount - 1) };
  },

  // --- Saved Videos ---
  async saveVideo(
    videoId: string,
    userId: string,
  ): Promise<{ saved: boolean; savesCount: number }> {
    const video = await assertPublishedVideo(videoId);
    const existing = await SavedVideoModel.findOne({ userId, videoId: video._id });
    if (existing) {
      return { saved: true, savesCount: video.savesCount };
    }

    await SavedVideoModel.create({ userId, videoId: video._id });
    const updated = await VideoModel.findByIdAndUpdate(
      video._id,
      { $inc: { savesCount: 1 } },
      { new: true },
    );
    return { saved: true, savesCount: updated?.savesCount ?? video.savesCount + 1 };
  },

  async unsaveVideo(
    videoId: string,
    userId: string,
  ): Promise<{ saved: boolean; savesCount: number }> {
    const video = await assertPublishedVideo(videoId);
    const removed = await SavedVideoModel.findOneAndDelete({ userId, videoId: video._id });
    if (!removed) {
      return { saved: false, savesCount: video.savesCount };
    }

    const updated = await VideoModel.findOneAndUpdate(
      { _id: video._id, savesCount: { $gt: 0 } },
      { $inc: { savesCount: -1 } },
      { new: true },
    );
    return { saved: false, savesCount: updated?.savesCount ?? Math.max(0, video.savesCount - 1) };
  },

  // --- Share Tracking ---
  async trackShare(
    videoId: string,
  ): Promise<{ videoId: string; shareUrl: string; sharesCount: number }> {
    const video = await assertPublishedVideo(videoId);
    const updated = await VideoModel.findByIdAndUpdate(
      video._id,
      { $inc: { sharesCount: 1 } },
      { new: true },
    );
    const env = getEnv();
    return {
      videoId: video._id.toString(),
      shareUrl: `${env.PUBLIC_BASE_URL}/v/${video._id.toString()}`,
      sharesCount: updated?.sharesCount ?? video.sharesCount + 1,
    };
  },

  // --- Comments ---
  async listComments(
    videoId: string,
    page = 1,
    limit = 20,
    parentCommentId?: string,
    viewerUserId?: string,
  ): Promise<PaginatedResponse<VideoCommentItem>> {
    await assertPublishedVideo(videoId);
    const filter: Record<string, unknown> = {
      videoId,
      isDeleted: false,
      parentCommentId: parentCommentId ?? null,
    };

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      CommentModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      CommentModel.countDocuments(filter),
    ]);

    return {
      items: await hydrateComments(docs, viewerUserId),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async createComment(
    videoId: string,
    authorId: string,
    content: string,
    parentCommentId?: string,
  ): Promise<VideoCommentItem> {
    const video = await assertPublishedVideo(videoId);
    await blockService.assertNotBlocked(
      authorId,
      video.creatorId.toString(),
      'You cannot comment on this creator’s video due to a block',
    );
    const actor = await UserModel.findById(authorId);
    if (!actor) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    await profileService.ensureProfileForUser(actor);

    let parentComment: CommentDocument | null = null;
    if (parentCommentId) {
      parentComment = await CommentModel.findOne({
        _id: parentCommentId,
        videoId: video._id,
        isDeleted: false,
      });
      if (!parentComment) {
        throw new NotFoundError('Parent comment not found', 'PARENT_COMMENT_NOT_FOUND');
      }
      await blockService.assertNotBlocked(
        authorId,
        parentComment.authorId.toString(),
        'You cannot reply to this user due to a block',
      );
    }

    const comment = await CommentModel.create({
      videoId: video._id,
      authorId,
      parentCommentId: parentComment ? parentComment._id : null,
      content,
    });

    await VideoModel.updateOne({ _id: video._id }, { $inc: { commentsCount: 1 } });

    if (parentComment) {
      await CommentModel.updateOne({ _id: parentComment._id }, { $inc: { repliesCount: 1 } });
      await notificationService.notify({
        recipientId: parentComment.authorId.toString(),
        actorId: authorId,
        actorName: actor.fullName,
        actorAvatarUrl: actor.avatarUrl,
        type: 'COMMENT_REPLY',
        title: 'New Comment Reply',
        message: `${actor.fullName} replied to your comment on "${video.title}"`,
        entityType: 'COMMENT',
        entityId: comment._id.toString(),
      });
    } else {
      await notificationService.notify({
        recipientId: video.creatorId.toString(),
        actorId: authorId,
        actorName: actor.fullName,
        actorAvatarUrl: actor.avatarUrl,
        type: 'VIDEO_COMMENT',
        title: 'New Comment on Video',
        message: `${actor.fullName} commented on "${video.title}"`,
        entityType: 'VIDEO',
        entityId: video._id.toString(),
      });
    }

    const [hydrated] = await hydrateComments([comment], authorId);
    return hydrated;
  },

  async updateComment(
    commentId: string,
    userId: string,
    content: string,
  ): Promise<VideoCommentItem> {
    const comment = await CommentModel.findOne({ _id: commentId, isDeleted: false });
    if (!comment) throw new NotFoundError('Comment not found', 'COMMENT_NOT_FOUND');
    if (comment.authorId.toString() !== userId) {
      throw new ForbiddenError('You can only edit your own comments', 'FORBIDDEN');
    }

    comment.content = content;
    comment.isEdited = true;
    await comment.save();

    const [hydrated] = await hydrateComments([comment], userId);
    return hydrated;
  },

  async deleteComment(commentId: string, userId: string): Promise<void> {
    const comment = await CommentModel.findOne({ _id: commentId, isDeleted: false });
    if (!comment) throw new NotFoundError('Comment not found', 'COMMENT_NOT_FOUND');
    if (comment.authorId.toString() !== userId) {
      throw new ForbiddenError('You can only delete your own comments', 'FORBIDDEN');
    }

    comment.isDeleted = true;
    await comment.save();

    await VideoModel.updateOne(
      { _id: comment.videoId, commentsCount: { $gt: 0 } },
      { $inc: { commentsCount: -1 } },
    );
    if (comment.parentCommentId) {
      await CommentModel.updateOne(
        { _id: comment.parentCommentId, repliesCount: { $gt: 0 } },
        { $inc: { repliesCount: -1 } },
      );
    }
  },

  async likeComment(
    commentId: string,
    userId: string,
  ): Promise<{ liked: boolean; likesCount: number }> {
    const comment = await CommentModel.findOne({ _id: commentId, isDeleted: false });
    if (!comment) throw new NotFoundError('Comment not found', 'COMMENT_NOT_FOUND');

    const existing = await LikeModel.findOne({
      userId,
      targetType: 'COMMENT',
      targetId: comment._id,
    });
    if (existing) return { liked: true, likesCount: comment.likesCount };

    await LikeModel.create({ userId, targetType: 'COMMENT', targetId: comment._id });
    const updated = await CommentModel.findByIdAndUpdate(
      comment._id,
      { $inc: { likesCount: 1 } },
      { new: true },
    );
    return { liked: true, likesCount: updated?.likesCount ?? comment.likesCount + 1 };
  },

  async unlikeComment(
    commentId: string,
    userId: string,
  ): Promise<{ liked: boolean; likesCount: number }> {
    const comment = await CommentModel.findOne({ _id: commentId, isDeleted: false });
    if (!comment) throw new NotFoundError('Comment not found', 'COMMENT_NOT_FOUND');

    const removed = await LikeModel.findOneAndDelete({
      userId,
      targetType: 'COMMENT',
      targetId: comment._id,
    });
    if (!removed) return { liked: false, likesCount: comment.likesCount };

    const updated = await CommentModel.findOneAndUpdate(
      { _id: comment._id, likesCount: { $gt: 0 } },
      { $inc: { likesCount: -1 } },
      { new: true },
    );
    return { liked: false, likesCount: updated?.likesCount ?? Math.max(0, comment.likesCount - 1) };
  },

  // --- Follow System ---
  async followUser(
    followerId: string,
    targetUserId: string,
  ): Promise<{ following: boolean; followersCount: number }> {
    if (followerId === targetUserId) {
      throw new BadRequestError('You cannot follow your own account', 'CANNOT_FOLLOW_SELF');
    }
    await blockService.assertNotBlocked(
      followerId,
      targetUserId,
      'Follow is unavailable because one user has blocked the other',
    );

    const [follower, targetUser] = await Promise.all([
      UserModel.findById(followerId),
      UserModel.findById(targetUserId),
    ]);
    if (!follower || !targetUser) {
      throw new NotFoundError('User account not found', 'USER_NOT_FOUND');
    }

    const [, targetProfile] = await Promise.all([
      profileService.ensureProfileForUser(follower),
      profileService.ensureProfileForUser(targetUser),
    ]);

    const existing = await FollowModel.findOne({ followerId, followingId: targetUserId });
    if (existing) {
      return { following: true, followersCount: targetProfile.followersCount };
    }

    await FollowModel.create({ followerId, followingId: targetUserId });
    const [, updatedTarget] = await Promise.all([
      ProfileModel.updateOne({ userId: followerId }, { $inc: { followingCount: 1 } }),
      ProfileModel.findOneAndUpdate(
        { userId: targetUserId },
        { $inc: { followersCount: 1 } },
        { new: true },
      ),
    ]);

    await notificationService.notify({
      recipientId: targetUserId,
      actorId: followerId,
      actorName: follower.fullName,
      actorAvatarUrl: follower.avatarUrl,
      type: 'NEW_FOLLOWER',
      title: 'New Follower',
      message: `${follower.fullName} started following you on FIC VYONEX`,
      entityType: 'PROFILE',
      entityId: followerId,
    });

    return {
      following: true,
      followersCount: updatedTarget?.followersCount ?? targetProfile.followersCount + 1,
    };
  },

  async unfollowUser(
    followerId: string,
    targetUserId: string,
  ): Promise<{ following: boolean; followersCount: number }> {
    const removed = await FollowModel.findOneAndDelete({ followerId, followingId: targetUserId });
    const targetProfile = await ProfileModel.findOne({ userId: targetUserId });
    if (!removed) {
      return { following: false, followersCount: targetProfile?.followersCount ?? 0 };
    }

    const [, updatedTarget] = await Promise.all([
      ProfileModel.updateOne(
        { userId: followerId, followingCount: { $gt: 0 } },
        { $inc: { followingCount: -1 } },
      ),
      ProfileModel.findOneAndUpdate(
        { userId: targetUserId, followersCount: { $gt: 0 } },
        { $inc: { followersCount: -1 } },
        { new: true },
      ),
    ]);

    return {
      following: false,
      followersCount: updatedTarget?.followersCount ?? Math.max(0, (targetProfile?.followersCount ?? 1) - 1),
    };
  },

  async listFollowers(
    userId: string,
    page = 1,
    limit = 20,
    viewerUserId?: string,
  ): Promise<PaginatedResponse<FollowUserItem>> {
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const query: Record<string, unknown> = { followingId: userId };
    if (blockedIds.length > 0) {
      query.followerId = { $nin: blockedIds };
    }
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      FollowModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      FollowModel.countDocuments(query),
    ]);
    const userIds = docs.map((d) => d.followerId);
    const items = await hydrateFollowUsers(userIds, viewerUserId);
    return {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async listFollowing(
    userId: string,
    page = 1,
    limit = 20,
    viewerUserId?: string,
  ): Promise<PaginatedResponse<FollowUserItem>> {
    const blockedIds = await blockService.getBlockedUserIdsFor(viewerUserId);
    const query: Record<string, unknown> = { followerId: userId };
    if (blockedIds.length > 0) {
      query.followingId = { $nin: blockedIds };
    }
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      FollowModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      FollowModel.countDocuments(query),
    ]);
    const userIds = docs.map((d) => d.followingId);
    const items = await hydrateFollowUsers(userIds, viewerUserId);
    return {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },
};

async function hydrateFollowUsers(
  userIds: unknown[],
  viewerUserId?: string,
): Promise<FollowUserItem[]> {
  if (userIds.length === 0) return [];
  const [users, profiles, viewerFollows] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).lean(),
    ProfileModel.find({ userId: { $in: userIds } }).lean(),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: userIds } }).lean()
      : Promise.resolve([]),
  ]);

  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const followingSet = new Set(viewerFollows.map((f) => f.followingId.toString()));

  return users.map((u) => {
    const uid = u._id.toString();
    const profile = profileMap.get(uid);
    return {
      userId: uid,
      fullName: u.fullName,
      username: profile?.username ?? uid.slice(-8),
      avatarUrl: u.avatarUrl,
      businessName: u.businessName,
      industry: u.industry,
      activeRole: u.activeRole,
      isVerified: u.isVerified,
      followersCount: profile?.followersCount ?? 0,
      isFollowing: followingSet.has(uid),
    };
  });
}
