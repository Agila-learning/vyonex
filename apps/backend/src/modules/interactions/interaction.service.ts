import {
  FollowUserItem,
  PaginatedResponse,
  VideoCommentItem,
} from '@vyonex/shared-types';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { AdminAuditLogModel } from '../admin/adminAuditLog.model';
import { buildConnectionPairKey, ConnectionModel } from '../network/connection.model';
import { notificationService } from '../notifications/notification.service';
import { ProfileModel } from '../profiles/profile.model';
import { profileService } from '../profiles/profile.service';
import { ReportModel } from '../reports/report.model';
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
    if (
      !follower ||
      !targetUser ||
      targetUser.status !== 'ACTIVE' ||
      targetUser.deletionRequestedAt ||
      targetUser.privacyAnonymizedAt
    ) {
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
    viewerIsAdmin = false,
  ): Promise<PaginatedResponse<FollowUserItem>> {
    await assertCanViewFollowList(userId, viewerUserId, viewerIsAdmin);
    const blockedIds = viewerIsAdmin ? [] : await blockService.getBlockedUserIdsFor(viewerUserId);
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
    const items = await hydrateFollowUsers(userIds, viewerUserId, viewerIsAdmin);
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
    viewerIsAdmin = false,
  ): Promise<PaginatedResponse<FollowUserItem>> {
    await assertCanViewFollowList(userId, viewerUserId, viewerIsAdmin);
    const blockedIds = viewerIsAdmin ? [] : await blockService.getBlockedUserIdsFor(viewerUserId);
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
    const items = await hydrateFollowUsers(userIds, viewerUserId, viewerIsAdmin);
    return {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async adminRemoveComment(params: {
    commentId: string;
    actor: { userId: string; email: string; ipAddress?: string };
    reason: string;
    reportId?: string;
  }): Promise<{
    commentId: string;
    videoId: string;
    isDeleted: boolean;
    moderationReason: string;
    resolvedReportIds: string[];
  }> {
    const reason = params.reason.trim();
    if (reason.length < 5) {
      throw new BadRequestError(
        'Moderation reason must be at least 5 characters',
        'INVALID_MODERATION_REASON',
      );
    }

    if (params.reportId) {
      const targetReport = await ReportModel.findById(params.reportId)
        .select('targetType targetId status')
        .lean();
      if (!targetReport) {
        throw new NotFoundError('Report not found', 'REPORT_NOT_FOUND');
      }
      if (
        targetReport.targetType !== 'COMMENT' ||
        targetReport.targetId.toString() !== params.commentId
      ) {
        throw new BadRequestError(
          'Report does not match the specified comment target',
          'REPORT_TARGET_MISMATCH',
        );
      }
      if (targetReport.status !== 'OPEN') {
        throw new ConflictError(
          'This comment report has already been resolved',
          'REPORT_ALREADY_RESOLVED',
        );
      }
    }

    const now = new Date();
    const comment = await CommentModel.findOneAndUpdate(
      { _id: params.commentId, isDeleted: false },
      {
        $set: {
          isDeleted: true,
          moderatedBy: params.actor.userId,
          moderatedAt: now,
          moderationReason: reason,
        },
      },
      { new: true },
    );

    if (!comment) {
      const exists = await CommentModel.exists({ _id: params.commentId });
      if (exists) {
        throw new ConflictError(
          'This comment has already been removed or deleted',
          'COMMENT_ALREADY_REMOVED',
        );
      }
      throw new NotFoundError('Comment not found', 'COMMENT_NOT_FOUND');
    }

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

    const openReports = await ReportModel.find({
      targetType: 'COMMENT',
      targetId: comment._id,
      status: 'OPEN',
    })
      .select('_id reporterId')
      .lean();

    const resolvedReportIds = openReports.map((r) => r._id.toString());
    if (resolvedReportIds.length > 0) {
      await ReportModel.updateMany(
        { _id: { $in: openReports.map((r) => r._id) }, status: 'OPEN' },
        {
          $set: {
            status: 'ACTION_TAKEN',
            reviewedBy: params.actor.userId,
            resolutionNotes: reason,
          },
        },
      );
    }

    await AdminAuditLogModel.create({
      actorId: params.actor.userId,
      actorEmail: params.actor.email,
      action: 'ADMIN_COMMENT_REMOVED',
      targetType: 'COMMENT',
      targetId: comment._id.toString(),
      metadata: {
        videoId: comment.videoId.toString(),
        authorId: comment.authorId.toString(),
        reason,
        resolvedReportIds,
      },
      ...(params.actor.ipAddress ? { ipAddress: params.actor.ipAddress } : {}),
    });

    const authorId = comment.authorId.toString();
    if (authorId !== params.actor.userId) {
      await notificationService
        .notify({
          recipientId: authorId,
          actorId: params.actor.userId,
          actorName: 'FIC VYONEX Moderation',
          type: 'ADMIN_MODERATION',
          title: 'Comment Removed by Moderation',
          message: `Your comment was removed by moderation: ${reason}`,
          entityType: 'COMMENT',
          entityId: comment._id.toString(),
        })
        .catch(() => {});
    }

    const notifiedReporters = new Set<string>();
    for (const rep of openReports) {
      const reporterId = rep.reporterId.toString();
      if (
        reporterId !== params.actor.userId &&
        reporterId !== authorId &&
        !notifiedReporters.has(reporterId)
      ) {
        notifiedReporters.add(reporterId);
        await notificationService
          .notify({
            recipientId: reporterId,
            actorId: params.actor.userId,
            actorName: 'FIC VYONEX Moderation',
            type: 'ADMIN_MODERATION',
            title: 'Report Action Taken',
            message: 'Thank you for reporting. Moderation removed the reported comment.',
            entityType: 'REPORT',
            entityId: rep._id.toString(),
          })
          .catch(() => {});
      }
    }

    return {
      commentId: comment._id.toString(),
      videoId: comment.videoId.toString(),
      isDeleted: true,
      moderationReason: reason,
      resolvedReportIds,
    };
  },
};

export async function assertCanViewFollowList(
  targetUserId: string,
  viewerUserId?: string,
  viewerIsAdmin = false,
): Promise<void> {
  const [targetUser, targetProfile] = await Promise.all([
    UserModel.findById(targetUserId)
      .select('status deletionRequestedAt privacyAnonymizedAt')
      .lean(),
    ProfileModel.findOne({ userId: targetUserId }).select('privacy').lean(),
  ]);

  if (
    !targetUser ||
    (!viewerIsAdmin &&
      (targetUser.status === 'BLOCKED' ||
        Boolean(targetUser.deletionRequestedAt) ||
        Boolean(targetUser.privacyAnonymizedAt)))
  ) {
    throw new NotFoundError('Profile not found', 'PROFILE_NOT_FOUND');
  }

  if (viewerIsAdmin || (viewerUserId && viewerUserId === targetUserId)) {
    return;
  }

  if (viewerUserId) {
    const blocked = await blockService.isBlockedEitherWay(targetUserId, viewerUserId);
    if (blocked) {
      throw new ForbiddenError('This profile is unavailable', 'USER_BLOCKED');
    }
  }

  const vis = targetProfile?.privacy?.profileVisibility ?? 'PUBLIC';
  if (vis === 'PRIVATE') {
    throw new ForbiddenError('Follow list is private', 'PROFILE_PRIVACY_RESTRICTED');
  }
  if (vis === 'FOLLOWERS_ONLY') {
    const isFollower = viewerUserId
      ? await FollowModel.exists({ followerId: viewerUserId, followingId: targetUserId })
      : null;
    if (!isFollower) {
      throw new ForbiddenError(
        'Follow list is visible to followers only',
        'PROFILE_PRIVACY_RESTRICTED',
      );
    }
  }
  if (vis === 'CONNECTIONS_ONLY') {
    const isConnected = viewerUserId
      ? await ConnectionModel.exists({
          pairKey: buildConnectionPairKey(viewerUserId, targetUserId),
        })
      : null;
    if (!isConnected) {
      throw new ForbiddenError(
        'Follow list is visible to connections only',
        'PROFILE_PRIVACY_RESTRICTED',
      );
    }
  }
}

async function hydrateFollowUsers(
  userIds: unknown[],
  viewerUserId?: string,
  viewerIsAdmin = false,
): Promise<FollowUserItem[]> {
  const uniqueIds = Array.from(new Set(userIds.map((id) => String(id))));
  if (uniqueIds.length === 0) return [];

  const [users, profiles, viewerFollows, viewerConns, blockedIds] = await Promise.all([
    UserModel.find({
      _id: { $in: uniqueIds },
      ...(viewerIsAdmin
        ? {}
        : {
            status: 'ACTIVE',
            deletionRequestedAt: { $exists: false },
            privacyAnonymizedAt: { $exists: false },
          }),
    }).lean(),
    ProfileModel.find({ userId: { $in: uniqueIds } }).lean(),
    viewerUserId
      ? FollowModel.find({ followerId: viewerUserId, followingId: { $in: uniqueIds } }).lean()
      : Promise.resolve([]),
    viewerUserId
      ? ConnectionModel.find({
          pairKey: { $in: uniqueIds.map((uid) => buildConnectionPairKey(viewerUserId, uid)) },
        })
          .select('pairKey')
          .lean()
      : Promise.resolve([]),
    !viewerIsAdmin && viewerUserId
      ? blockService.getBlockedUserIdsFor(viewerUserId)
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
  const followingSet = new Set(viewerFollows.map((f) => f.followingId.toString()));
  const connPairSet = new Set(viewerConns.map((c) => c.pairKey));
  const blockedSet = new Set(blockedIds.map((id) => id.toString()));

  const items: FollowUserItem[] = [];
  for (const uid of uniqueIds) {
    if (blockedSet.has(uid)) continue;
    const u = userMap.get(uid);
    if (!u) continue;
    const profile = profileMap.get(uid);
    const isOwner = viewerUserId === uid;
    const privilegedViewer = isOwner || Boolean(viewerIsAdmin);
    const isFollowing = followingSet.has(uid);
    const isConnected = Boolean(
      viewerUserId && connPairSet.has(buildConnectionPairKey(viewerUserId, uid)),
    );
    const vis = profile?.privacy?.profileVisibility ?? 'PUBLIC';
    const privacyRestricted =
      !privilegedViewer &&
      (vis === 'PRIVATE' ||
        (vis === 'FOLLOWERS_ONLY' && !isFollowing) ||
        (vis === 'CONNECTIONS_ONLY' && !isConnected));

    items.push({
      userId: uid,
      fullName: u.fullName,
      username: profile?.username ?? uid.slice(-8),
      avatarUrl: u.avatarUrl,
      ...(privacyRestricted
        ? { privacyRestricted: true }
        : {
            businessName: u.businessName,
            industry: u.industry,
          }),
      activeRole: u.activeRole,
      isVerified: u.isVerified,
      followersCount: profile?.followersCount ?? 0,
      isFollowing,
    });
  }
  return items;
}
